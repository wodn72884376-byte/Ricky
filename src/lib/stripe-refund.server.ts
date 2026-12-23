import 'server-only';

import { getStripe } from '@/lib/stripe';
import { disputeBlocksRefund } from '@/lib/stripe-settlement';

/**
 * 관리자 환불이 쓰는 Stripe 의 **지금** 값. DB 의 환불액은 웹훅이 뒤따라 적으므로 한도 판단에 쓰지 않는다.
 */
export type RefundState = {
  /** 아직 돌려주지 않은 금액(원). Stripe 의 결제액 − 환불액(처리 중 포함) */
  remainingKrw: number;
  /** 진행 중이거나 진 분쟁이 있다 — 환불하면 돈이 두 번 나갈 수 있다 */
  disputed: boolean;
  refunds: { id: string; amountKrw: number; status: string; createdAt: string; note: string }[];
};

/** 못 읽으면 던진다. KRW 결제가 아니거나 완료된 결제가 아니면 null */
export async function loadRefundState(paymentIntentId: string): Promise<RefundState | null> {
  const stripe = getStripe();
  const [intent, refunds, disputes] = await Promise.all([
    stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] }),
    stripe.refunds.list({ payment_intent: paymentIntentId, limit: 100 }),
    stripe.disputes.list({ payment_intent: paymentIntentId, limit: 10 }),
  ]);
  const charge = intent.latest_charge;
  if (!charge || typeof charge === 'string' || charge.currency !== 'krw' || charge.status !== 'succeeded') return null;
  return {
    remainingKrw: charge.amount - charge.amount_refunded,
    disputed: disputeBlocksRefund(disputes.data.map((d) => d.status)),
    refunds: refunds.data.map((r) => ({
      id: r.id,
      amountKrw: r.amount,
      status: r.status ?? 'pending',
      createdAt: new Date(r.created * 1000).toISOString(),
      note: r.metadata?.note ?? '',
    })),
  };
}
