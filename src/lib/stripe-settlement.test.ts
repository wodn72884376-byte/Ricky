import { describe, expect, it } from 'vitest';
import { decidePaid, disputeBlocksRefund, disputeLoss, parseKrw, refundedCadCents, refundPatch, settlementPatch } from './stripe-settlement';

describe('settlementPatch', () => {
  it('CAD 정산값을 센트 그대로 옮긴다', () => {
    // 로컬 테스트 결제 실측 (2026-12-21): 449,500원 → C$484.79, 수수료 C$27.94. 원 × rate = CAD 센트
    expect(
      settlementPatch({ id: 'txn_1', amount: 48479, fee: 2794, net: 45685, currency: 'cad', exchange_rate: 0.10785 }),
    ).toEqual({
      stripe_balance_txn_id: 'txn_1',
      settled_gross_cad_cents: 48479,
      stripe_fee_cad_cents: 2794,
      settled_net_cad_cents: 45685,
      stripe_fx_rate: 0.10785,
    });
  });

  it('CAD 가 아니면 기록하지 않는다', () => {
    expect(settlementPatch({ id: 't', amount: 1, fee: 0, net: 1, currency: 'usd', exchange_rate: null })).toBeNull();
  });

  it('정수가 아니면 기록하지 않는다', () => {
    expect(settlementPatch({ id: 't', amount: 1.5, fee: 0, net: 1.5, currency: 'cad', exchange_rate: null })).toBeNull();
  });
});

describe('refundPatch', () => {
  const now = '2026-12-21T00:00:00.000Z';

  it('전액 환불', () => {
    expect(refundPatch({ amount: 189000, amount_refunded: 189000, currency: 'krw' }, now)).toEqual({
      refunded_krw: 189000,
      refunded_at: now,
      full: true,
    });
  });

  it('부분 환불은 full=false', () => {
    expect(refundPatch({ amount: 189000, amount_refunded: 79000, currency: 'krw' }, now)?.full).toBe(false);
  });

  it('환불액 0 이거나 KRW 가 아니면 무시', () => {
    expect(refundPatch({ amount: 100, amount_refunded: 0, currency: 'krw' }, now)).toBeNull();
    expect(refundPatch({ amount: 100, amount_refunded: 100, currency: 'cad' }, now)).toBeNull();
  });
});

describe('refundedCadCents', () => {
  it('성공한 환불의 CAD 금액(음수)을 절댓값으로 누적한다 — 환불마다 환율이 다르다', () => {
    expect(
      refundedCadCents([
        { status: 'succeeded', balance_transaction: { amount: -7012, currency: 'cad' } },
        { status: 'succeeded', balance_transaction: { amount: -9980, currency: 'cad' } },
        { status: 'failed', balance_transaction: { amount: -100, currency: 'cad' } },
      ]),
    ).toEqual({ cents: 16992, complete: true });
  });

  it('펼쳐지지 않았거나 CAD 가 아닌 환불은 빼고 미완료로 알린다', () => {
    expect(
      refundedCadCents([
        { status: 'succeeded', balance_transaction: 'txn_x' },
        { status: 'succeeded', balance_transaction: { amount: -500, currency: 'usd' } },
      ]),
    ).toEqual({ cents: 0, complete: false });
  });
});

describe('decidePaid', () => {
  const order = { status: 'pending_payment', total_krw: 449500, stripe_checkout_session_id: 'cs_1', stripe_payment_intent_id: null };
  const s = { id: 'cs_1', currency: 'krw', amount_total: 449500, payment_intent: 'pi_1' };

  it('결제 대기 주문이면 확정한다', () => expect(decidePaid(order, s)).toEqual({ kind: 'confirm' }));

  it('같은 이벤트가 다시 오면 정산만 확인한다', () => {
    expect(decidePaid({ ...order, status: 'sourcing', stripe_payment_intent_id: 'pi_1' }, s)).toEqual({ kind: 'settled_check' });
  });

  it('손으로 올린 주문에는 결제 id 를 이어 준다', () => {
    expect(decidePaid({ ...order, status: 'paid' }, s)).toEqual({ kind: 'link' });
  });

  it.each([
    ['order_missing', null, s],
    ['cancelled_paid', { ...order, status: 'cancelled' }, s],
    ['session_mismatch', { ...order, stripe_checkout_session_id: 'cs_2' }, s],
    ['session_mismatch', { ...order, stripe_checkout_session_id: null }, s],
    ['amount_mismatch', order, { ...s, amount_total: 449499 }],
    ['amount_mismatch', order, { ...s, currency: 'cad' }],
    ['already_paid', { ...order, status: 'paid', stripe_payment_intent_id: 'pi_0' }, s],
  ] as const)('돈은 받았는데 반영할 수 없으면 기록으로 남긴다: %s', (issue, o, session) => {
    expect(decidePaid(o, session)).toEqual({ kind: 'issue', issue });
  });
});

describe('disputeLoss', () => {
  const taken = { net: -49979, fee: 1500, currency: 'cad' };
  it('원금과 수수료가 빠져나간다', () => {
    expect(disputeLoss([taken])).toEqual({ dispute_loss_cad_cents: 49979, dispute_fee_cad_cents: 1500 });
  });
  it('이기면 원금이 돌아오고 수수료만 남는다', () => {
    expect(disputeLoss([taken, { net: 48479, fee: 0, currency: 'cad' }])).toEqual({ dispute_loss_cad_cents: 1500, dispute_fee_cad_cents: 1500 });
  });
  it('수수료까지 돌아오면 0', () => {
    expect(disputeLoss([taken, { net: 49979, fee: -1500, currency: 'cad' }])).toEqual({ dispute_loss_cad_cents: 0, dispute_fee_cad_cents: 0 });
  });
  it('사전 조회처럼 돈이 움직이지 않았으면 0', () => {
    expect(disputeLoss([])).toEqual({ dispute_loss_cad_cents: 0, dispute_fee_cad_cents: 0 });
  });
});

describe('관리자 환불', () => {
  it('금액은 원 단위 정수', () => {
    expect(parseKrw('449,500')).toBe(449500);
    expect(parseKrw('449500원')).toBe(449500);
    for (const bad of ['', '0', '-1', '1.5', '44,9500', '1e5']) expect(parseKrw(bad)).toBeNull();
  });
  it('진행 중이거나 진 분쟁이 있으면 막는다', () => {
    expect(disputeBlocksRefund([])).toBe(false);
    expect(disputeBlocksRefund(['won', 'warning_closed'])).toBe(false);
    expect(disputeBlocksRefund(['needs_response'])).toBe(true);
    expect(disputeBlocksRefund(['won', 'lost'])).toBe(true);
  });
});
