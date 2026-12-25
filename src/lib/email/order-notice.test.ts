import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { createAdminClient } from '@/lib/supabase/admin';

/** 고객에게 나간 메일은 되돌릴 수 없다. **언제 나가고, 두 번 나가지 않는가**만 본다 */
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('./send', () => ({ sendEmail: h.send }));
vi.mock('@/lib/env', () => ({ publicEnv: () => ({ NEXT_PUBLIC_SITE_URL: 'https://rickyca.com' }) }));

import { sendShippingNotice } from './order-notice';

let order: Row;
let shipment: Row | null;
let updateFails: boolean;
let beforeClaim: null | (() => void);

function table(name: string) {
  const tests: ((r: Row) => boolean)[] = [];
  let patch: Row | null = null;
  const q = {
    select: () => q,
    order: () => q,
    limit: () => q,
    update: (p: Row) => ((patch = p), q),
    eq: (k: string, v: unknown) => (name === 'orders' && tests.push((r) => r[k] === v), q),
    is: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
    maybeSingle: async () => ({ data: { ...order }, error: null }),
    then: (done: (r: unknown) => void) => {
      if (name === 'shipments') return done({ data: shipment ? [{ ...shipment }] : [], error: null });
      if (name === 'order_items') return done({ data: [{ product_name_snapshot: '아톰 후디', option_snapshot: '블랙 · M', qty: 1 }], error: null });
      if (updateFails) return done({ data: null, error: { message: 'column does not exist' } });
      beforeClaim?.();
      if (!tests.every((t) => t(order))) return done({ data: [], error: null });
      Object.assign(order, patch);
      done({ data: [{ id: order.id }], error: null });
    },
  };
  return q;
}
const admin = { from: table } as unknown as ReturnType<typeof createAdminClient>;
const run = () => sendShippingNotice(admin, 'o1');
const sentKinds = () => h.send.mock.calls.map((c) => c[2]);

beforeEach(() => {
  h.send.mockReset().mockResolvedValue(true);
  updateFails = false;
  beforeClaim = null;
  order = {
    id: 'o1', order_no: 'R1', status: 'shipped', contact_email: 'a@example.com', total_krw: 100, refunded_krw: 0,
    cancel_requested_at: null, cancel_declined_at: null, shipped_email_sent_at: null, delivered_email_sent_at: null,
  };
  shipment = { carrier: 'LTC', tracking_no: '123', shipped_at: '2026-12-24T12:00:00.000Z', delivered_at: null };
});

describe('배송 메일', () => {
  it('출고일만 있으면 기다렸다가 송장번호가 들어오면 보내고, 다시 저장해도 한 통이다', async () => {
    shipment!.tracking_no = null;
    expect(await run()).toBe('needs_tracking');
    shipment!.tracking_no = '123';
    expect(await run()).toBe('shipped');
    shipment!.shipped_at = '2026-12-23T12:00:00.000Z';
    expect(await run()).toBe('none');
    order.status = 'in_customs';
    expect(await run()).toBe('none');
    expect(sentKinds()).toEqual(['shipped']);
  });

  it('송장번호가 먼저면 출고 상태가 될 때까지 보내지 않는다', async () => {
    order.status = 'at_forwarder';
    shipment!.shipped_at = null;
    expect(await run()).toBe('none');
    expect(h.send).not.toHaveBeenCalled();
  });

  it('출고와 도착을 한 번에 적으면 완료 메일만 가고, 상태를 되돌려도 시작 메일은 안 간다', async () => {
    order.status = 'delivered';
    shipment!.delivered_at = '2027-01-08T12:00:00.000Z';
    expect(await run()).toBe('delivered');
    order.status = 'shipped';
    expect(await run()).toBe('none');
    expect(sentKinds()).toEqual(['delivered']);
  });

  it('상태만 배송 완료로 바꾸면 도착일을 기다린다', async () => {
    order.status = 'delivered';
    expect(await run()).toBe('needs_delivered_on');
    expect(h.send).not.toHaveBeenCalled();
  });

  it('취소·환불 주문에는 보내지 않는다. 읽은 뒤에 환불돼도 같다', async () => {
    for (const status of ['cancelled', 'refunded']) {
      order.status = status;
      expect(await run()).toBe('none');
    }
    order.status = 'shipped';
    order.refunded_krw = 100;
    expect(await run()).toBe('none');
    order.refunded_krw = 0;
    beforeClaim = () => (order.status = 'refunded');
    expect(await run()).toBe('none');
    expect(h.send).not.toHaveBeenCalled();
  });

  it('동시에 두 번 저장해도 한 통이다', async () => {
    expect((await Promise.all([run(), run()])).sort()).toEqual(['none', 'shipped']);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it('발송이 실패하면 다음 저장 때 같은 키로 다시 보낸다', async () => {
    h.send.mockResolvedValueOnce(false);
    expect(await run()).toBe('failed');
    expect(order.shipped_email_sent_at).toBeNull();
    expect(await run()).toBe('shipped');
    expect(h.send.mock.calls[0][3]).toBe(h.send.mock.calls[1][3]);
  });

  it('마이그레이션 전이면 보내지 않고 던지지도 않는다', async () => {
    updateFails = true;
    expect(await run()).toBe('failed');
    expect(h.send).not.toHaveBeenCalled();
  });
});
