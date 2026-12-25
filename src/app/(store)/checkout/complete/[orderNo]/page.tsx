import Image from 'next/image';
import Link from 'next/link';
import { Container, NarrowShell } from '@/components/layout/container';
import { ButtonLink } from '@/components/ui/button';
import { findProduct } from '@/lib/catalog';
import { maskPccc } from '@/lib/customs';
import { formatKoDate } from '@/lib/date';
import { formatKrw } from '@/lib/money';
import { ORDER_FLOW } from '@/lib/orders';
import { createClient } from '@/lib/supabase/server';
import { CartPurchased } from '@/components/store/cart-purchased';
import { PendingRefresh } from './pending-refresh';

export const dynamic = 'force-dynamic';
export const metadata = { title: '주문 완료', robots: { index: false } };

/**
 * 카드 결제 뒤 돌아오는 화면 (DESIGN.md §14 Success — 주문 완료).
 *
 * **이 화면에 왔다는 것은 결제의 증거가 아니다.** 결제 확정은 Stripe 웹훅만 한다
 * (`api/stripe/webhook`). 웹훅이 몇 초 늦을 수 있으므로 아직 `pending_payment` 이면
 * "확인하고 있다" 고 쓰고, 완료라고 쓰지 않는다 (§12-8). 확인 중에는 `PendingRefresh` 가
 * 몇 초마다 다시 그려 완료로 넘어간다.
 *
 * 2026-12-21 재구성(사장님 요청): 왼쪽은 상태와 이후 진행, 오른쪽은 영수증처럼 읽히는 요약.
 * 그림자·틴트 없이 헤어라인과 여백으로만 나눈다 (§6).
 *
 * 본인 주문만 읽힌다(RLS `orders_self_read`). 없거나 남의 주문이면 같은 화면이다.
 * 개인통관고유부호는 `maskPccc` 로만 보인다 (규칙 4). `select('*')` 금지 — orders 는 컬럼 단위 grant.
 */
