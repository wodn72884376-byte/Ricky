import { describe, expect, it } from 'vitest';
import { CANCEL_OPEN_STATUSES, FORWARD_STATUSES, cancelView, isCancelOpen, isCancelReason } from '@/lib/order-cancel';
import { ORDER_STATUS_KO } from '@/lib/orders';
import type { OrderStatus } from '@/lib/supabase/types';

const T = '2026-12-24T00:00:00Z';
const o = (status: OrderStatus, requested: string | null = null, declined: string | null = null) => ({
  status, cancel_requested_at: requested, cancel_declined_at: declined,
});
const ALL = Object.keys(ORDER_STATUS_KO) as OrderStatus[];

describe('주문 취소 규칙', () => {
  it('상태마다 고객이 할 수 있는 일이 정해져 있다', () => {
    expect(Object.fromEntries(ALL.map((s) => [s, cancelView(o(s))]))).toEqual({
      pending_payment: 'none',
      paid: 'instant',
      sourcing: 'request',
      at_forwarder: 'request',
      shipped: 'too_late',
      in_customs: 'too_late',
      delivered: 'too_late',
      cancelled: 'none',
      refunded: 'none',
    });
  });

  it('한 번 누르면 다시 누를 수 없다', () => {
    for (const s of CANCEL_OPEN_STATUSES) expect(cancelView(o(s, T))).toBe('open');
  });

  it('거절한 요청은 열려 있지 않고, 다시 받지도 않는다', () => {
    for (const s of CANCEL_OPEN_STATUSES) {
      expect(isCancelOpen(o(s, T, T))).toBe(false);
      expect(cancelView(o(s, T, T))).toBe('declined');
    }
  });

  it('환불이 끝났거나 출고된 주문의 요청은 처리할 일이 아니다', () => {
    for (const s of ALL.filter((x) => !CANCEL_OPEN_STATUSES.includes(x))) expect(isCancelOpen(o(s, T))).toBe(false);
    expect(cancelView(o('shipped', T, T))).toBe('too_late');
    expect(cancelView(o('refunded', T))).toBe('none');
  });

  it('취소·환불·결제 완료로는 요청이 있어도 옮길 수 있다', () => {
    for (const s of ['cancelled', 'refunded', 'paid', 'pending_payment'] as const) expect(FORWARD_STATUSES).not.toContain(s);
  });

  it('정해 둔 사유만 받는다', () => {
    expect(isCancelReason('wrong_info')).toBe(true);
    for (const bad of ['', '홍길동 010', 'toString', '__proto__']) expect(isCancelReason(bad)).toBe(false);
  });
});
