import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InvertedChip } from '@/components/ui/states';
import { formatElapsed, formatKoDateTime } from '@/lib/date';
import { maskPccc } from '@/lib/customs';
import { hasSupabaseEnv } from '@/lib/env';
import { CANCEL_REASONS, isCancelOpen, isCancelReason } from '@/lib/order-cancel';
import { ORDER_STATUS_KO, isOrderInFlight } from '@/lib/orders';
import { hasStripeEnv } from '@/lib/env';
import { loadRefundState, type RefundState } from '@/lib/stripe-refund.server';
import { buyUrl, isBuyable } from '@/lib/admin/buy-assist';
import { BuyControl } from './buy-control';
import { RefundControl } from './refund-control';
import { requireAdminPage } from '@/lib/admin/guard';
import { centsToCadInput } from '@/lib/admin/ops';
import { formatCad, formatKrw } from '@/lib/money';
import { CLOSED_DISPUTE_STATUSES, DISPUTE_STATUS_KO, stripePaymentUrl } from '@/lib/stripe-settlement';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { dayInput } from '@/lib/admin/shipping-progress';
import { CancelRequest } from './cancel-request';
import { FreightControl, ProgressControl, StatusControl, TrackingControl } from './order-controls';

export const dynamic = 'force-dynamic';

/**
 * 주문 상세 · 처리.
 *
 * **`select('*')` 를 쓰지 않는다.** `orders` · `order_items` · `shipments` 는 컬럼 단위
 * grant라 원가·환율 컬럼이 `authenticated` 에 없다 — `*` 는 그 컬럼까지 요구해서
 * 통째로 permission denied 가 난다 (20260830000011).
 *
 * 정산·환불 CAD·분쟁·운임도 그 컬럼들이라, 관리자 확인 뒤에 service_role 로 따로 읽는다.
 *
 * 마진을 여기 두지 않는다. 그건 `/admin/reports` 의 일이고, 그 화면은 service_role 로
 * 읽어야 한다 (CLAUDE.md 규칙 1 · 위 마이그레이션 주석).
 */