export default async function CompletePage({ params }: PageProps<'/checkout/complete/[orderNo]'>) {
  const { orderNo } = await params;

  const supabase = await createClient();
  const { data: order } = await supabase
    .from('orders')
    .select('id, order_no, status, placed_at, receiver_name, postcode, address1, address2, pccc, contact_email, subtotal_krw, shipping_krw, total_krw, duty_free_expected')
    .eq('order_no', orderNo)
    .maybeSingle();

  if (!order) {
    return (
      <Container as="section" className="py-20">
        <NarrowShell width="prose">
          <h1 className="text-editorial font-medium text-ink">주문을 찾을 수 없습니다</h1>
          <p className="mt-4 text-body text-muted-text">로그인하신 계정의 주문 내역만 확인하실 수 있습니다.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/account/orders" chevron>주문 내역 보기</ButtonLink>
          </div>
        </NarrowShell>
      </Container>
    );
  }

  const { data: items } = await supabase
    .from('order_items')
    .select('variant_id, product_name_snapshot, option_snapshot, qty, unit_price_krw')
    .eq('order_id', order.id)
    .order('created_at');

  // 사진은 공개 뷰(store_variants, 원가 칸 없음)로만 찾는다. 못 찾으면 사진 없이 — 다른 사진을 걸지 않는다.
  const variantIds = (items ?? []).map((it) => it.variant_id);
  const { data: views } = variantIds.length
    ? await supabase.from('store_variants').select('variant_id, color, size, products!inner(slug)').in('variant_id', variantIds)
    : { data: [] };
  type View = { variant_id: string; color: string | null; size: string | null; products: { slug: string } | null };
  const rows = (views ?? []) as unknown as View[];
  const imageOf = new Map(
    rows.map((v) => {
      const p = v.products ? findProduct(v.products.slug) : undefined;
      const variant = p?.variants.find((x) => x.color === v.color);
      return [v.variant_id, { src: variant?.cardImage ?? null, brand: p?.brand ?? null }] as const;
    }),
  );

  const pending = order.status === 'pending_payment';
  const paid = !pending && order.status !== 'cancelled' && order.status !== 'refunded';
  const purchased = rows.flatMap((v) => {
    const qty = (items ?? []).filter((it) => it.variant_id === v.variant_id).reduce((n, it) => n + it.qty, 0);
    return v.products && v.color ? [{ id: v.products.slug, size: v.size, color: v.color, qty }] : [];
  });
  const title = paid ? '결제가 완료되었습니다' : pending ? '결제를 확인하고 있습니다' : '결제되지 않은 주문입니다';

  return (
    <Container as="section" className="py-14 lg:py-24">
      {pending && <PendingRefresh />}
      {paid && <CartPurchased orderNo={order.order_no} items={purchased} />}

      <div className="grid gap-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-24">
        {/* ── 상태 ── */}
        <div className="max-w-[var(--measure-prose)]">
          <p data-numeric className="text-meta text-muted-text">
            주문번호 {order.order_no} · {formatKoDate(order.placed_at)}
          </p>
          {/* 확인 중 → 완료로 바뀌는 순간을 스크린리더에도 알린다 */}
          <h1 role="status" className="mt-4 text-headline font-medium text-ink">
            {title}
          </h1>

          {paid ? (
            <p className="mt-6 text-body text-ink">
              캐나다 공식 온라인 및 오프라인 스토어에서 상품 구매와 실물 검수를 마친 뒤 출고됩니다.
              <br />
              진행 상황은 주문 상세 화면에서 언제든 확인하실 수 있습니다.
            </p>
          ) : pending ? (
            // 문장 단위로 끊는다 (2026-12-21 사장님 지정 줄바꿈)
            <div className="mt-6 flex flex-col gap-4 text-body text-ink">
              <p>
                카드사 승인 결과를 기다리고 있습니다.
                <br />
                보통 몇 초 안에 확인이 완료되며, 승인 시 자동으로 결제 완료 화면으로 전환됩니다.
              </p>
              <p>결제창을 닫으셨다면 결제는 진행되지 않았습니다. 이 주문은 30분 뒤 자동으로 취소됩니다.</p>
            </div>
          ) : (
            <p className="mt-6 text-body text-ink">
              결제창이 닫혔거나 유효 시간이 지나 주문이 취소되었습니다.
              <br />
              청구된 금액은 없습니다.
            </p>
          )}

          {paid && (
            <section className="mt-12">
              <h2 className="text-label font-semibold text-ink">주문 진행 안내</h2>
              {/* 실제 순서가 있는 과정이라 번호를 쓴다. 현재 단계만 반전 블랙 (§14 — 색이 아니라 반전) */}
              <ol className="mt-4 border-t border-outline">
                {ORDER_FLOW.slice(0, 4).map((step, i) => {
                  const current = step.key === order.status;
                  return (
                    <li key={step.key} className="flex items-start gap-4 border-b border-outline py-4">
                      <span
                        aria-hidden="true"
                        className={
                          current
                            ? 'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-inverted bg-ink text-meta font-semibold text-paper'
                            : 'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-inverted border border-outline text-meta text-muted-text'
                        }
                      >
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className={current ? 'text-product font-semibold text-ink' : 'text-product text-ink'}>
                          {step.label}
                          {current && <span className="sr-only"> (현재 단계)</span>}
                        </p>
                        <p className="mt-1 text-meta text-muted-text">{step.hint}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-4 text-meta text-muted-text">
                캘거리에서 주 3회 출고하며, 출고 후 한국 자택까지 영업일 기준 7~14일이 소요됩니다.
              </p>
            </section>
          )}

          <div className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-4">
            <ButtonLink href={`/orders/${order.order_no}`} chevron>
              주문 상세 보기
            </ButtonLink>
            <Link href="/" className="text-product text-ink underline underline-offset-4">
              계속 둘러보기
            </Link>
          </div>
        </div>

        {/* ── 요약 ── */}
        <aside aria-label="주문 요약" className="flex flex-col gap-12">
          <section>
            <h2 className="text-label font-semibold text-ink">주문 상품</h2>
            <ul className="mt-4 border-t border-outline">
              {(items ?? []).map((it, i) => {
                const img = imageOf.get(it.variant_id);
                return (
                  <li key={`${it.variant_id}-${i}`} className="flex gap-5 border-b border-outline py-5">
                    <div className="relative aspect-[4/5] w-20 shrink-0 bg-skeleton md:w-24">
                      {img?.src && <Image src={img.src} alt="" fill sizes="96px" className="object-cover" />}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      {img?.brand && <span className="text-meta text-muted-text">{img.brand}</span>}
                      <span className="text-product text-ink">{it.product_name_snapshot}</span>
                      <span className="text-meta text-muted-text">
                        {it.option_snapshot && `${it.option_snapshot} · `}수량 {it.qty}
                      </span>
                      <span data-numeric className="mt-auto pt-2 text-product font-semibold text-ink">
                        {formatKrw(it.unit_price_krw * it.qty)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>

            <dl className="mt-5 flex flex-col gap-2 text-product">
              <div className="flex justify-between">
                <dt className="text-muted-text">상품 금액</dt>
                <dd data-numeric className="text-ink">{formatKrw(order.subtotal_krw)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-text">국제 배송비</dt>
                <dd data-numeric className="text-ink">{formatKrw(order.shipping_krw)}</dd>
              </div>
              <div className="mt-3 flex items-baseline justify-between border-t border-ink pt-4">
                <dt className="font-semibold text-ink">{paid ? '결제 금액' : '주문 금액'}</dt>
                <dd data-numeric className="text-editorial font-medium text-ink">{formatKrw(order.total_krw)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-meta text-muted-text">
              관세·부가세는 결제 금액에 포함되어 있지 않습니다.
              {order.duty_free_expected === false ? ' 통관 시 수취인이 납부하셔야 합니다.' : ' 이 주문은 관세·부가세 면제가 예상됩니다.'}
            </p>
          </section>

          <section>
            <h2 className="text-label font-semibold text-ink">받는 분</h2>
            <dl className="mt-4 flex flex-col gap-3 border-t border-outline pt-4 text-product">
              <Row label="이름">{order.receiver_name}</Row>
              <Row label="주소">
                ({order.postcode}) {order.address1}
                {order.address2 && ` ${order.address2}`}
              </Row>
              <Row label="통관부호" numeric>
                {maskPccc(order.pccc)}
              </Row>
              {order.contact_email && <Row label="연락 이메일">{order.contact_email}</Row>}
            </dl>
          </section>
        </aside>
      </div>
    </Container>
  );
}

function Row({ label, numeric, children }: { label: string; numeric?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <dt className="w-24 shrink-0 text-muted-text">{label}</dt>
      <dd data-numeric={numeric || undefined} className="min-w-0 break-words text-ink">
        {children}
      </dd>
    </div>
  );
}
