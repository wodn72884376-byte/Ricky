import { describe, expect, it } from 'vitest';
import { FALLBACK_CUSTOMS_RATE, customsRateStale, kstDate, pickCustomsRate } from './customs-rate';

describe('관세 안내용 고시환율', () => {
  const rows = [
    { rate: '1319.440000', effective_date: '2026-12-20' },
    { rate: 1331.2, effective_date: '2026-12-13' },
    { rate: 1300, effective_date: '2026-12-27' },
  ];

  it('오늘까지 적용이 시작된 가장 최근 값 — 다음 주 값은 아직 쓰지 않는다', () => {
    expect(pickCustomsRate(rows, '2026-12-23')).toEqual({ rate: 1319.44, effectiveDate: '2026-12-20' });
    expect(pickCustomsRate(rows, '2026-12-27').rate).toBe(1300);
  });

  it('기록이 없으면 기준값이고, 새로 적어야 한다', () => {
    expect(pickCustomsRate([], '2026-12-23')).toEqual(FALLBACK_CUSTOMS_RATE);
    expect(customsRateStale(FALLBACK_CUSTOMS_RATE, '2026-12-23')).toBe(true);
  });

  it('적용일에서 7일이 지나면 오래된 값', () => {
    const r = { rate: 1319.44, effectiveDate: '2026-12-20' };
    expect(customsRateStale(r, '2026-12-26')).toBe(false);
    expect(customsRateStale(r, '2026-12-27')).toBe(true);
  });

  it('날짜는 한국 기준', () => {
    expect(kstDate(new Date('2026-12-22T15:00:00Z'))).toBe('2026-12-23');
  });
});
