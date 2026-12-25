import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { formatKrw } from '@/lib/money';
import { CUSTOMS_ESTIMATE_NOTICE, maskPccc } from '@/lib/customs';
import { CANCEL_DECLINED, CANCEL_TOO_LATE, type CancelView } from '@/lib/order-cancel';
import { CUSTOMS_HELD, trackingPage, type StepDates } from '@/lib/order-progress';
import { ORDER_FLOW, ORDER_TERMINAL } from '@/lib/orders';
import { OrderCancel } from './order-cancel';
import { TrackingLink } from './tracking-link';
import type { OrderStatus } from '@/lib/supabase/types';

/**
 * 주문 상세 (docs/IA.md §1).
 *
 * 표현 전용이다 — 조회와 접근 제어는 호출하는 쪽이 한다.
 * 그래야 실제 라우트와 개발 미리보기가 같은 화면을 공유한다.
 *
 * 규칙:
 *   - **개인통관고유부호는 마스킹해서만 보여준다** (PROJECT.md §3.4). 원문을 화면에 두지 않는다.
 *   - **가격을 분해하지 않는다** — 상품가와 배송비만. 원가·수수료·마진은 어떤 고객 화면에도 없다 (§3.1).
 *   - 관세는 결제 금액에 포함되지 않았음을 명시한다(DDU).
 */

/**
 * 주문 품목 한 줄. **전부 주문 당시의 스냅샷이다** (`order_items`).
 *
 * 사진과 상품 링크가 없다. 그것들을 채우려면 살아 있는 `product_variants` → `products` 를
 * 조인해야 하는데, 그 테이블은 고객 롤에 닫혀 있다 (20260830000011) — 원가 컬럼이
 * 같은 행에 있기 때문이다. 뚫는다 해도 단종·비공개된 상품은 조인이 비어 어긋나고,
 * 최악의 경우 **주문한 것과 다른 사진**이 걸린다.
 *
 * 이 주문의 사진은 검수 기록(`inspection_photos`)이 맡는다. 그쪽은 주문 소유자에게
 * 열려 있고, 애초에 "무엇을 받게 되는가"의 증거는 그 사진이다.
 */
export type OrderDetailItem = {
  name: string;
  option: string | null;
  qty: number;
  unitPriceKrw: number;
};

export type OrderDetail = {
  orderNo: string;
  status: OrderStatus;
  placedAt: string;
  receiverName: string;
  receiverPhone: string;
  postcode: string;
  address1: string;
  address2: string | null;
  /** 원문. 이 컴포넌트가 마스킹해서 렌더한다 */
  pccc: string;
  contactEmail: string | null;
  items: OrderDetailItem[];
  subtotalKrw: number;
  shippingKrw: number;
  totalKrw: number;
  /** 이미 일부 환불한 금액을 뺀, 취소하면 돌려받을 금액 */
  refundableKrw: number;
  /** 주문 시점에 계산한 예상 세액(원). 저장된 값이 없으면 null — 지어내지 않는다 */
  estimatedTaxKrw: number | null;
  dutyFree: boolean;
  trackingNo: string | null;
  carrier: string | null;
  /** 단계별 날짜. 모르는 단계는 없다 */
  stepDates: StepDates;
  /** 세관에서 통관이 보류된 상태 */
  customsHeld: boolean;
  /** 지금 고객이 할 수 있는 취소 (`cancelView`) */
  cancel: CancelView;
};