export async function generateMetadata({ params }: PageProps<'/admin/orders/[id]'>) {
  const { id } = await params;
  return { title: `주문 ${id.slice(0, 8)}` };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminOrderPage({ params }: PageProps<'/admin/orders/[id]'>) {
  const { id } = await params;
  if (!hasSupabaseEnv() || !UUID.test(id)) notFound();
  await requireAdminPage(`/admin/orders/${id}`);

  const supabase = await createClient();

  const { data: order } = await supabase
    .from('orders')
    // 셀렉트 문자열은 한 줄이어야 한다. 이어 붙이면 타입 추론이 리터럴을 잃는다.
    .select('id, order_no, placed_at, paid_at, status, receiver_name, receiver_phone, postcode, address1, address2, pccc, contact_email, subtotal_krw, shipping_krw, discount_krw, total_krw, duty_free_expected, cancel_requested_at, cancel_reason, cancel_declined_at')
    .eq('id', id)
    .maybeSingle();
  if (!order) notFound();

  const [{ data: items }, { data: shipments }] = await Promise.all([
    supabase
      .from('order_items')
      .select('id, product_name_snapshot, option_snapshot, qty, unit_price_krw, origin_snapshot')
      .eq('order_id', id)
      .order('created_at'),
    supabase
      .from('shipments')
      .select('id, carrier, tracking_no, customs_state, shipped_at, delivered_at')
      .eq('order_id', id)
      .order('created_at', { ascending: false })
      .limit(1),
  ]);

  const shipment = shipments?.[0] ?? null;

  const admin = createAdminClient();
  const cancelOpen = isCancelOpen(order);
  const cancelReason = order.cancel_reason && isCancelReason(order.cancel_reason) ? CANCEL_REASONS[order.cancel_reason] : null;
  // 취소를 기다리는 주문은 사지 않는다
  const buyable = isBuyable(order.status) && !cancelOpen;
  const [{ data: pay, error: payError }, { data: freight }, { data: buyRows }, { data: purchases }] = await Promise.all([
    admin
      .from('orders')
      .select('stripe_payment_intent_id, stripe_livemode, settled_gross_cad_cents, stripe_fee_cad_cents, settled_net_cad_cents, refunded_krw, refunded_at, refunded_cad_cents, dispute_status, dispute_opened_at, dispute_loss_cad_cents, dispute_fee_cad_cents')
      .eq('id', id)
      .maybeSingle(),
    shipment
      ? admin.from('shipments').select('shipping_cost_cad_cents').eq('id', shipment.id).maybeSingle()
      : Promise.resolve({ data: null }),
    buyable
      ? admin
          .from('order_items')
          .select('id, variant_id, cost_snapshot_cad_cents, product_variants(sku, color, size, products(slug, official_url, brands(slug)), supplier_listings(product_url, active, last_success_at))')
          .eq('order_id', id)
          .returns<BuyRow[]>()
      : Promise.resolve({ data: null }),
    admin.from('purchases').select('variant_id, qty').eq('order_id', id),
  ]);
  const buyByItem = new Map((buyRows ?? []).map((r) => [r.id, r]));
  const intent = pay?.stripe_payment_intent_id ?? null;
  // 환불 한도와 내역은 DB 가 아니라 Stripe 의 지금 값이다. 못 읽으면 환불을 열지 않는다
  let refund: RefundState | null = null;
  if (intent && hasStripeEnv()) refund = await loadRefundState(intent).catch(() => null);
  const freightCents = freight?.shipping_cost_cad_cents ?? null;

  return (
    <>
      <Link href="/admin/orders" className="text-meta text-muted-text underline underline-offset-4">
        주문 목록
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 data-numeric className="text-headline font-bold text-ink">{order.order_no}</h1>
            {isOrderInFlight(order.status) ? (
              <InvertedChip>{ORDER_STATUS_KO[order.status]}</InvertedChip>
            ) : (
              <span className="text-meta text-muted-text">{ORDER_STATUS_KO[order.status]}</span>
            )}
          </div>
          <p className="mt-2 text-meta text-muted-text">
            {formatKoDateTime(order.placed_at)} 접수 · {formatElapsed(order.placed_at)}
            {order.paid_at && ` · ${formatKoDateTime(order.paid_at)} 결제`}
          </p>
        </div>
      </div>

      {cancelOpen && (
        <CancelRequest
          orderId={order.id}
          requestedAt={order.cancel_requested_at!}
          reason={cancelReason}
          beforeSourcing={order.status === 'paid'}
          isCard={intent !== null}
          refunded={refund !== null && refund.remainingKrw <= 0}
        />
      )}
      {order.cancel_declined_at && (
        <p className="mt-6 text-meta text-muted-text">
          {formatKoDateTime(order.cancel_declined_at)} 고객의 취소 요청을 받지 않고 배송을 계속하기로 했습니다.
        </p>
      )}

      <section className="mt-10">
        <h2 className="text-editorial font-bold text-ink">주문 상품</h2>
        {buyable && (
          <p className="mt-2 text-meta text-muted-text">
            구매하기를 누르면 주문이 현지 구매로 바뀌고, 공식몰에서 재고와 가격을 다시 확인해 장바구니에 담습니다. 결제는 직접 해 주십시오.
            공식몰에서 직접 사실 때는 아래 주문 상태를 먼저 현지 구매로 바꿔 주십시오. 결제 완료로 두면 고객이 바로 취소할 수 있습니다.
            {pay?.stripe_livemode === false && ' 테스트 결제 주문이므로 실제로 결제하지 마십시오.'}
          </p>
        )}
        <ul className="mt-4 border-t border-outline">
          {(items ?? []).map((it) => {
            const row = buyByItem.get(it.id);
            const v = row?.product_variants;
            const url = v ? buyUrl(v.supplier_listings, v.products?.official_url ?? null) : null;
            const bought = (purchases ?? []).filter((p) => p.variant_id === row?.variant_id).reduce((n, p) => n + p.qty, 0);
            return (
            <li key={it.id} className="flex items-start gap-4 border-b border-outline py-4">
              <div className="min-w-0 flex-1">
                <p className="text-product text-ink">{it.product_name_snapshot}</p>
                <p className="mt-1 text-meta text-muted-text">
                  {it.option_snapshot && `${it.option_snapshot} · `}수량 {it.qty}
                  {/* 원산지는 CKFTA 판정 근거다. 비어 있으면 비어 있다고 쓴다 (CLAUDE.md 규칙 5) */}
                  {it.origin_snapshot ? ` · 원산지 ${it.origin_snapshot}` : ' · 원산지 미확인'}
                </p>
                {row && bought >= it.qty ? (
                  <p className="mt-2 text-meta text-ink">매입을 {bought}개 기록했습니다.</p>
                ) : v && url && v.products ? (
                  <BuyControl
                    orderId={order.id}
                    orderNo={order.order_no}
                    item={{
                      brand: v.products.brands?.slug ?? '',
                      slug: v.products.slug,
                      url,
                      colour: v.color ?? '',
                      size: v.size ?? '',
                      sku: v.sku,
                      qty: it.qty - bought,
                      expectedUnitCadCents: row?.cost_snapshot_cad_cents ?? null,
                    }}
                  />
                ) : row ? (
                  <p className="mt-2 text-meta text-error">공식몰 주소가 없어 구매하기를 쓸 수 없습니다. 상품 화면에서 주소를 넣어 주십시오.</p>
                ) : null}
              </div>
              <span data-numeric className="shrink-0 text-product font-bold text-ink">
                {formatKrw(it.unit_price_krw * it.qty)}
              </span>
            </li>
            );
          })}
          {(items ?? []).length === 0 && (
            <li className="border-b border-outline py-4 text-body text-muted-text">품목이 없습니다.</li>
          )}
        </ul>
      </section>

      <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-16">
        <section>
          <h2 className="text-editorial font-bold text-ink">받는 분</h2>
          <dl className="mt-4 flex flex-col gap-3 text-util">
            <Row term="이름">{order.receiver_name}</Row>
            <Row term="연락처"><span data-numeric>{order.receiver_phone}</span></Row>
            <Row term="주소">
              ({order.postcode}) {order.address1}
              {order.address2 && ` ${order.address2}`}
            </Row>
            <Row term="알림 메일">{order.contact_email ?? <span className="text-muted-text">없음</span>}</Row>
            <Row term="통관부호">
              {/*
                기본은 마스킹이다 (CLAUDE.md 규칙 4). 다만 운영자는 통관 신고에 원문이
                필요하므로 펼쳐서 볼 수 있게 둔다 — 표에 늘 띄워 두지는 않는다.
              */}
              <details>
                <summary data-numeric className="cursor-pointer list-none text-ink">
                  {maskPccc(order.pccc)}
                  <span className="ml-2 text-meta text-muted-text">전체 보기</span>
                </summary>
                <span data-numeric className="mt-1 block text-ink">{order.pccc}</span>
              </details>
            </Row>
          </dl>
        </section>

        <section>
          <h2 className="text-editorial font-bold text-ink">금액</h2>
          <dl className="mt-4 flex flex-col gap-3 text-util">
            <Amount term="상품 금액" value={order.subtotal_krw} />
            <Amount term="국제 배송비" value={order.shipping_krw} />
            {order.discount_krw > 0 && <Amount term="할인" value={-order.discount_krw} />}
            <div className="mt-2 flex justify-between border-t border-outline pt-4">
              <dt className="font-bold text-ink">결제 금액</dt>
              <dd data-numeric className="text-editorial font-bold text-ink">{formatKrw(order.total_krw)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-meta text-muted-text">
            {order.duty_free_expected === true
              ? '목록통관 면세 예상 건입니다.'
              : '관세·부가세는 통관 시 수취인이 납부합니다(DDU).'}
          </p>
        </section>
      </div>

      {payError ? (
        <section className="mt-12 border-t border-outline pt-8">
          <h2 className="text-editorial font-bold text-ink">카드 결제</h2>
          <p role="alert" className="mt-4 text-body text-error">정산 정보를 불러오지 못했습니다.</p>
        </section>
      ) : pay && intent ? (
        <CardPayment pay={pay} intent={intent} status={order.status}>
          <Refunds refund={refund} orderId={order.id} orderNo={order.order_no} note={cancelOpen ? `고객 취소 요청${cancelReason ? ` · ${cancelReason}` : ''}` : ''} />
        </CardPayment>
      ) : null}

      <section id="status" className="mt-12 scroll-mt-24 border-t border-outline pt-8">
        <h2 className="text-editorial font-bold text-ink">처리</h2>
        <StatusControl orderId={order.id} current={order.status} isCard={intent !== null} />
        <p className="mt-3 text-meta text-muted-text">
          {intent
            ? '환불 완료는 직접 고를 수 없습니다. 위 카드 결제에서 전액 환불하면 자동으로 바뀝니다. 취소로 바꿔도 돈은 돌아가지 않습니다.'
            : '상태를 바꿔도 고객에게 돈이 돌아가지 않습니다.'}
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-editorial font-bold text-ink">배송</h2>
        <TrackingControl
          orderId={order.id}
          carrier={shipment?.carrier ?? null}
          trackingNo={shipment?.tracking_no ?? null}
        />
        <ProgressControl
          orderId={order.id}
          shippedOn={dayInput(shipment?.shipped_at ?? null)}
          customs={shipment?.customs_state ?? 'not_started'}
          deliveredOn={dayInput(shipment?.delivered_at ?? null)}
        />
        <p className="mt-3 text-meta text-muted-text">
          출고일, 통관 상태, 도착일을 저장하면 고객에게 보이는 주문 상태도 그 단계로 넘어갑니다. 뒤로 되돌리려면 위 주문 상태에서 바꿔 주십시오.
        </p>
        <p className="mt-1 text-meta text-muted-text">
          출고일과 송장번호가 모두 저장되면 배송 시작 메일이, 도착일이 저장되면 배송 완료 메일이 고객에게 한 번씩 갑니다.
        </p>
        <FreightControl orderId={order.id} value={freightCents == null ? '' : centsToCadInput(freightCents)} />
      </section>
    </>
  );
}

/** 구매하기에 쓰는 옵션 정보. 테이블 관계가 타입에 없어 모양을 여기 적는다 */
type BuyRow = {
  id: string;
  variant_id: string;
  cost_snapshot_cad_cents: number | null;
  product_variants: {
    sku: string;
    color: string | null;
    size: string | null;
    products: { slug: string; official_url: string | null; brands: { slug: string } | null } | null;
    supplier_listings: { product_url: string; active: boolean; last_success_at: string | null }[];
  } | null;
};

type CardPay = {
  stripe_livemode: boolean | null;
  settled_gross_cad_cents: number | null;
  stripe_fee_cad_cents: number | null;
  settled_net_cad_cents: number | null;
  refunded_krw: number;
  refunded_at: string | null;
  refunded_cad_cents: number;
  dispute_status: string | null;
  dispute_opened_at: string | null;
  dispute_loss_cad_cents: number;
  dispute_fee_cad_cents: number;
};

/** 카드 결제의 정산·환불·분쟁. 값은 전부 Stripe 웹훅이 적은 것이다 — 여기서 계산하지 않는다 */
function CardPayment({ pay, intent, status, children }: { pay: CardPay; intent: string; status: string; children: React.ReactNode }) {
  const openDispute = pay.dispute_status !== null && !(CLOSED_DISPUTE_STATUSES as readonly string[]).includes(pay.dispute_status);
  return (
    <section className="mt-12 border-t border-outline pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-editorial font-bold text-ink">
          카드 결제
          {pay.stripe_livemode === false && <span className="ml-2 text-meta font-normal text-muted-text">테스트 결제 · 매출에서 제외</span>}
        </h2>
        <a
          href={stripePaymentUrl(intent, pay.stripe_livemode)}
          target="_blank"
          rel="noreferrer"
          className="text-meta text-ink underline underline-offset-4"
        >
          Stripe 에서 보기
        </a>
      </div>

      {status === 'refunded' && pay.refunded_krw === 0 && (
        <p role="alert" className="mt-4 text-body text-error">
          상태는 환불 완료인데 Stripe 환불 기록이 없습니다. 고객에게 돈이 돌아가지 않았을 수 있습니다.
        </p>
      )}

      <dl className="mt-4 flex max-w-[var(--measure-form)] flex-col gap-3 text-util">
        {pay.settled_gross_cad_cents == null ? (
          <Row term="정산">아직 기록되지 않았습니다.</Row>
        ) : (
          <>
            <Row term="결제액"><span data-numeric>{formatCad(pay.settled_gross_cad_cents)}</span></Row>
            <Row term="수수료"><span data-numeric>−{formatCad(pay.stripe_fee_cad_cents ?? 0)}</span></Row>
            <Row term="입금 순액"><span data-numeric className="font-bold">{formatCad(pay.settled_net_cad_cents ?? 0)}</span></Row>
          </>
        )}
        {pay.refunded_krw > 0 && (
          <Row term="환불">
            <span data-numeric>{formatKrw(pay.refunded_krw)} · {formatCad(pay.refunded_cad_cents)}</span>
            {pay.refunded_at && <span className="text-muted-text"> · {formatKoDateTime(pay.refunded_at)}</span>}
          </Row>
        )}
        {pay.dispute_status && (
          <Row term="분쟁">
            <span className={openDispute ? 'font-bold text-sale' : undefined}>{DISPUTE_STATUS_KO[pay.dispute_status] ?? pay.dispute_status}</span>
            {pay.dispute_opened_at && <span className="text-muted-text"> · {formatKoDateTime(pay.dispute_opened_at)} 접수</span>}
            {pay.dispute_loss_cad_cents > 0 && (
              <span data-numeric className="block text-muted-text">
                빠져나간 금액 {formatCad(pay.dispute_loss_cad_cents)} (분쟁 수수료 {formatCad(pay.dispute_fee_cad_cents)} 포함)
              </span>
            )}
          </Row>
        )}
      </dl>
      {children}
    </section>
  );
}

const REFUND_STATUS_KO: Record<string, string> = {
  succeeded: '환불됨', pending: '처리 중', requires_action: '확인 필요', failed: '실패', canceled: '취소됨',
};

/** 환불 내역(Stripe 의 지금 값)과 환불 실행 */
function Refunds({ refund, orderId, orderNo, note }: { refund: RefundState | null; orderId: string; orderNo: string; note: string }) {
  return (
    <div id="refund" className="mt-8 scroll-mt-24">
      <h3 className="text-body font-bold text-ink">환불</h3>
      {!refund ? (
        <p role="alert" className="mt-3 text-body text-error">Stripe 에서 지금 결제 상태를 확인하지 못해 환불을 열지 않았습니다. Stripe 화면에서 확인해 주십시오.</p>
      ) : (
        <>
          {refund.refunds.length > 0 && (
            <ul className="mt-3 border-t border-outline">
              {refund.refunds.map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-3 border-b border-outline py-3 text-util">
                  <span className="text-ink">
                    {REFUND_STATUS_KO[r.status] ?? r.status}
                    <span className="text-muted-text"> · {formatKoDateTime(r.createdAt)}{r.note && ` · ${r.note}`}</span>
                  </span>
                  <span data-numeric className="font-bold text-ink">{formatKrw(r.amountKrw)}</span>
                </li>
              ))}
            </ul>
          )}
          {refund.disputed ? (
            <p role="alert" className="mt-3 text-body text-error">분쟁이 있는 결제라 환불을 막았습니다. 분쟁과 환불로 돈이 두 번 나갈 수 있습니다. Stripe 에서 분쟁부터 처리해 주십시오.</p>
          ) : refund.remainingKrw > 0 ? (
            /* 환불하면 한도가 바뀐다. key 로 폼을 새로 만들지 않는다 — 요청 결과 문장이 사라진다 */
            <RefundControl orderId={orderId} orderNo={orderNo} remainingKrw={refund.remainingKrw} defaultNote={note} />
          ) : (
            <p className="mt-3 text-body text-muted-text">전액 환불했습니다.</p>
          )}
        </>
      )}
    </div>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <dt className="w-24 shrink-0 text-muted-text">{term}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

function Amount({ term, value }: { term: string; value: number }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-text">{term}</dt>
      <dd data-numeric className="text-ink">{formatKrw(value)}</dd>
    </div>
  );
}
