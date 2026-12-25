import { describe, expect, it } from 'vitest';
import { isCustomsHeld, stepDates, trackingPage } from './order-progress';

describe('stepDates', () => {
  const events = [
    { status: 'paid' as const, entered_at: '2026-12-24T16:00:00Z' },
    { status: 'shipped' as const, entered_at: '2026-12-29T20:00:00Z' },
  ];

  it('한국 날짜로 적고, 모르는 단계는 비워 둔다', () => {
    const d = stepDates(events, null);
    expect(d.paid).toBe('2026년 12월 25일');
    expect(d.sourcing).toBeUndefined();
  });

  it('운영자가 적은 출고일·도착일이 상태를 바꾼 날보다 우선한다', () => {
    const d = stepDates(events, { shipped_at: '2026-12-28T12:00:00.000Z', delivered_at: '2027-01-08T12:00:00.000Z' });
    expect(d.shipped).toBe('2026년 12월 28일');
    expect(d.delivered).toBe('2027년 1월 8일');
  });
});

it('통관 보류는 통관 단계에서만 알린다', () => {
  expect(isCustomsHeld('in_customs', 'held')).toBe(true);
  expect(isCustomsHeld('delivered', 'held')).toBe(false);
  expect(isCustomsHeld('in_customs', 'formal_clearance')).toBe(false);
  expect(isCustomsHeld('in_customs', null)).toBe(false);
});

it('아는 배송사만 조회 화면으로 보낸다', () => {
  expect(trackingPage('LTC')).toContain('air-tracking');
  expect(trackingPage('ltc럭키운송')).toContain('air-tracking');
  expect(trackingPage('우체국')).toBeNull();
  expect(trackingPage(null)).toBeNull();
});
