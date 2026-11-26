import { describe, expect, it } from 'vitest';
import { isNewSince, kstToday } from '@/lib/new-products';

describe('NEW 표시 — 등록일로부터 30일', () => {
  it('등록 당일과 29일째까지 NEW', () => {
    expect(isNewSince('2026-11-07', '2026-11-07')).toBe(true);
    expect(isNewSince('2026-11-07', '2026-12-06')).toBe(true);
  });
  it('30일째부터 꺼진다', () => {
    expect(isNewSince('2026-11-07', '2026-12-07')).toBe(false);
  });
  it('날짜가 없거나 형식이 틀리거나 미래면 NEW 가 아니다', () => {
    expect(isNewSince(null, '2026-11-07')).toBe(false);
    expect(isNewSince('11/07', '2026-11-07')).toBe(false);
    expect(isNewSince('2026-11-08', '2026-11-07')).toBe(false);
  });
  it('KST 로 날짜를 자른다 — UTC 15시는 한국 다음 날', () => {
    expect(kstToday(new Date('2026-11-07T15:30:00Z'))).toBe('2026-11-08');
    expect(kstToday(new Date('2026-11-07T14:59:00Z'))).toBe('2026-11-07');
  });
});
