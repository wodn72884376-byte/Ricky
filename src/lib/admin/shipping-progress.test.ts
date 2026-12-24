import { describe, expect, it } from 'vitest';
import { formatKoDate } from '@/lib/date';
import { dayInput, orderStatusFor, parseShippingProgress, type ShippingProgress } from './shipping-progress';

const PLACED = '2026-12-20T18:00:00Z';
const NOW = new Date('2026-12-24T20:00:00Z');
const parse = (shippedOn: string, customs = 'not_started', deliveredOn = '') =>
  parseShippingProgress({ shippedOn, customs, deliveredOn }, PLACED, NOW);

describe('parseShippingProgress', () => {
  it('한국과 캘거리에서 같은 날짜로 읽히고, 입력칸으로 그대로 돌아온다', () => {
    const r = parse('2026-12-24');
    expect(r).toEqual({ ok: true, value: { shipped_at: '2026-12-24T12:00:00.000Z', customs_state: 'not_started', delivered_at: null } });
    if (!r.ok) return;
    expect(formatKoDate(r.value.shipped_at!)).toBe('2026년 12월 24일');
    expect(dayInput(r.value.shipped_at)).toBe('2026-12-24');
    expect(dayInput(null)).toBe('');
  });

  it('비우면 기록을 지운다', () => {
    expect(parse('')).toEqual({ ok: true, value: { shipped_at: null, customs_state: 'not_started', delivered_at: null } });
  });

  it('앞뒤가 안 맞는 입력을 거절한다', () => {
    expect(parse('2026-02-30').ok).toBe(false);
    expect(parse('2026-12-27').ok).toBe(false);
    expect(parse('2026-12-10').ok).toBe(false);
    expect(parse('', 'cleared').ok).toBe(false);
    expect(parse('', 'not_started', '2026-12-24').ok).toBe(false);
    expect(parse('2026-12-24', 'cleared', '2026-12-23').ok).toBe(false);
    expect(parse('2026-12-22', 'held', '2026-12-24').ok).toBe(false);
    expect(parse('2026-12-22', 'nope').ok).toBe(false);
  });

  it('한국 날짜로 적은 오늘은 받는다', () => {
    expect(parse('2026-12-22', 'cleared', '2026-12-25').ok).toBe(true);
  });
});

describe('orderStatusFor', () => {
  const p = (x: Partial<ShippingProgress>): ShippingProgress => ({ shipped_at: '2026-12-24T12:00:00.000Z', customs_state: 'not_started', delivered_at: null, ...x });

  it('기록에 맞춰 앞으로 옮긴다', () => {
    expect(orderStatusFor('at_forwarder', p({}))).toBe('shipped');
    expect(orderStatusFor('shipped', p({ customs_state: 'held' }))).toBe('in_customs');
    expect(orderStatusFor('in_customs', p({ customs_state: 'cleared', delivered_at: '2026-12-30T12:00:00.000Z' }))).toBe('delivered');
  });

  it('뒤로 옮기지 않고, 흐름 밖의 주문은 두고 본다', () => {
    expect(orderStatusFor('delivered', p({}))).toBeNull();
    expect(orderStatusFor('shipped', p({}))).toBeNull();
    expect(orderStatusFor('sourcing', p({ shipped_at: null }))).toBeNull();
    for (const s of ['pending_payment', 'cancelled', 'refunded'] as const) expect(orderStatusFor(s, p({}))).toBeNull();
  });
});