export function OrderDetailView({ order }: { order: OrderDetail }) {
  const currentIndex = ORDER_FLOW.findIndex((s) => s.key === order.status);
  const terminal = ORDER_TERMINAL[order.status];
  const lookup = trackingPage(order.carrier);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-body text-muted-text">주문번호</p>
          <h1 data-numeric className="mt-1 text-headline font-medium">{order.orderNo}</h1>
          <p className="mt-2 text-meta text-muted-text">{order.placedAt} 주문</p>
        </div>
        <ButtonLink href="/support" size="md" chevron>
          이 주문 문의하기
        </ButtonLink>
      </div>

      {order.cancel === 'open' && (
        <div role="status" className="mt-10 border border-outline p-5 text-body text-ink">
          <p className="font-semibold">{order.status === 'paid' ? '주문 취소를 접수했습니다.' : '취소 요청을 접수했습니다.'}</p>
          <p className="mt-2">
            {order.status === 'paid'
              ? '결제하신 금액은 전액 환불해 드립니다. 카드사 사정에 따라 명세서 반영까지 3~5영업일이 더 걸릴 수 있습니다.'
              : '확인한 뒤 결제하신 금액을 전액 환불해 드립니다. 특송사에 이미 넘어갔다면 취소가 어려울 수 있습니다.'}
          </p>
        </div>
      )}

      {terminal ? (
        <p className="mt-10 border border-outline p-5 text-body text-ink">{terminal}</p>
      ) : (
        <section className="mt-12">
          <h2 className="text-editorial font-medium">진행 상황</h2>
          {/* 색이 아니라 반전과 웨이트로 현재 단계를 표시한다 (§14) */}
          <ol className="mt-5 flex flex-col border border-outline">
            {ORDER_FLOW.map((step, i) => {
              const done = i < currentIndex;
              const current = i === currentIndex;
              const held = current && order.customsHeld;
              // 앞으로 갈 단계에는 날짜를 적지 않는다
              const date = i <= currentIndex ? order.stepDates[step.key] : undefined;
              return (
                <li
                  key={step.key}
                  className="flex items-start gap-4 border-b border-outline px-5 py-4 last:border-b-0"
                >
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
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-4">
                      <p className={current ? 'text-util font-semibold text-ink' : done ? 'text-util text-ink' : 'text-util text-muted-text'}>
                        {step.label}
                        {current && step.key !== 'delivered' && (
                          <span className={held ? 'ml-2 text-meta font-semibold text-ink' : 'ml-2 text-meta font-normal text-muted-text'}>
                            {held ? '보류' : '진행 중'}
                          </span>
                        )}
                      </p>
                      {date && <span data-numeric className="shrink-0 text-meta text-muted-text">{date}</span>}
                    </div>
                    {held ? (
                      <p className="mt-1 text-meta text-ink">{CUSTOMS_HELD}</p>
                    ) : (
                      current && step.hint && <p className="mt-1 text-meta text-muted-text">{step.hint}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {order.trackingNo ? (
            <>
              <p className="mt-4 text-util text-ink">
                {order.carrier} <span data-numeric className="font-semibold">{order.trackingNo}</span>
              </p>
              {lookup && <TrackingLink trackingNo={order.trackingNo} page={lookup} />}
            </>
          ) : order.status === 'delivered' ? null : (
            <p className="mt-4 text-meta text-muted-text">출고 후 송장번호가 등록되면 메일로 안내해 드립니다.</p>
          )}
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-editorial font-medium">주문 상품</h2>
        <ul className="mt-5 border-t border-outline">
          {order.items.map((item, i) => (
            <li
              key={`${item.name}-${item.option}-${i}`}
              className="flex items-start gap-4 border-b border-outline py-5"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-product text-ink">{item.name}</span>
                <span className="text-meta text-muted-text">
                  {item.option && `${item.option} · `}수량 {item.qty}
                </span>
              </div>
              <span data-numeric className="shrink-0 text-product font-semibold text-ink">
                {formatKrw(item.unitPriceKrw * item.qty)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-16">
        <section>
          <h2 className="text-editorial font-medium">받는 분</h2>
          <dl className="mt-5 flex flex-col gap-3 text-util">
            <div className="flex gap-4">
              <dt className="w-24 shrink-0 text-muted-text">이름</dt>
              <dd className="text-ink">{order.receiverName}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-24 shrink-0 text-muted-text">연락처</dt>
              <dd data-numeric className="text-ink">{order.receiverPhone}</dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-24 shrink-0 text-muted-text">주소</dt>
              <dd className="text-ink">
                ({order.postcode}) {order.address1}
                {order.address2 && ` ${order.address2}`}
              </dd>
            </div>
            <div className="flex gap-4">
              <dt className="w-24 shrink-0 text-muted-text">통관부호</dt>
              {/* 원문을 렌더하지 않는다 */}
              <dd data-numeric className="text-ink">{maskPccc(order.pccc)}</dd>
            </div>
          </dl>
        </section>

        <section>
          <h2 className="text-editorial font-medium">결제 금액</h2>
          <dl className="mt-5 flex flex-col gap-3 text-util">
            <div className="flex justify-between">
              <dt className="text-muted-text">상품 금액</dt>
              <dd data-numeric className="text-ink">{formatKrw(order.subtotalKrw)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-text">국제 배송비</dt>
              <dd data-numeric className="text-ink">{formatKrw(order.shippingKrw)}</dd>
            </div>
            <div className="mt-2 flex justify-between border-t border-outline pt-4">
              <dt className="font-semibold text-ink">결제 금액</dt>
              <dd data-numeric className="text-editorial font-medium text-ink">{formatKrw(order.totalKrw)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-meta text-muted-text">
            {order.dutyFree
              ? '관세·부가세 면제 예상입니다.'
              : order.estimatedTaxKrw === null
              ? '관세·부가세는 통관 시점에 확정됩니다. 결제 금액에는 포함되어 있지 않습니다.'
              : `관세·부가세 약 ${formatKrw(order.estimatedTaxKrw)}이 통관 시 별도로 부과됩니다. 결제 금액에는 포함되어 있지 않습니다.`}
          </p>
          <p className="mt-3 text-meta text-muted-text">{CUSTOMS_ESTIMATE_NOTICE}</p>
        </section>
      </div>

      {(order.cancel === 'instant' || order.cancel === 'request') && (
        <OrderCancel orderNo={order.orderNo} view={order.cancel} refundableKrw={order.refundableKrw} />
      )}
      {(order.cancel === 'too_late' || order.cancel === 'declined') && (
        <section className="mt-12">
          <h2 className="text-editorial font-medium">주문 취소</h2>
          <p className="mt-3 max-w-[var(--measure-prose)] text-body text-ink">
            {order.cancel === 'too_late'
              ? CANCEL_TOO_LATE
              : CANCEL_DECLINED}
          </p>
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-editorial font-medium">검수 기록</h2>
        <p className="mt-3 max-w-[var(--measure-prose)] text-body text-ink">
          출고 전 실물 택과 시리얼, 사이즈 라벨, 봉제 상태를 촬영해 기록합니다.
          구매 인보이스는 상품과 함께 동봉해 발송합니다.
        </p>
        {/* TODO(data): inspection_photos에서 이 주문의 사진을 읽는다. is_public과 무관하게 주문 소유자는 볼 수 있다 */}
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          {['실물 택과 시리얼', '사이즈 라벨', '봉제 상태', '구매 인보이스'].map((label) => (
            <figure key={label}>
              <div className="flex aspect-square items-center justify-center bg-skeleton">
                <span className="text-meta text-muted-text">출고 전 촬영</span>
              </div>
              <figcaption className="mt-2 text-meta text-muted-text">{label}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="mt-12 border-t border-outline pt-8">
        <h2 className="text-util font-semibold text-ink">교환·반품</h2>
        <p className="mt-2 max-w-[var(--measure-prose)] text-meta text-muted-text">
          해외 배송 상품도 투명한 기준에 따라 교환과 반품이 가능합니다. 국제 배송 중 발생한 파손·분실에 대한 1차 책임은
          RICKY가 부담합니다. 자세한 조건과 절차는{' '}
          <Link href="/policy/returns" className="text-ink underline underline-offset-4">교환·반품 안내</Link>
          에서 확인하실 수 있습니다.
        </p>
      </section>
    </>
  );
}
