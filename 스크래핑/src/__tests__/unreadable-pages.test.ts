import { describe, expect, it } from 'vitest';
import { unreadablePages } from '../stock/supabase.ts';

const ok = (url: string) => ({ productUrl: url, rows: [{}], checkedAt: 'T' });
const empty = (url: string) => ({ productUrl: url, rows: [], checkedAt: 'T', noVariants: true });

describe('unreadablePages', () => {
  it('같은 사이트의 다른 페이지가 읽혔으면 그 페이지만 싣는다', () => {
    const r = unreadablePages([ok('https://ca.coach.com/a'), ok('https://ca.coach.com/b'), empty('https://ca.coach.com/CDW87.html')]);
    expect(r).toEqual([{ url: 'https://ca.coach.com/CDW87.html', checkedAt: 'T' }]);
  });

  it('사이트 전체가 못 읽히면 싣지 않는다 — 수집기 문제다', () => {
    const r = unreadablePages([ok('https://ca.coach.com/a'), empty('https://ca.coach.com/b'), empty('https://ca.coach.com/c'), ok('https://arcteryx.com/x'), ok('https://arcteryx.com/y')]);
    expect(r).toEqual([]);
  });

  it('차단·네트워크 실패(옵션 못 읽음 표시 없음)는 싣지 않는다', () => {
    const r = unreadablePages([ok('https://ca.coach.com/a'), ok('https://ca.coach.com/b'), { productUrl: 'https://ca.coach.com/c', rows: [], checkedAt: 'T' }]);
    expect(r).toEqual([]);
  });
});
