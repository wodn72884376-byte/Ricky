import type { OrderStatus } from '@/lib/supabase/types';

/**
 * 배송 메일을 지금 보낼지 정한다 (2026-12-24, 순수 함수).
 *
 * 주문 상태와 배송 기록이 **둘 다** 맞을 때만 보낸다. 상태만 잘못 골라도 고객에게 메일이 가면
 * 되돌릴 수 없고, 송장번호 없이 가면 고객이 조회할 것이 없다.
 */
export type ShippingNoticeInput = {
  status: OrderStatus;
  total_krw: number;
  refunded_krw: number;
  shipped_email_sent_at: string | null;
  delivered_email_sent_at: string | null;
  tracking_no: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
};

export type ShippingNotice = 'shipped' | 'delivered' | 'needs_tracking' | 'needs_shipped_on' | 'needs_delivered_on' | 'none';

export const IN_TRANSIT: readonly OrderStatus[] = ['shipped', 'in_customs'];

export function shippingNoticeFor(o: ShippingNoticeInput): ShippingNotice {
  if (o.refunded_krw > 0 && o.refunded_krw >= o.total_krw) return 'none';
  // 완료 메일이 나갔으면 상태를 되돌려도 시작 메일을 뒤늦게 보내지 않는다
  if (o.delivered_email_sent_at) return 'none';
  // 출고일과 도착일을 한 번에 적으면 여기로 온다 — 완료 메일만 간다
  if (o.status === 'delivered') return o.delivered_at ? 'delivered' : 'needs_delivered_on';
  if (!IN_TRANSIT.includes(o.status) || o.shipped_email_sent_at) return 'none';
  if (!o.shipped_at) return 'needs_shipped_on';
  return o.tracking_no ? 'shipped' : 'needs_tracking';
}

export type ShippingNoticeResult = ShippingNotice | 'failed';

/** 관리자 화면에 붙이는 한 문장. 알릴 것이 없으면 빈 문자열 */
export const SHIPPING_NOTICE_KO: Record<ShippingNoticeResult, string> = {
  shipped: ' 고객에게 배송 시작 메일을 보냈습니다.',
  delivered: ' 고객에게 배송 완료 메일을 보냈습니다.',
  needs_tracking: ' 송장번호를 저장하면 고객에게 배송 시작 메일이 갑니다.',
  needs_shipped_on: ' 출고일을 저장하면 고객에게 배송 시작 메일이 갑니다.',
  needs_delivered_on: ' 도착일을 저장하면 고객에게 배송 완료 메일이 갑니다.',
  none: '',
  failed: ' 고객 메일은 보내지 못했습니다. 다시 저장하면 다시 보냅니다.',
};
