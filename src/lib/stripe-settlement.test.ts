import { describe, expect, it } from 'vitest';
import { refundedCadCents, refundPatch, settlementPatch } from './stripe-settlement';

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
