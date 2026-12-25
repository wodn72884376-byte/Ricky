import { formatKoDateTime } from '@/lib/date';
import { DeclineCancelControl } from './order-controls';

/** 고객이 누른 취소 요청. 환불은 아래 카드 결제 칸에서 한다 — 돈이 나가는 곳을 둘로 만들지 않는다 */
export function CancelRequest({
  orderId,
  requestedAt,
  reason,
  beforeSourcing,
  isCard,
  refunded,
}: {
  orderId: string;
  requestedAt: string;
  reason: string | null;
  /** 결제 완료 단계의 취소 — 자동 환불을 시도한 주문이다 */
  beforeSourcing: boolean;
  isCard: boolean;
  /** Stripe 에 남은 금액이 없다. 웹훅이 상태를 바꾸기 전이다 */
  refunded: boolean;
}) {
  return (
    <section className="mt-8 border border-ink p-5">
      <h2 className="text-editorial font-bold text-ink">고객이 취소를 요청했습니다</h2>
      <p className="mt-2 text-meta text-muted-text">
        {formatKoDateTime(requestedAt)}
        {reason && ` · ${reason}`}
      </p>
      {refunded ? (
        <p className="mt-4 text-body text-ink">
          전액 환불을 Stripe 에 요청했습니다. 처리되면 주문 상태가 환불 완료로 바뀝니다. 구매하거나 출고하지 마십시오.
        </p>
      ) : (
        <>
          <p className="mt-4 text-body text-ink">
            {beforeSourcing
              ? '자동 환불이 끝나지 않았습니다. 구매하지 말고 전액 환불해 주십시오.'
              : '아직 특송사에 넘기지 않았으면 전액 환불해 주십시오. 이미 산 상품은 공식몰에 따로 반품해 주십시오.'}
          </p>
          <div className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-3">
            <a
              href={isCard ? '#refund' : '#status'}
              className="flex min-h-11 items-center text-body font-bold text-ink underline underline-offset-4"
            >
              {isCard ? '환불하러 가기' : '주문 상태에서 취소로 바꾸기'}
            </a>
            <DeclineCancelControl orderId={orderId} />
          </div>
        </>
      )}
    </section>
  );
}
