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

// ── 결제 완료 이벤트 판정 ─────────────────────────────────────────────────────

export type PaidOrderLike = {
  status: string;
  total_krw: number;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
};

export type PaymentIssueKind =
  | 'order_missing'
  | 'cancelled_paid'
  | 'session_mismatch'
  | 'amount_mismatch'
  | 'already_paid'
  | 'settlement_currency'
  | 'dispute_unmatched'
  | 'refund_unmatched'
  | 'refund_failed';

/** 관리자 화면·알림 메일이 쓰는 이름. 무엇을 해야 하는지까지 적는다 */
export const PAYMENT_ISSUE_KO: Record<PaymentIssueKind, { title: string; todo: string }> = {
  order_missing: { title: '주문을 찾을 수 없는 결제', todo: 'Stripe 에서 결제를 확인하고 환불해 주십시오.' },
  cancelled_paid: { title: '취소된 주문에 들어온 결제', todo: '진행할 주문이면 주문에 연결하고, 아니면 Stripe 에서 환불해 주십시오.' },
  session_mismatch: { title: '결제창이 다른 결제', todo: 'Stripe 결제를 확인한 뒤 주문에 연결하거나 환불해 주십시오.' },
  amount_mismatch: { title: '금액이 다른 결제', todo: 'Stripe 에서 결제 금액을 확인하고 환불해 주십시오.' },
  already_paid: { title: '이미 결제된 주문의 추가 결제', todo: '이중 결제일 수 있습니다. Stripe 에서 확인하고 환불해 주십시오.' },
  settlement_currency: { title: 'CAD 가 아닌 정산', todo: 'Stripe 정산 통화 설정을 확인해 주십시오. 수수료가 기록되지 않았습니다.' },
  dispute_unmatched: { title: '주문을 찾을 수 없는 분쟁', todo: 'Stripe 에서 분쟁 기한과 내용을 확인해 주십시오.' },
  refund_failed: { title: '실패한 환불', todo: '고객이 돈을 받지 못했습니다. Stripe 에서 이유를 확인하고 다른 방법으로 돌려주십시오.' },
  refund_unmatched: { title: '주문을 찾을 수 없는 환불', todo: 'Stripe 에서 환불한 결제를 확인하고 주문에 직접 반영해 주십시오.' },
};

/** 관리자가 「주문에 연결」로 되살릴 수 있는 기록. 나머지는 돌려주는 것이 답이다 */
export const LINKABLE_ISSUES: readonly string[] = ['cancelled_paid', 'session_mismatch'] satisfies PaymentIssueKind[];

export type PaidDecision =
  /** 결제 대기 주문을 결제 완료로 옮긴다 */
  | { kind: 'confirm' }
  /** 이미 반영된 결제다. 정산 칸만 비어 있으면 채운다 */
  | { kind: 'settled_check' }
  /** 운영자가 손으로 결제 완료로 올린 주문이다. 결제 id 를 이어 준다 */
  | { kind: 'link' }
  | { kind: 'issue'; issue: PaymentIssueKind };

/**
 * 결제가 끝났다는 이벤트를 주문에 어떻게 반영할지 정한다. **돈은 이미 받았다** —
 * 반영하지 않는 경우는 전부 운영자가 볼 수 있는 기록(`issue`)으로 남긴다.
 */
export function decidePaid(
  order: PaidOrderLike | null,
  s: { id: string; currency: string | null; amount_total: number | null; payment_intent: string | null },
): PaidDecision {
  if (!order) return { kind: 'issue', issue: 'order_missing' };
  // 같은 이벤트가 다시 온 것 — 결제 id 가 이미 이 주문에 적혀 있다
  if (s.payment_intent && order.stripe_payment_intent_id === s.payment_intent) return { kind: 'settled_check' };
  if (order.stripe_checkout_session_id !== s.id) return { kind: 'issue', issue: 'session_mismatch' };
  if (s.currency?.toLowerCase() !== 'krw' || s.amount_total !== order.total_krw) return { kind: 'issue', issue: 'amount_mismatch' };
  if (order.status === 'pending_payment') return { kind: 'confirm' };
  if (order.status === 'cancelled') return { kind: 'issue', issue: 'cancelled_paid' };
  return order.stripe_payment_intent_id ? { kind: 'issue', issue: 'already_paid' } : { kind: 'link' };
}

// ── 분쟁 ─────────────────────────────────────────────────────────────────────

export type DisputeTxnLike = { net: number; fee: number; currency: string };

/**
 * 분쟁이 CAD 잔액에서 가져간 금액(센트). 분쟁이 열리면 원금 + 수수료가 빠지고, 이기면 원금이 되돌아온다 —
 * 분쟁의 balance transaction 전부의 net 을 더해 부호를 뒤집는다. CAD 가 아닌 줄은 세지 않는다.
 */
export function disputeLoss(txns: DisputeTxnLike[]): { dispute_loss_cad_cents: number; dispute_fee_cad_cents: number } {
  const cad = txns.filter((t) => t.currency.toLowerCase() === 'cad' && Number.isInteger(t.net) && Number.isInteger(t.fee));
  return {
    dispute_loss_cad_cents: Math.max(0, -cad.reduce((a, t) => a + t.net, 0)),
    dispute_fee_cad_cents: Math.max(0, cad.reduce((a, t) => a + t.fee, 0)),
  };
}

/** 끝난 분쟁 상태. 그 밖의 값이 적혀 있으면 아직 대응할 수 있는 분쟁이다 */
export const CLOSED_DISPUTE_STATUSES = ['won', 'lost', 'warning_closed', 'prevented'] as const;

export const DISPUTE_STATUS_KO: Record<string, string> = {
  warning_needs_response: '사전 조회 — 답변 필요',
  warning_under_review: '사전 조회 — 심사 중',
  warning_closed: '사전 조회 종료',
  needs_response: '답변 필요',
  under_review: '심사 중',
  won: '승소',
  lost: '패소',
  prevented: '예방됨',
};

/** Stripe 대시보드의 결제 화면. 테스트 결제는 주소가 다르다 */
export function stripePaymentUrl(paymentIntentId: string, livemode: boolean | null): string {
  return `https://dashboard.stripe.com/${livemode === false ? 'test/' : ''}payments/${paymentIntentId}`;
}

// ── 관리자 환불 ───────────────────────────────────────────────────────────────

/** 이 상태의 분쟁은 환불을 막지 않는다. 패소(lost)는 막는다 — 돈이 이미 고객에게 갔다 */
const REFUND_OK_DISPUTES: readonly string[] = ['won', 'warning_closed', 'prevented'];

export function disputeBlocksRefund(statuses: string[]): boolean {
  return statuses.some((s) => !REFUND_OK_DISPUTES.includes(s));
}

/** `449,500` → 449500. 원 단위 정수만 받는다 (×100 하지 않는다) */
export function parseKrw(raw: string): number | null {
  const s = raw.trim().replace(/원$/, '').trim();
  if (!/^(\d{1,3}(,\d{3})+|\d+)$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
