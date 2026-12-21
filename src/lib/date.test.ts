import { describe, expect, it } from 'vitest';
import { formatAbDateTime } from './date';

describe('formatAbDateTime — 재고 리포트는 알버타 시각', () => {
  it('겨울은 MST (UTC-7)', () => {
    expect(formatAbDateTime('2026-12-20T17:52:00Z')).toBe('2026년 12월 20일 10:52 MST');
  });
  it('여름은 MDT (UTC-6)', () => {
    expect(formatAbDateTime('2026-07-01T17:52:00Z')).toBe('2026년 7월 1일 11:52 MDT');
  });
  it('읽을 수 없는 값은 빈 문자열', () => {
    expect(formatAbDateTime('x')).toBe('');
  });
});
