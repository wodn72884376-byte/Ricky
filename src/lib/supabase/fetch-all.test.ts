import { describe, expect, it } from 'vitest';
import { PAGE_ROWS, fetchAll } from '@/lib/supabase/fetch-all';

const fakeTable = (n: number) => (from: number, to: number) =>
  Promise.resolve({ data: Array.from({ length: Math.max(0, Math.min(n, to + 1) - from) }, (_, i) => from + i), error: null });

describe('fetchAll — 1,000행 상한 넘기기', () => {
  it('2,362행을 끝까지 받는다 (2026-11-16 재고 화면 실측)', async () => {
    const { data } = await fetchAll(fakeTable(2362));
    expect(data).toHaveLength(2362);
    expect(data.at(-1)).toBe(2361);
  });

  it('딱 나눠떨어지는 경우와 빈 표', async () => {
    expect((await fetchAll(fakeTable(PAGE_ROWS * 2))).data).toHaveLength(PAGE_ROWS * 2);
    expect((await fetchAll(fakeTable(0))).data).toEqual([]);
  });

  it('오류가 나면 거기까지 받은 것과 오류를 돌려준다', async () => {
    let calls = 0;
    const r = await fetchAll<number>((from) => {
      calls += 1;
      return Promise.resolve(calls === 1 ? { data: Array.from({ length: PAGE_ROWS }, (_, i) => from + i), error: null } : { data: null, error: { message: 'boom' } });
    });
    expect(r.data).toHaveLength(PAGE_ROWS);
    expect(r.error?.message).toBe('boom');
  });
});
