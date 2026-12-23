'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/guard';
import { sendInvoice } from '@/lib/email/order-invoice';
import { hasStripeEnv } from '@/lib/env';
import { getStripe } from '@/lib/stripe';
import { recordSettlementFromIntent } from '@/lib/stripe-record.server';
import { LINKABLE_ISSUES } from '@/lib/stripe-settlement';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export type ResolveState = { status: 'idle' | 'error'; message?: string };

/** 미반영 결제를 처리했다고 표시한다. 기록은 지우지 않는다. Stripe 나 주문을 바꾸지 않는다. */
export async function resolvePaymentIssue(_prev: ResolveState, formData: FormData): Promise<ResolveState> {
  if (!(await requireAdmin())) return { status: 'error', message: '권한이 없습니다.' };
  const id = String(formData.get('id') ?? '');
  if (!id) return { status: 'error', message: '기록을 찾을 수 없습니다.' };

  const supabase = await createClient();
  const { error } = await supabase.from('payment_issues').update({ resolved_at: new Date().toISOString() }).eq('id', id).is('resolved_at', null);
  if (error) return { status: 'error', message: '저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  revalidatePath('/admin');
  return { status: 'idle' };
}

/**
 * 취소됐거나 결제창이 달랐던 주문에 들어온 결제를 그 주문에 잇는다. 상태만 손으로 바꾸면 결제 id 가 비어
 * 정산도 환불도 붙지 않는다 — 그래서 결제 id · 결제 완료 · 정산을 한 번에 적는다 (2026-12-23, 회계 재무).
 *
 * 기록에 적힌 값을 믿지 않고 Stripe 에서 결제를 다시 읽어 확인한다: 우리 주문의 결제이고, 완료됐고,
 * 금액이 주문 총액과 같고, 환불되지 않았다. 하나라도 다르면 잇지 않는다.
 */
export async function linkPaymentIssue(_prev: ResolveState, formData: FormData): Promise<ResolveState> {
  if (!(await requireAdmin())) return { status: 'error', message: '권한이 없습니다.' };
  if (!hasStripeEnv()) return { status: 'error', message: 'Stripe 키가 설정되지 않았습니다.' };

  const admin = createAdminClient();
  const { data: issue } = await admin.from('payment_issues').select('*').eq('id', String(formData.get('id') ?? '')).is('resolved_at', null).maybeSingle();
  if (!issue || !issue.order_id || !LINKABLE_ISSUES.includes(issue.kind)) return { status: 'error', message: '연결할 수 있는 기록이 아닙니다.' };

  const { data: order } = await admin
    .from('orders')
    .select('id, order_no, status, total_krw, paid_at, stripe_payment_intent_id')
    .eq('id', issue.order_id)
    .maybeSingle();
  if (!order) return { status: 'error', message: '주문을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  // 이미 이 결제가 이어져 있으면 지난번에 정산만 못 적은 것이다 — 정산부터 다시 한다
  const linkedBefore = order.stripe_payment_intent_id === issue.stripe_ref;
  if (order.stripe_payment_intent_id && !linkedBefore) return { status: 'error', message: '이 주문에는 이미 다른 결제가 연결돼 있습니다. Stripe 에서 환불해 주십시오.' };

  let paidAt: string;
  try {
    const intent = await getStripe().paymentIntents.retrieve(issue.stripe_ref, { expand: ['latest_charge'] });
    const charge = intent.latest_charge;
    const ok =
      intent.status === 'succeeded' && intent.currency === 'krw' && intent.amount_received === order.total_krw &&
      intent.metadata.order_id === order.id && charge !== null && typeof charge !== 'string' && charge.amount_refunded === 0 && !charge.disputed;
    if (!ok) return { status: 'error', message: 'Stripe 의 결제가 이 주문과 맞지 않거나 이미 환불됐습니다. 연결하지 않았습니다.' };
    paidAt = new Date(charge.created * 1000).toISOString();
  } catch {
    return { status: 'error', message: 'Stripe 에서 결제를 확인하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  }

  if (!linkedBefore) {
    const { data: linked, error } = await admin
      .from('orders')
      .update({
        stripe_payment_intent_id: issue.stripe_ref,
        stripe_livemode: issue.livemode,
        paid_at: order.paid_at ?? paidAt,
        ...(order.status === 'cancelled' || order.status === 'pending_payment' ? { status: 'paid' as const } : {}),
      })
      .eq('id', order.id)
      .eq('status', order.status)
      .is('stripe_payment_intent_id', null)
      .select('id');
    if (error || !linked.length) return { status: 'error', message: '주문에 연결하지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주십시오.' };
    revalidatePath(`/admin/orders/${order.id}`);
    // 고객은 아직 인보이스를 받지 못했다. 실패해도 연결은 그대로다
    await sendInvoice(admin, order.id, order.paid_at ?? paidAt);
  }

  try {
    await recordSettlementFromIntent(admin, order, issue.stripe_ref, issue.livemode);
  } catch {
    // 기록을 닫지 않는다 — 다시 누르면 정산만 다시 적는다
    return { status: 'error', message: `${order.order_no}에 연결했지만 정산 금액을 적지 못했습니다. 잠시 후 한 번 더 눌러 주십시오.` };
  }
  const { error: closeError } = await admin.from('payment_issues').update({ resolved_at: new Date().toISOString() }).eq('id', issue.id);
  revalidatePath('/admin');
  return closeError ? { status: 'error', message: '연결했습니다. 기록은 「처리함」으로 닫아 주십시오.' } : { status: 'idle' };
}
