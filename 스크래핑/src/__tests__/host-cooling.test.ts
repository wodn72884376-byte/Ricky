import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../core/cache.ts', () => ({ readCache: async () => null, writeCache: async () => {} }));

import { fetchText } from '../core/fetcher.ts';
import { __test__, HostCoolingError, HttpStatusError, isHostCooling, noteHostBlocked } from '../core/politeness.ts';
import { startAfter } from '../stock/check.ts';

const A = 'https://blocked.test/a.js';
const B = 'https://blocked.test/b.js';

/** 429 를 돌려주는 가짜 서버. Retry-After 0 이라 기다리지 않는다. */
function server(answer: (url: string) => Response) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    return answer(url);
  });
  return calls;
}
const blocked = () => new Response('', { status: 429, headers: { 'retry-after': '0' } });

beforeEach(() => __test__.resetCooling());
afterEach(() => vi.unstubAllGlobals());

describe('막힌 호스트 건너뛰기 (실측 2026-12-23 노비스)', () => {
  it('한 주소가 재시도까지 429 면 같은 호스트의 다음 주소는 요청하지 않는다', async () => {
    const calls = server(blocked);
    await expect(fetchText(A, { skipRobots: true, maxRetry: 1 })).rejects.toBeInstanceOf(HttpStatusError);
    expect(calls).toEqual([A, A]);
    await expect(fetchText(B, { skipRobots: true })).rejects.toBeInstanceOf(HostCoolingError);
    expect(calls).toHaveLength(2);
    expect(isHostCooling('https://other.test/x')).toBe(false);
  }, 20_000);

  it('재시도 안에 풀리면 막힌 것으로 보지 않는다', async () => {
    let n = 0;
    server(() => (n++ === 0 ? blocked() : new Response('ok')));
    expect((await fetchText(A, { skipRobots: true, maxRetry: 1 })).body).toBe('ok');
    expect(isHostCooling(A)).toBe(false);
  }, 20_000);

  it('404 는 막힌 것이 아니다', async () => {
    server(() => new Response('', { status: 404 }));
    await expect(fetchText(A, { skipRobots: true })).rejects.toMatchObject({ status: 404 });
    expect(isHostCooling(A)).toBe(false);
  }, 20_000);

  it('시간이 지나면 다시 시도한다 — 감시 서비스는 며칠씩 떠 있다', () => {
    const t = Date.now();
    noteHostBlocked(A, t);
    expect(isHostCooling(B, t + __test__.HOST_COOLDOWN_MS - 1)).toBe(true);
    expect(isHostCooling(B, t + __test__.HOST_COOLDOWN_MS)).toBe(false);
  });
});

describe('startAfter', () => {
  const t = ['a', 'b', 'c'].map((url) => ({ url }));
  it('막힌 상품 다음부터 연다 — 모든 상품에 차례가 온다', () => {
    expect(startAfter(t, 'a').map((x) => x.url)).toEqual(['b', 'c', 'a']);
    expect(startAfter(t, 'c').map((x) => x.url)).toEqual(['a', 'b', 'c']);
  });
  it('기억이 없거나 목록에서 빠진 주소면 원래 순서', () => {
    expect(startAfter(t, undefined)).toEqual(t);
    expect(startAfter(t, 'gone')).toEqual(t);
  });
});
