import 'server-only';

import type Stripe from 'stripe';
import { alertAmount, sendOpsAlert } from '@/lib/email/ops-alert';
import { getStripe } from '@/lib/stripe';
import { PAYMENT_ISSUE_KO, settlementPatch, type PaymentIssueKind } from '@/lib/stripe-settlement';
import type { createAdminClient } from '@/lib/supabase/admin';
import type { OrderRow } from '@/lib/supabase/types';

/**
 * Stripe 결제를 주문에 적는 공통 동작. 웹훅과 관리자의 「주문에 연결」이 같이 쓴다 —
 * 두 곳이 따로 적으면 연결한 주문만 수수료가 비는 일이 생긴다.
 */
type Admin = ReturnType<typeof createAdminClient>;

/** 다시 하면 될 수 있는 실패. 웹훅은 500 으로 바꿔 재전송을 받는다 */
export class RetryableError extends Error {}

export const idOf = (x: string | { id: string } | null | undefined): string | null => (typeof x === 'string' ? x : (x?.id ?? null));

/** 실결제/테스트 표시. 결제 반영이 이 칸에 기대지 않도록 따로 적는다 — 실패해도 결제는 그대로다 */
export async function markLivemode(admin: Admin, orderId: string, livemode: boolean): Promise<void> {
  const { error } = await admin.from('orders').update({ stripe_livemode: livemode }).eq('id', orderId);
  if (error) console.error('[stripe] 실결제 표시 실패', error.code);
}

export type OrderRef = Pick<OrderRow, 'id' | 'order_no'>;

/** balance transaction 하나를 읽어 정산 칸에 옮긴다. 조회·쓰기 실패는 다시 받는다. */
export async function recordSettlement(admin: Admin, order: OrderRef, btId: string, pi: string, livemode: boolean): Promise<void> {
  let bt: Stripe.BalanceTransaction;
  try {
    bt = await getStripe().balanceTransactions.retrieve(btId);
  } catch {
    throw new RetryableError('balance transaction 조회');
  }
  const patch = settlementPatch(bt);
  if (!patch) {
    // 다시 받아도 같다. 수수료를 못 적었다는 사실을 남긴다
    await recordIssue(admin, { kind: 'settlement_currency', stripeRef: pi, order, amount: bt.amount, currency: bt.currency, livemode, detail: '' });
    return;
  }
  const { error } = await admin.from('orders').update(patch).eq('id', order.id).is('stripe_balance_txn_id', null);
  if (error) throw new RetryableError('정산 기록');
}

/** 결제 확정 직후 정산을 적는다. 아직 balance transaction 이 없으면 이후 charge.updated 가 채운다. */
export async function recordSettlementFromIntent(admin: Admin, order: OrderRef, pi: string, livemode: boolean): Promise<void> {
  let btId: string | null;
  try {
    const intent = await getStripe().paymentIntents.retrieve(pi, { expand: ['latest_charge'] });
    const charge = intent.latest_charge;
    btId = charge && typeof charge !== 'string' ? idOf(charge.balance_transaction) : null;
  } catch {
    throw new RetryableError('결제 조회');
  }
  if (btId) await recordSettlement(admin, order, btId, pi, livemode);
}

/** 주문에 반영하지 못한 건을 남기고, 처음 남긴 것이면 운영자에게 알린다. */
export async function recordIssue(
  admin: Admin,
  i: { kind: PaymentIssueKind; stripeRef: string; order: OrderRef | null; amount: number | null; currency: string | null; livemode: boolean; detail: string },
): Promise<void> {
  console.error('[stripe] 미반영', i.kind, i.order?.order_no ?? '주문 없음', i.stripeRef);
  const { data, error } = await admin
    .from('payment_issues')
    .upsert(
      { kind: i.kind, stripe_ref: i.stripeRef, order_id: i.order?.id ?? null, amount: i.amount, currency: i.currency, livemode: i.livemode, detail: i.detail },
      { onConflict: 'kind,stripe_ref', ignoreDuplicates: true },
    )
    .select('id');
  if (error) throw new RetryableError('미반영 결제 기록');
  if (!data?.length) return;
  const ko = PAYMENT_ISSUE_KO[i.kind];
  await sendOpsAlert({
    title: ko.title,
    lines: [`${i.order?.order_no ?? i.detail} · ${alertAmount(i.amount, i.currency)}`, ko.todo],
    path: '/admin',
    test: !i.livemode,
  });
}
