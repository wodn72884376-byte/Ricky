'use server';

import { revalidatePath } from 'next/cache';
import { getSessionUser } from '@/lib/supabase/auth';
import { parseCadToCents } from '@/lib/admin/ops';
import { orderStatusFor, parseShippingProgress } from '@/lib/admin/shipping-progress';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { sendCancelDeclined, sendShippingNotice } from '@/lib/email/order-notice';
import { SHIPPING_NOTICE_KO } from '@/lib/email/shipping-notice';
import { loadRefundState } from '@/lib/stripe-refund.server';
import { CANCEL_OPEN_STATUSES, FORWARD_STATUSES, NO_OPEN_CANCEL } from '@/lib/order-cancel';
import { ORDER_STATUS_KO } from '@/lib/orders';
import type { OrderStatus } from '@/lib/supabase/types';
import type { OrderActionState } from './state';

/**
 * 주문 상태 전이와 송장 입력.
 *
 * **관리자 여부를 액션 안에서 다시 본다.** 레이아웃 가드는 화면 렌더를 막을 뿐
 * 서버 액션 호출을 막지 않는다. RLS `orders_admin_all` 이 최종 방어선이지만,
 * 그건 정책이고 이건 라우트다.
 */
async function isAdmin() {
  return (await getSessionUser())?.isAdmin === true;
}

/** 저장이 끝난 뒤에만 부른다. 메일이 실패해도 저장 결과는 그대로다 */
const mailNote = async (orderId: string) => SHIPPING_NOTICE_KO[await sendShippingNotice(createAdminClient(), orderId)];

const STATUSES = Object.keys(ORDER_STATUS_KO) as OrderStatus[];
const CANCEL_FIRST = '고객의 취소 요청이 있습니다. 화면을 새로 고쳐 취소 요청부터 처리해 주십시오.';

