import { describe, expect, it } from 'vitest';
import { formatPhone, parseProfile, parseSignup, safeNext } from './signup';

const form = (o: Record<string, string>) => (k: string) => o[k] ?? null;
const full = { name: ' 홍길동 ', phone: '010-1234-5678', terms: 'on', privacy: 'on' };

describe('parseSignup', () => {
  it('필수만 채우면 가입되고 광고 수신은 거부로 남는다', () => {
    expect(parseSignup(form(full))).toEqual({
      ok: true,
      data: { name: '홍길동', phone: '01012345678', marketing: false },
    });
  });
  it('광고 수신을 고르면 동의로 적는다', () => {
    expect(parseSignup(form({ ...full, marketing: 'on' }))).toMatchObject({ data: { marketing: true } });
  });
  it('빠진 칸을 한 번에 모두 알린다', () => {
    const r = parseSignup(form({ marketing: 'on' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.fieldErrors).sort()).toEqual(['name', 'phone', 'privacy', 'terms']);
  });
  it('광고 동의가 필수 동의를 대신하지 않는다', () => {
    expect(parseSignup(form({ ...full, terms: '', marketing: 'on' })).ok).toBe(false);
  });
});

describe('parseProfile', () => {
  it('약관 칸이 없어도 된다', () => expect(parseProfile(form({ name: '홍', phone: '01112345678' })).ok).toBe(true));
  it.each(['02-123-4567', '010-123', '', '+82 10 1234 5678'])('휴대전화가 아니면 막는다: %s', (phone) => {
    expect(parseProfile(form({ name: '홍', phone })).ok).toBe(false);
  });
});

describe('safeNext', () => {
  it('우리 경로는 검색 조건까지 그대로 둔다', () => {
    expect(safeNext('/checkout/buy?slug=a&size=M')).toBe('/checkout/buy?slug=a&size=M');
  });
  it.each(['//evil.com', '/\\evil.com', 'https://evil.com', '', null, '/signup', '/signup?next=/a', '/login'])(
    '밖이거나 맴도는 주소는 홈으로: %s',
    (v) => expect(safeNext(v)).toBe('/'),
  );
});

it('formatPhone', () => {
  expect(formatPhone('01012345678')).toBe('010-1234-5678');
  expect(formatPhone('0111234567')).toBe('011-123-4567');
  expect(formatPhone(null)).toBe('');
});
