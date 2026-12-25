import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 고객 취소는 실제로 돈이 나가는 경로다. DB 와 Stripe 를 가짜로 두고
 * **누구의 어떤 주문이 환불되는가**와 **두 번 환불되지 않는가**만 본다.
 */
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  user: { id: 'me' } as { id: string } | null,
  order: {} as Row,
  purchases: 0,
  /** 읽은 뒤 잡기 전에 끼어드는 일 */
  beforeClaim: null as null | (() => void),
  refund: vi.fn(),
  alert: vi.fn(),
  state: vi.fn(),
}));

/** 주문 한 줄짜리 테이블. 이 액션이 쓰는 만큼만 흉내 낸다 */
function table(name: string) {
  const eqs: [string, unknown][] = [];
  let patch: Row | null = null;
  const hit = () => eqs.every(([k, v]) => h.order[k] === v);
  const q = {
    select: () => q,
    update: (p: Row) => ((patch = p), q),
    eq: (k: string, v: unknown) => (eqs.push([k, v]), q),
    is: (k: string, v: unknown) => (eqs.push([k, v]), q),
    maybeSingle: async () => ({ data: hit() ? { ...h.order } : null, error: null }),
    then: (done: (r: unknown) => void) => {
      if (name === 'purchases') return done({ count: h.purchases, error: null });
      h.beforeClaim?.();
      if (!hit()) return done({ data: [], error: null });
      Object.assign(h.order, patch);
      done({ data: [{ ...h.order }], error: null });
    },
  };
  return q;
}

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/auth', () => ({ getSessionUser: async () => h.user }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: table }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: table }) }));
vi.mock('@/lib/env', () => ({ hasStripeEnv: () => true }));
vi.mock('@/lib/email/ops-alert', () => ({ sendOpsAlert: h.alert }));
vi.mock('@/lib/stripe', () => ({ getStripe: () => ({ refunds: { create: h.refund } }) }));
vi.mock('@/lib/stripe-refund.server', () => ({ loadRefundState: h.state }));

import { cancelOrder } from './actions';

const press = (over: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ orderNo: 'R1', reason: 'changed_mind', view: 'instant', ...over })) f.set(k, v);
  return cancelOrder({ status: 'idle' }, f);
};

beforeEach(() => {
  vi.clearAllMocks();
  h.user = { id: 'me' };
  h.purchases = 0;
  h.beforeClaim = null;
  h.order = {
    id: 'o1', order_no: 'R1', customer_id: 'me', status: 'paid', cancel_requested_at: null, cancel_declined_at: null,
    stripe_payment_intent_id: 'pi_1', stripe_livemode: true, total_krw: 449_500,
  };
  h.state.mockResolvedValue({ remainingKrw: 449_500, disputed: false, refunds: [] });
  h.refund.mockResolvedValue({ status: 'succeeded' });
});

describe('고객 주문 취소', () => {
  it('매입 전이면 결제 금액 전부를 원 단위 그대로 환불한다', async () => {
    expect(await press()).toEqual({ status: 'idle' });
    expect(h.refund).toHaveBeenCalledTimes(1);
    expect(h.refund.mock.calls[0]).toEqual([
      expect.objectContaining({ payment_intent: 'pi_1', amount: 449_500 }),
      { idempotencyKey: 'cancel-o1' },
    ]);
    expect(h.order).toMatchObject({ cancel_requested_at: expect.any(String), cancel_reason: 'changed_mind', status: 'paid' });
    expect(h.alert.mock.calls[0][0].title).toBe('고객이 주문을 취소했습니다');
  });

  it('두 번 눌러도 환불은 한 번이다', async () => {
    await press();
    expect((await press()).status).toBe('error');
    expect(h.refund).toHaveBeenCalledTimes(1);
  });

  it('남의 주문과 로그아웃 상태는 막는다 — 관리자라도 같다', async () => {
    h.order.customer_id = 'other';
    expect((await press()).status).toBe('error');
    h.user = null;
    expect((await press()).status).toBe('error');
    expect(h.order.cancel_requested_at).toBeNull();
    expect(h.refund).not.toHaveBeenCalled();
  });

  it('매입한 뒤에는 요청만 남기고 환불하지 않는다', async () => {
    h.order.status = 'sourcing';
    expect((await press({ view: 'request' })).status).toBe('idle');
    expect(h.order.cancel_requested_at).not.toBeNull();
    expect(h.refund).not.toHaveBeenCalled();
    expect(h.alert.mock.calls[0][0].title).toBe('취소 요청을 확인해 주십시오');
  });

  it('누르는 사이 매입이 시작되면 환불하지 않는다', async () => {
    h.beforeClaim = () => void (h.order.status = 'sourcing');
    expect((await press()).status).toBe('error');
    expect(h.order.cancel_requested_at).toBeNull();
    expect(h.refund).not.toHaveBeenCalled();
  });

  it('화면이 말한 것과 지금 상태가 다르면 다시 보게 한다', async () => {
    h.order.status = 'sourcing';
    expect((await press({ view: 'instant' })).status).toBe('error');
    expect(h.order.cancel_requested_at).toBeNull();
  });

  it('출고했거나 끝난 주문은 받지 않는다', async () => {
    for (const status of ['shipped', 'in_customs', 'delivered', 'cancelled', 'refunded', 'pending_payment']) {
      h.order.status = status;
      for (const view of ['instant', 'request', 'too_late', 'none']) expect((await press({ view })).status).toBe('error');
    }
    expect(h.refund).not.toHaveBeenCalled();
  });

  it('자동 환불이 안 되면 요청으로 남아 사람이 처리한다', async () => {
    const cases: (() => void)[] = [
      () => (h.purchases = 1),
      () => h.state.mockResolvedValue({ remainingKrw: 449_500, disputed: true, refunds: [] }),
      () => h.state.mockRejectedValue(new Error('down')),
      () => h.refund.mockRejectedValue(new Error('timeout')),
      () => h.refund.mockResolvedValue({ status: 'failed' }),
      () => (h.order.stripe_payment_intent_id = null),
    ];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const arrange of cases) {
      h.order.cancel_requested_at = null;
      h.purchases = 0;
      arrange();
      expect((await press()).status).toBe('idle');
      expect(h.order.cancel_requested_at).not.toBeNull();
      expect(h.alert.mock.lastCall![0].lines.join()).toContain('자동으로 환불하지 못했습니다');
    }
  });
});
