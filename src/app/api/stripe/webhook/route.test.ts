import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 웹훅 배선 테스트. 판정 규칙은 `stripe-settlement.test.ts` 가 본다 — 여기는
 * "돈이 움직였는데 200 을 주고 끝내는 길이 없는가"만 본다. DB 는 메모리 표로 흉내 낸다.
 */
type Row = Record<string, unknown>;
const db: { orders: Row[]; payment_issues: Row[]; fail: Set<string> } = { orders: [], payment_issues: [], fail: new Set() };
const alerts: { title: string }[] = [];
let bt: Row | null = null;
let dispute: Row = {};
let refundStatus = 'succeeded';

/** supabase-js 체인의 최소 흉내: select/update/upsert + eq/is/in/maybeSingle */
function from(table: 'orders' | 'payment_issues') {
  let op: 'select' | 'update' | 'upsert' = 'select';
  let payload: Row = {};
  const preds: ((r: Row) => boolean)[] = [];
  const run = () => {
    if (db.fail.has(`${table}.${op}`)) return { data: null, error: { code: 'X', message: 'down' } };
    const hit = (db[table] ?? []).filter((r) => preds.every((p) => p(r)));
    if (op === 'update') hit.forEach((r) => Object.assign(r, payload));
    if (op === 'upsert') {
      if (db.payment_issues.some((r) => r.kind === payload.kind && r.stripe_ref === payload.stripe_ref)) return { data: [], error: null };
      const row = { id: String(db.payment_issues.length + 1), resolved_at: null, ...payload };
      db.payment_issues.push(row);
      return { data: [row], error: null };
    }
    return { data: hit, error: null };
  };
  const q = {
    select: () => q,
    update: (p: Row) => ((op = 'update'), (payload = p), q),
    upsert: (p: Row) => ((op = 'upsert'), (payload = p), q),
    eq: (k: string, v: unknown) => (preds.push((r) => r[k] === v), q),
    is: (k: string, v: unknown) => (preds.push((r) => (r[k] ?? null) === v), q),
    in: () => q,
    maybeSingle: async () => {
      const r = run();
      return { data: r.data?.[0] ? { ...r.data[0] } : null, error: r.error };
    },
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  };
  return q;
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }));
vi.mock('@/lib/email/send', () => ({ sendEmail: vi.fn(async () => true) }));
vi.mock('@/lib/email/ops-alert', () => ({ alertAmount: () => '', sendOpsAlert: vi.fn(async (a: { title: string }) => void alerts.push(a)) }));
vi.mock('@/lib/env', () => ({ hasStripeEnv: () => true, stripeEnv: () => ({ STRIPE_WEBHOOK_SECRET: 'x' }), publicEnv: () => ({ NEXT_PUBLIC_SITE_URL: 'https://x' }) }));
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({
    webhooks: { constructEvent: (body: string) => JSON.parse(body) },
    paymentIntents: { retrieve: async () => ({ latest_charge: { balance_transaction: bt ? 'txn_1' : null } }) },
    balanceTransactions: {
      retrieve: async () => {
        if (!bt || bt.down) throw new Error('down');
        return bt;
      },
    },
    disputes: { retrieve: async () => dispute },
    charges: { retrieve: async () => ({ amount_refunded: 0 }) },
    refunds: { list: async () => ({ data: [{ status: refundStatus, balance_transaction: { amount: -48479, currency: 'cad' } }] }) },
  }),
}));

const { POST } = await import('./route');

const send = async (type: string, object: Row) => {
  const res = await POST(
    new Request('https://x', { method: 'POST', headers: { 'stripe-signature': 's' }, body: JSON.stringify({ id: 'evt', type, livemode: true, data: { object } }) }),
  );
  return res.status;
};
const paid = (over: Row = {}) =>
  send('checkout.session.completed', { id: 'cs_1', payment_status: 'paid', currency: 'krw', amount_total: 449500, payment_intent: 'pi_1', metadata: { order_id: 'o1', order_no: 'R1' }, ...over });

