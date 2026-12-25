import 'server-only';

import { publicEnv } from '@/lib/env';
import type { createAdminClient } from '@/lib/supabase/admin';
import { sendEmail } from './send';
import { IN_TRANSIT, shippingNoticeFor, type ShippingNoticeResult } from './shipping-notice';
import { cancelDeclinedEmail, deliveredEmail, refundEmail, shippedEmail } from './templates';

type Admin = ReturnType<typeof createAdminClient>;

/**
 * 환불 · 취소 요청 결과 · 배송 시작 · 배송 완료를 고객에게 알린다 (2026-12-24). 받는 곳은 주문서에서 받은 `contact_email` 이다.
 * 실패해도 환불 반영이나 배송 기록을 되돌리지 않는다 — 로그만 남긴다. 주소는 로그에 적지 않는다.
 */
async function load(admin: Admin, orderId: string) {
  const [{ data: order, error }, { data: items }] = await Promise.all([
    admin.from('orders').select('order_no, contact_email, total_krw, cancel_requested_at, cancel_declined_at').eq('id', orderId).maybeSingle(),
    admin.from('order_items').select('product_name_snapshot, option_snapshot, qty').eq('order_id', orderId),
  ]);
  if (error || !order) throw new Error('order lookup');
  return {
    order,
    items: (items ?? []).map((it) => ({ name: it.product_name_snapshot, option: it.option_snapshot, qty: it.qty })),
    site: publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, ''),
  };
}

/** `beforeKrw` · `afterKrw` 는 누적 환불액이다. 같은 환불 이벤트가 다시 와도 한 통만 간다 */
export async function sendRefundNotice(admin: Admin, orderId: string, beforeKrw: number, afterKrw: number): Promise<void> {
  if (afterKrw <= beforeKrw) return;
  try {
    const { order, items, site } = await load(admin, orderId);
    if (!order.contact_email) return;
    const mail = refundEmail({
      site,
      orderNo: order.order_no,
      items,
      refundKrw: afterKrw - beforeKrw,
      full: beforeKrw === 0 && afterKrw >= order.total_krw,
      cancelled: order.cancel_requested_at !== null && order.cancel_declined_at === null,
    });
    await sendEmail(order.contact_email, mail, 'refund', `refund-${orderId}-${afterKrw}`);
  } catch (e) {
    console.error('[email] 환불 안내 실패', e instanceof Error ? e.name : 'unknown');
  }
}

export async function sendCancelDeclined(admin: Admin, orderId: string): Promise<void> {
  try {
    const { order, items, site } = await load(admin, orderId);
    if (!order.contact_email) return;
    await sendEmail(order.contact_email, cancelDeclinedEmail({ site, orderNo: order.order_no, items }), 'cancel_declined', `cancel-declined-${orderId}`);
  } catch (e) {
    console.error('[email] 취소 결과 안내 실패', e instanceof Error ? e.name : 'unknown');
  }
}

/**
 * 배송 기록이나 상태를 저장한 뒤 부른다. 보낼 때가 됐으면 한 통 보내고, 아니면 왜 안 보냈는지 돌려준다.
 *
 * 보내기 전에 `*_email_sent_at` 을 먼저 채운다. 동시에 두 번 저장해도 칸을 채운 쪽만 보낸다.
 * 발송이 실패하면 다시 비운다 — 다음 저장 때 다시 보낸다. 같은 키로 부르므로 실제로는 나갔던 메일이 겹치지 않는다.
 */
export async function sendShippingNotice(admin: Admin, orderId: string): Promise<ShippingNoticeResult> {
  try {
    const [{ data: o, error }, { data: ships, error: shipError }] = await Promise.all([
      admin
        .from('orders')
        .select('status, contact_email, total_krw, refunded_krw, shipped_email_sent_at, delivered_email_sent_at')
        .eq('id', orderId)
        .maybeSingle(),
      admin.from('shipments').select('carrier, tracking_no, shipped_at, delivered_at').eq('order_id', orderId).order('created_at', { ascending: false }).limit(1),
    ]);
    if (error || shipError || !o) throw new Error('order lookup');
    if (!o.contact_email) return 'none';

    const s = ships[0] ?? { carrier: null, tracking_no: null, shipped_at: null, delivered_at: null };
    const kind = shippingNoticeFor({ ...o, ...s });
    if (kind !== 'shipped' && kind !== 'delivered') return kind;

    const { order, items, site } = await load(admin, orderId);
    const base = { site, orderNo: order.order_no, items };
    const mail =
      kind === 'delivered'
        ? deliveredEmail({ ...base, deliveredAt: s.delivered_at! })
        : shippedEmail({ ...base, shippedAt: s.shipped_at!, carrier: s.carrier, trackingNo: s.tracking_no! });

    const column = kind === 'delivered' ? 'delivered_email_sent_at' : 'shipped_email_sent_at';
    const mark = (at: string | null) => admin.from('orders').update(kind === 'delivered' ? { delivered_email_sent_at: at } : { shipped_email_sent_at: at }).eq('id', orderId);
    // 읽은 뒤 취소·환불됐으면 상태가 달라 칸을 채우지 못한다
    const { data: claimed, error: claimError } = await mark(new Date().toISOString())
      .is(column, null)
      .in('status', kind === 'delivered' ? ['delivered'] : [...IN_TRANSIT])
      .select('id');
    if (claimError) throw new Error('claim');
    if (!claimed.length) return 'none';

    if (await sendEmail(o.contact_email, mail, kind, `${kind}-${orderId}`)) return kind;
    await mark(null);
    return 'failed';
  } catch (e) {
    console.error('[email] 배송 안내 실패', e instanceof Error ? e.name : 'unknown');
    return 'failed';
  }
}
