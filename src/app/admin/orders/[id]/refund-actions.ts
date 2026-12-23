'use server';

import Stripe from 'stripe';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/guard';
import { hasStripeEnv } from '@/lib/env';
import { formatKrw } from '@/lib/money';
import { getStripe } from '@/lib/stripe';
import { loadRefundState } from '@/lib/stripe-refund.server';
import { parseKrw } from '@/lib/stripe-settlement';
import { createAdminClient } from '@/lib/supabase/admin';
import type { OrderActionState } from './state';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Stripe 환불 실행 (2026-12-23 사장님 결정). **실제로 돈이 나간다.**
 *
 * - 관리자 여부를 여기서 다시 본다. 레이아웃 가드는 액션 호출을 막지 않는다.
 * - 결제 id 는 폼이 아니라 주문에서 읽는다. 한도와 분쟁 여부는 Stripe 의 지금 값으로 본다.
 * - `request_id` 는 확인 단계를 열 때마다 새로 만든다. 같은 확인 화면에서 여러 번 눌러도 환불은 한 번이고,
 *   확인을 다시 열면 같은 금액이라도 새 환불이다.
 * - DB 는 바꾸지 않는다. 환불액과 상태는 `charge.refunded` 웹훅만 적는다.
 * - 사유와 시각은 Stripe 환불에 남는다(metadata.note · created). 고객 정보를 적지 않게 안내한다.
 */
export async function requestRefund(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  if (!(await requireAdmin())) return { status: 'error', message: '권한이 없습니다.' };
  if (!hasStripeEnv()) return { status: 'error', message: 'Stripe 키가 설정되지 않았습니다.' };

  const id = String(formData.get('id') ?? '');
  const requestId = String(formData.get('request_id') ?? '');
  const amount = parseKrw(String(formData.get('amount') ?? ''));
  const note = String(formData.get('note') ?? '').trim().slice(0, 200);
  if (!UUID.test(id) || !UUID.test(requestId)) return { status: 'error', message: '화면을 새로 고친 뒤 다시 시도해 주십시오.' };
  if (amount === null) return { status: 'error', message: '환불 금액을 원 단위 숫자로 적어 주십시오.' };
  if (!note) return { status: 'error', message: '환불 사유를 적어 주십시오.' };

  const { data: order, error } = await createAdminClient().from('orders').select('order_no, stripe_payment_intent_id').eq('id', id).maybeSingle();
  if (error) return { status: 'error', message: '주문을 불러오지 못했습니다. 환불하지 않았습니다.' };
  if (!order?.stripe_payment_intent_id) return { status: 'error', message: '카드로 결제한 주문이 아닙니다.' };

  let state;
  try {
    state = await loadRefundState(order.stripe_payment_intent_id);
  } catch {
    return { status: 'error', message: 'Stripe 에서 결제를 확인하지 못했습니다. 환불하지 않았습니다.' };
  }
  if (!state) return { status: 'error', message: '환불할 수 있는 원화 결제가 아닙니다. Stripe 에서 확인해 주십시오.' };
  if (state.disputed) return { status: 'error', message: '분쟁이 있는 결제라 환불하지 않았습니다. 분쟁과 환불로 돈이 두 번 나갈 수 있습니다.' };
  if (amount > state.remainingKrw) {
    return { status: 'error', message: `환불할 수 있는 금액은 ${formatKrw(state.remainingKrw)}입니다. 환불하지 않았습니다.` };
  }

  try {
    const refund = await getStripe().refunds.create(
      {
        payment_intent: order.stripe_payment_intent_id,
        amount, // KRW 는 원 단위 정수 그대로 (규칙 2)
        reason: 'requested_by_customer',
        metadata: { order_id: id, order_no: order.order_no, note, source: 'ricky_admin' },
      },
      { idempotencyKey: `refund-${id}-${requestId}` },
    );
    if (refund.status === 'failed' || refund.status === 'canceled') {
      return { status: 'error', message: 'Stripe 가 환불을 처리하지 못했습니다. Stripe 에서 확인해 주십시오.' };
    }
  } catch (e) {
    console.error('[refund] 환불 요청 실패', order.order_no, e instanceof Stripe.errors.StripeError ? e.type : 'unknown');
    // 요청이 거절된 것과 결과를 모르는 것을 구분한다 — 모르는데 다시 누르면 두 번 나갈 수 있다
    return e instanceof Stripe.errors.StripeInvalidRequestError
      ? { status: 'error', message: 'Stripe 가 환불을 거절했습니다. 환불되지 않았습니다. Stripe 에서 결제 상태를 확인해 주십시오.' }
      : { status: 'error', message: '환불 결과를 확인하지 못했습니다. 다시 요청하기 전에 Stripe 에서 환불됐는지 먼저 확인해 주십시오.' };
  }

  revalidatePath(`/admin/orders/${id}`);
  return { status: 'ok', message: `${formatKrw(amount)} 환불을 요청했습니다. Stripe 가 처리하면 주문에 반영됩니다.` };
}