beforeEach(() => {
  db.orders = [{ id: 'o1', order_no: 'R1', status: 'pending_payment', total_krw: 449500, stripe_checkout_session_id: 'cs_1', stripe_payment_intent_id: null, stripe_balance_txn_id: null }];
  db.payment_issues = [];
  db.fail.clear();
  alerts.length = 0;
  refundStatus = 'succeeded';
  bt = { id: 'txn_1', amount: 48479, fee: 2794, net: 45685, currency: 'cad', exchange_rate: 0.10785 };
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('결제 완료', () => {
  it('확정 · 정산 · 실결제 표시 · 알림 한 번. 재전송은 아무것도 바꾸지 않는다', async () => {
    expect(await paid()).toBe(200);
    expect(db.orders[0]).toMatchObject({ status: 'paid', stripe_payment_intent_id: 'pi_1', settled_net_cad_cents: 45685, stripe_livemode: true });
    expect(await paid()).toBe(200);
    expect(alerts).toHaveLength(1);
    expect(db.payment_issues).toHaveLength(0);
  });

  it('주문을 못 읽거나 못 쓰면 다시 받는다', async () => {
    db.fail.add('orders.select');
    expect(await paid()).toBe(500);
    db.fail.clear();
    db.fail.add('orders.update');
    expect(await paid()).toBe(500);
    db.fail.clear();
    expect(await paid()).toBe(200);
    expect(db.orders[0]!.status).toBe('paid');
  });

  it('정산 조회가 실패하면 결제는 확정하고 다시 받아 정산만 채운다', async () => {
    bt!.down = true;
    expect(await paid()).toBe(500);
    expect(db.orders[0]!.status).toBe('paid');
    delete bt!.down;
    expect(await paid()).toBe(200);
    expect(db.orders[0]!.stripe_fee_cad_cents).toBe(2794);
    expect(alerts).toHaveLength(1);
  });

  it('취소된 주문·없는 주문·다른 금액은 기록하고 한 번만 알린다', async () => {
    db.orders[0]!.status = 'cancelled';
    expect(await paid()).toBe(200);
    expect(await paid()).toBe(200);
    expect(db.payment_issues).toMatchObject([{ kind: 'cancelled_paid', stripe_ref: 'pi_1', order_id: 'o1', amount: 449500 }]);
    expect(alerts).toHaveLength(1);

    await paid({ payment_intent: 'pi_2', metadata: {} });
    await paid({ payment_intent: 'pi_3', amount_total: 1 });
    expect(db.payment_issues.map((i) => i.kind)).toEqual(['cancelled_paid', 'order_missing', 'amount_mismatch']);
  });

  it('기록조차 못 하면 다시 받는다', async () => {
    db.orders[0]!.status = 'cancelled';
    db.fail.add('payment_issues.upsert');
    expect(await paid()).toBe(500);
  });
});

describe('환불 · 분쟁', () => {
  const refund = { id: 'ch_1', payment_intent: 'pi_1', amount: 449500, amount_refunded: 449500, currency: 'krw', metadata: {} };

  it('전액 환불은 주문을 환불로 옮긴다', async () => {
    await paid();
    expect(await send('charge.refunded', refund)).toBe(200);
    expect(db.orders[0]).toMatchObject({ status: 'refunded', refunded_krw: 449500, refunded_cad_cents: 48479 });
  });

  it('환불이 나중에 실패하면 환불액을 되돌리고 기록한다', async () => {
    await paid();
    await send('charge.refunded', refund);
    refundStatus = 'failed';
    expect(await send('refund.failed', { id: 're_1', payment_intent: 'pi_1', charge: 'ch_1', amount: 449500, currency: 'krw' })).toBe(200);
    expect(db.orders[0]).toMatchObject({ refunded_krw: 0, refunded_cad_cents: 0, refunded_at: null });
    expect(db.payment_issues).toMatchObject([{ kind: 'refund_failed', stripe_ref: 're_1', order_id: 'o1' }]);
  });

  it('미반영 결제를 환불하면 그 기록이 닫힌다', async () => {
    db.orders[0]!.status = 'cancelled';
    await paid();
    expect(await send('charge.refunded', refund)).toBe(200);
    expect(db.payment_issues).toHaveLength(1);
    expect(db.payment_issues[0]!.resolved_at).toBeTruthy();
  });

  it('주문 조회 실패는 다시 받고, 주문이 없으면 기록한다', async () => {
    db.fail.add('orders.select');
    expect(await send('charge.refunded', refund)).toBe(500);
    db.fail.clear();
    expect(await send('charge.refunded', refund)).toBe(200);
    expect(db.payment_issues[0]).toMatchObject({ kind: 'refund_unmatched' });
  });

  it('분쟁 상태와 손실은 Stripe 의 지금 값으로 적는다', async () => {
    await paid();
    const d = { id: 'dp_1', payment_intent: 'pi_1', status: 'needs_response', created: 1, amount: 449500, currency: 'krw', balance_transactions: [{ net: -49979, fee: 1500, currency: 'cad' }] };
    dispute = d;
    // 늦게 온 예전 이벤트라도 Stripe 의 지금 상태를 적는다
    expect(await send('charge.dispute.updated', { ...d, status: 'warning_needs_response', balance_transactions: [] })).toBe(200);
    expect(db.orders[0]).toMatchObject({ dispute_status: 'needs_response', dispute_loss_cad_cents: 49979, dispute_fee_cad_cents: 1500, status: 'paid' });
  });
});