export async function setOrderStatus(
  _prev: OrderActionState,
  formData: FormData,
): Promise<OrderActionState> {
  if (!(await isAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const id = String(formData.get('id') ?? '');
  const next = String(formData.get('status') ?? '') as OrderStatus;
  if (!id || !STATUSES.includes(next)) return { status: 'error', message: '알 수 없는 상태입니다.' };

  const supabase = await createClient();

  if (next === 'refunded') {
    // 결제 id 는 고객 롤이 읽지 못하는 컬럼일 수 있어 service_role 로 확인한다
    const { data, error } = await createAdminClient().from('orders').select('status, stripe_payment_intent_id').eq('id', id).maybeSingle();
    if (error || !data) return { status: 'error', message: '주문을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
    if (data.stripe_payment_intent_id && data.status !== 'refunded') {
      return { status: 'error', message: '카드 주문은 카드 결제 칸에서 환불해 주십시오. 전액 환불하면 상태가 자동으로 바뀝니다.' };
    }
  }

  /*
    `paid_at` 은 처음 `paid` 로 갈 때만 찍는다. 상태를 되돌렸다가 다시 올릴 때 덮어쓰면
    결제 시각이 실제와 달라진다 — 정산의 기준 시각이라 흔들리면 안 된다.
  */
  const patch: { status: OrderStatus; paid_at?: string } = { status: next };
  if (next === 'paid') {
    const { data } = await supabase.from('orders').select('paid_at').eq('id', id).maybeSingle();
    if (!data?.paid_at) patch.paid_at = new Date().toISOString();
  }

  // 고객이 방금 취소했을 수 있다. 조건을 갱신문에 넣어야 동시에 눌러도 하나만 된다
  let update = supabase.from('orders').update(patch).eq('id', id);
  if (FORWARD_STATUSES.includes(next)) update = update.or(NO_OPEN_CANCEL);
  const { data: moved, error } = await update.select('id');
  if (error) return { status: 'error', message: '상태를 바꾸지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  if (!moved.length) return { status: 'error', message: CANCEL_FIRST };

  revalidatePath(`/admin/orders/${id}`);
  revalidatePath('/admin/orders');
  revalidatePath('/admin');
  return {
    status: 'ok',
    message:
      next === 'refunded'
        ? '환불 완료로 바꿨습니다. 상태만 바뀌었으니 고객에게 돈을 따로 돌려주십시오.'
        : `${ORDER_STATUS_KO[next]}(으)로 바꿨습니다.${await mailNote(id)}`,
  };
}

/**
 * 송장 입력.
 *
 * 배송 행이 없으면 만들고, 있으면 고친다 — 운영자는 "이 주문의 송장"을 다루지
 * "몇 번째 배송 행"을 다루지 않는다.
 *
 * 실제 운임은 `saveFreight` 가 따로 적는다 — 그 컬럼은 `authenticated` 가 읽지 못한다(20260830000011).
 */
export async function saveTracking(
  _prev: OrderActionState,
  formData: FormData,
): Promise<OrderActionState> {
  if (!(await isAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const id = String(formData.get('id') ?? '');
  const carrier = String(formData.get('carrier') ?? '').trim();
  const trackingNo = String(formData.get('trackingNo') ?? '').trim();
  if (!id) return { status: 'error', message: '주문을 찾을 수 없습니다.' };
  if (!carrier && !trackingNo) return { status: 'error', message: '배송사나 송장번호를 적어 주십시오.' };

  const supabase = await createClient();

  const { data: existing, error: findError } = await supabase
    .from('shipments')
    .select('id')
    .eq('order_id', id)
    .order('created_at', { ascending: false })
    .limit(1);
  // 못 읽었는데 없다고 보고 새로 만들면 배송 행이 둘이 된다
  if (findError) return { status: 'error', message: '배송 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  const row = { carrier: carrier || null, tracking_no: trackingNo || null };
  const { error } = existing?.[0]
    ? await supabase.from('shipments').update(row).eq('id', existing[0].id)
    : await supabase.from('shipments').insert({ order_id: id, ...row });

  if (error) return { status: 'error', message: '송장을 저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  revalidatePath(`/admin/orders/${id}`);
  return { status: 'ok', message: `송장을 저장했습니다.${await mailNote(id)}` };
}

/**
 * 출고일 · 통관 상태 · 도착일. 적은 기록이 앞서면 주문 상태도 함께 옮긴다 (`orderStatusFor`).
 * 고객은 주문 상태만 보므로, 둘을 따로 바꾸게 두면 도착한 물건이 고객에게 '출고' 로 남는다.
 */
export async function saveShippingProgress(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  if (!(await isAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const id = String(formData.get('id') ?? '');
  if (!id) return { status: 'error', message: '주문을 찾을 수 없습니다.' };

  const supabase = await createClient();
  const [{ data: order, error: orderError }, { data: existing, error: findError }] = await Promise.all([
    supabase.from('orders').select('status, placed_at').eq('id', id).maybeSingle(),
    supabase.from('shipments').select('id').eq('order_id', id).order('created_at', { ascending: false }).limit(1),
  ]);
  if (orderError || findError || !order) return { status: 'error', message: '배송 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  const parsed = parseShippingProgress(
    {
      shippedOn: String(formData.get('shippedOn') ?? ''),
      customs: String(formData.get('customs') ?? ''),
      deliveredOn: String(formData.get('deliveredOn') ?? ''),
    },
    order.placed_at,
  );
  if (!parsed.ok) return { status: 'error', message: parsed.message };
  if (!existing[0] && !parsed.value.shipped_at) return { status: 'error', message: '출고일을 적어 주십시오.' };

  const { error } = existing[0]
    ? await supabase.from('shipments').update(parsed.value).eq('id', existing[0].id)
    : await supabase.from('shipments').insert({ order_id: id, ...parsed.value });
  if (error) return { status: 'error', message: '배송 기록을 저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  const next = orderStatusFor(order.status, parsed.value);
  let moved = false;
  if (next) {
    // 그 사이 취소·환불된 주문을 덮어쓰지 않도록 읽은 상태일 때만 바꾼다
    const { data } = await supabase.from('orders').update({ status: next }).eq('id', id).eq('status', order.status).or(NO_OPEN_CANCEL).select('id');
    moved = (data ?? []).length === 1;
  }

  revalidatePath(`/admin/orders/${id}`);
  revalidatePath('/admin/orders');
  revalidatePath('/admin/shipments');
  revalidatePath('/admin');
  if (next && !moved) return { status: 'error', message: '배송 기록은 저장했지만 주문 상태를 바꾸지 못했습니다. 화면을 새로 고쳐 취소 요청이 있는지 확인해 주십시오.' };
  const saved = next ? `저장했습니다. 주문 상태도 ${ORDER_STATUS_KO[next]}(으)로 바꿨습니다.` : '저장했습니다.';
  return { status: 'ok', message: saved + (await mailNote(id)) };
}

/**
 * 실제로 낸 국제 운임(CAD). 리포트의 순이익이 이 값을 쓰고, 비어 있으면 브랜드별 추정값을 쓴다.
 *
 * `shipping_cost_cad_cents` 는 관리자도 `authenticated` 롤로는 읽지 못하는 컬럼이라
 * 관리자 확인 뒤 service_role 로 쓴다. 금액은 센트 정수다 (CLAUDE.md 규칙 2).
 */
export async function saveFreight(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  if (!(await isAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const id = String(formData.get('id') ?? '');
  const raw = String(formData.get('freight') ?? '').trim();
  if (!id) return { status: 'error', message: '주문을 찾을 수 없습니다.' };
  const cents = raw === '' ? null : parseCadToCents(raw);
  if (raw !== '' && cents === null) return { status: 'error', message: '운임을 CAD로 적어 주십시오. 예: 18.50' };

  const admin = createAdminClient();
  const { data: existing, error: findError } = await admin
    .from('shipments')
    .select('id')
    .eq('order_id', id)
    .order('created_at', { ascending: false })
    .limit(1);
  if (findError) return { status: 'error', message: '배송 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  if (!existing[0] && cents === null) return { status: 'error', message: '운임을 적어 주십시오.' };

  const { error } = existing[0]
    ? await admin.from('shipments').update({ shipping_cost_cad_cents: cents }).eq('id', existing[0].id)
    : await admin.from('shipments').insert({ order_id: id, shipping_cost_cad_cents: cents });
  if (error) return { status: 'error', message: '운임을 저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  revalidatePath(`/admin/orders/${id}`);
  revalidatePath('/admin/reports');
  return { status: 'ok', message: cents === null ? '운임 기록을 지웠습니다.' : '운임을 저장했습니다.' };
}

/**
 * 「구매하기」를 누르면 결제 완료 주문을 현지 구매로 옮긴다 (2026-12-24).
 * 결제 완료로 두면 사는 도중에 고객이 취소해 바로 환불될 수 있다. 취소 요청이 먼저 들어왔으면 사지 않게 한다.
 */
export async function startSourcing(orderId: string): Promise<OrderActionState> {
  if (!(await isAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('orders')
    .update({ status: 'sourcing' })
    .eq('id', orderId)
    .in('status', ['paid', 'sourcing'])
    .or(NO_OPEN_CANCEL)
    .select('id');
  if (error) return { status: 'error', message: '주문 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  if (!data.length) return { status: 'error', message: '취소 요청이 있거나 구매할 수 없는 상태입니다. 사지 말고 화면을 새로 고쳐 주십시오.' };

  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath('/admin/orders');
  revalidatePath('/admin');
  return { status: 'ok' };
}

/** 취소하지 않고 배송을 계속한다. 이미 환불한 주문이면 받지 않는다 — 돈을 돌려주고 물건도 보내게 된다 */
export async function declineCancel(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  if (!(await isAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const id = String(formData.get('id') ?? '');
  const admin = createAdminClient();
  const { data: order, error } = await admin.from('orders').select('stripe_payment_intent_id').eq('id', id).maybeSingle();
  if (error || !order) return { status: 'error', message: '주문을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  if (order.stripe_payment_intent_id) {
    const refund = await loadRefundState(order.stripe_payment_intent_id).catch(() => null);
    if (!refund) return { status: 'error', message: 'Stripe 에서 환불 여부를 확인하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
    if (refund.remainingKrw <= 0) return { status: 'error', message: '이미 전액 환불한 주문입니다. 상품을 보내지 마십시오.' };
  }

  const { data, error: updateError } = await admin
    .from('orders')
    .update({ cancel_declined_at: new Date().toISOString() })
    .eq('id', id)
    .in('status', CANCEL_OPEN_STATUSES)
    .not('cancel_requested_at', 'is', null)
    .is('cancel_declined_at', null)
    .select('id');
  if (updateError) return { status: 'error', message: '저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  if (!data.length) return { status: 'error', message: '이미 처리한 요청입니다. 화면을 새로 고쳐 주십시오.' };

  revalidatePath(`/admin/orders/${id}`);
  revalidatePath('/admin/orders');
  revalidatePath('/admin');
  await sendCancelDeclined(admin, id);
  return { status: 'ok', message: '배송을 계속하기로 했습니다.' };
}
