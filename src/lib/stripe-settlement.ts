/**
 * Stripe 정산·환불·분쟁을 주문 행으로 옮기는 순수 함수 (2026-12-21, 회계 재무 요청).
 *
 * Stripe 계정 통화가 CAD 라 KRW 결제는 CAD 로 환전돼 들어온다. balance transaction 의
 * amount / fee / net 은 정산 통화(CAD)의 **최소 단위(센트)** 정수이고, exchange_rate 는 **최소 단위끼리의** 환율이다.
 * KRW 는 zero-decimal 이라 **원 × rate = CAD 센트** (실측 2026-12-21: 449,500원 × 0.10785 = 48,479센트 = C$484.79).
 * 그대로 옮기기만 하고 다시 계산하지 않는다 — Stripe 가 실제로 쓴 값이 기준이다.
 */

export type BalanceTxnLike = {
  id: string;
  amount: number;
  fee: number;
  net: number;
  currency: string;
  exchange_rate: number | null;
};

export type SettlementPatch = {
  stripe_balance_txn_id: string;
  settled_gross_cad_cents: number;
  stripe_fee_cad_cents: number;
  settled_net_cad_cents: number;
  stripe_fx_rate: number | null;
};

/** CAD 가 아닌 통화로 정산됐으면 null — 칸 이름이 CAD 라 다른 통화를 넣으면 장부가 틀린다. */
export function settlementPatch(bt: BalanceTxnLike): SettlementPatch | null {
  if (bt.currency.toLowerCase() !== 'cad') return null;
  for (const n of [bt.amount, bt.fee, bt.net]) if (!Number.isInteger(n)) return null;
  return {
    stripe_balance_txn_id: bt.id,
    settled_gross_cad_cents: bt.amount,
    stripe_fee_cad_cents: bt.fee,
    settled_net_cad_cents: bt.net,
    stripe_fx_rate: bt.exchange_rate,
  };
}

export type ChargeRefundLike = {
  amount: number;
  amount_refunded: number;
  currency: string;
};

/**
 * 환불 반영. 전액 환불이면 status 를 refunded 로 옮긴다.
 * 부분 환불은 status 를 두고 누적액만 적는다 — 나머지 상품은 계속 진행되기 때문이다.
 */
export function refundPatch(c: ChargeRefundLike, now: string): { refunded_krw: number; refunded_at: string; full: boolean } | null {
  if (c.currency.toLowerCase() !== 'krw') return null;
  if (!Number.isInteger(c.amount_refunded) || c.amount_refunded <= 0) return null;
  return { refunded_krw: c.amount_refunded, refunded_at: now, full: c.amount_refunded >= c.amount };
}

export type RefundLike = {
  status: string | null;
  balance_transaction: string | { amount: number; currency: string } | null;
};

/**
 * 환불로 CAD 잔액에서 빠져나간 누적액(센트). 환불은 각자 balance transaction 과 환율이 있으므로
 * 그 금액(음수)의 절댓값을 더한다. 결제 때 환율로 역산하지 않는다.
 * 성공한 환불만, CAD 정산만 센다. 아직 balance transaction 이 펼쳐지지 않은 환불은 빼고 complete=false.
 */
export function refundedCadCents(refunds: RefundLike[]): { cents: number; complete: boolean } {
  let cents = 0;
  let complete = true;
  for (const r of refunds) {
    if (r.status !== 'succeeded') continue;
    const bt = r.balance_transaction;
    if (!bt || typeof bt === 'string' || bt.currency.toLowerCase() !== 'cad' || !Number.isInteger(bt.amount)) {
      complete = false;
      continue;
    }
    cents += Math.abs(bt.amount);
  }
  return { cents, complete };
}

/** 전액 환불로 refunded 를 받아도 되는 상태 — 결제 전·취소 주문은 건드리지 않는다. */
export const REFUNDABLE_STATUSES = ['paid', 'sourcing', 'at_forwarder', 'shipped', 'in_customs', 'delivered'] as const;
