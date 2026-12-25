'use server';

import Stripe from 'stripe';
import { revalidatePath } from 'next/cache';
import { sendOpsAlert } from '@/lib/email/ops-alert';
import { hasStripeEnv } from '@/lib/env';
import { formatKrw } from '@/lib/money';
import { CANCEL_REASONS, cancelView, isCancelReason } from '@/lib/order-cancel';
import { getStripe } from '@/lib/stripe';
import { loadRefundState } from '@/lib/stripe-refund.server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSessionUser } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import type { CancelState } from './state';

const fail = (message: string): CancelState => ({ status: 'error', message });
const CHANGED = '주문 상태가 방금 바뀌었습니다. 화면을 새로 고친 뒤 다시 확인해 주십시오.';

/**
 * 고객이 누르는 주문 취소. **매입 전이면 실제로 돈이 나간다.**
 *
 * - 화면이 버튼을 감춘 것은 보안이 아니다. 로그인·소유자·상태를 여기서 다시 본다.
 *   관리자는 RLS 로 모든 주문을 읽으므로 소유자를 직접 비교한다.
 * - 먼저 `cancel_requested_at` 을 **읽은 상태일 때만** 적어 주문을 잡는다. 관리자의 매입 시작·출고도
 *   취소 요청이 없을 때만 되므로, 동시에 눌러도 둘 중 하나만 이긴다. 두 번 눌러도 환불은 한 번이다.
 * - 환불이 안 되거나 결과를 모르면 잡아 둔 채로 둔다. 관리자 화면에 취소 요청으로 남고 알림이 간다 —
 *   풀어 주면 이미 환불된 주문을 매입할 수 있다.
 * - 환불액과 `refunded` 는 `charge.refunded` 웹훅만 적는다.
 */
export async function cancelOrder(_prev: CancelState, formData: FormData): Promise<CancelState> {
  const user = await getSessionUser();
  if (!user) return fail('로그인 세션이 만료되었습니다. 다시 로그인하신 뒤 시도해 주시기 바랍니다.');

  const orderNo = String(formData.get('orderNo') ?? '');
  const reason = String(formData.get('reason') ?? '');
  if (!isCancelReason(reason)) return fail('취소 사유를 선택해 주시기 바랍니다.');

  const supabase = await createClient();
  const { data: order, error } = await supabase
    .from('orders')
    .select('id, order_no, status, cancel_requested_at, cancel_declined_at')
    .eq('order_no', orderNo)
    .eq('customer_id', user.id)
    .maybeSingle();
  if (error || !order) return fail('주문을 불러오지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.');

  const view = cancelView(order);
  // 화면이 "바로 환불"이라고 했는지 "요청"이라고 했는지와 지금 상태가 다르면 다시 읽게 한다
  if ((view !== 'instant' && view !== 'request') || view !== formData.get('view')) {
    revalidatePath(`/orders/${order.order_no}`);
    return fail(CHANGED);
  }

  const admin = createAdminClient();
  const { data: claimed, error: claimError } = await admin
    .from('orders')
    .update({ cancel_requested_at: new Date().toISOString(), cancel_reason: reason })
    .eq('id', order.id)
    .eq('status', order.status)
    .is('cancel_requested_at', null)
    .select('stripe_payment_intent_id, stripe_livemode, total_krw');
  if (claimError) return fail('취소를 접수하지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.');
  revalidatePath(`/orders/${order.order_no}`);
  if (!claimed.length) return fail(CHANGED);
  const row = claimed[0];

  const refunded = view === 'instant' && (await refundInFull(admin, order, row.stripe_payment_intent_id, CANCEL_REASONS[reason]));
  await sendOpsAlert({
    title: refunded ? '고객이 주문을 취소했습니다' : '취소 요청을 확인해 주십시오',
    lines: [
      `${order.order_no} · ${formatKrw(row.total_krw)}`,
      `사유: ${CANCEL_REASONS[reason]}`,
      refunded
        ? '상품을 구매하기 전이라 전액 환불을 요청했습니다. 구매하지 마십시오.'
        : view === 'instant'
          ? '자동으로 환불하지 못했습니다. 구매하지 말고 관리자 화면에서 환불해 주십시오.'
          : '상품을 구매한 뒤의 취소 요청입니다. 환불할지 배송을 계속할지 골라 주십시오.',
    ],
    path: `/admin/orders/${order.id}`,
    test: row.stripe_livemode === false,
  });

  return { status: 'idle' };
}

/** 남은 결제 금액 전부를 환불한다. 확실히 접수됐을 때만 true */
async function refundInFull(
  admin: ReturnType<typeof createAdminClient>,
  order: { id: string; order_no: string },
  intent: string | null,
  reasonKo: string,
): Promise<boolean> {
  if (!intent || !hasStripeEnv()) return false;
  try {
    // 매입 기록이 있으면 상태를 옮기는 것을 잊은 주문이다. 이미 산 물건이니 사람이 정한다
    const { count, error } = await admin.from('purchases').select('id', { count: 'exact', head: true }).eq('order_id', order.id);
    if (error || count !== 0) return false;

    const state = await loadRefundState(intent);
    if (!state || state.disputed || state.remainingKrw <= 0) return false;
    const refund = await getStripe().refunds.create(
      {
        payment_intent: intent,
        amount: state.remainingKrw, // KRW 는 원 단위 정수 그대로 (규칙 2)
        reason: 'requested_by_customer',
        metadata: { order_id: order.id, order_no: order.order_no, note: `고객 취소 · ${reasonKo}`, source: 'ricky_customer' },
      },
      { idempotencyKey: `cancel-${order.id}` },
    );
    return refund.status !== 'failed' && refund.status !== 'canceled';
  } catch (e) {
    console.error('[cancel] 자동 환불 실패', order.order_no, e instanceof Stripe.errors.StripeError ? e.type : 'unknown');
    return false;
  }
}
