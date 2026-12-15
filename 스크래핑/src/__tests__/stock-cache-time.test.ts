/*
 * 재고 확인 시각 = 페이지를 실제로 받은 시각 (2026-12-14).
 *
 * 실측: 19:19 에 받은 아크테릭스 캐시를 20:36 회차가 읽고 확인 시각을 20:36 으로 적었다.
 * 캐시 수명 6h + 신선도 게이트 6h — 최악엔 12시간 묵은 재고로 결제가 열린다 (규칙 6).
 */
import { utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { readCache, withCacheScope, writeCache } from '../core/cache.ts';
import { runtime } from '../config/runtime.ts';
import { HttpStatusError } from '../core/politeness.ts';

const KEY = `ricky-test://cache-time/${process.pid}`;
const file = (url: string, salt = '') =>
  join(fileURLToPath(runtime.paths.cache), `${createHash('sha1').update(`${url} ${salt}`).digest('hex').slice(0, 32)}.txt`);

/** 캐시 파일을 ageMin 분 전에 받은 것으로 만든다 */
async function cached(url: string, ageMin: number): Promise<number> {
  await writeCache(url, 'body');
  const t = new Date(Date.now() - ageMin * 60_000);
  await utimes(file(url), t, t);
  return t.getTime();
}

afterAll(async () => {
  const { rm } = await import('node:fs/promises');
  for (const u of [`${KEY}/a`, `${KEY}/b`, `${KEY}/c`, `${KEY}/d`]) await rm(file(u), { force: true });
});

describe('withCacheScope', () => {
  it('범위 밖에서는 예전처럼 6시간 캐시를 쓴다', async () => {
    await cached(`${KEY}/a`, 120);
    expect(await readCache(`${KEY}/a`)).toBe('body');
  });

  it('범위 안에서는 maxAge 보다 오래된 캐시를 쓰지 않는다 — 새로 받게 된다', async () => {
    await cached(`${KEY}/b`, 120);
    const { result, oldestHitMs } = await withCacheScope(60 * 60_000, () => readCache(`${KEY}/b`));
    expect(result).toBeNull();
    expect(oldestHitMs).toBeNull();
  });

  it('읽힌 캐시 중 가장 오래된 파일 시각을 돌려준다', async () => {
    const older = await cached(`${KEY}/c`, 40);
    await cached(`${KEY}/d`, 10);
    const { oldestHitMs } = await withCacheScope(60 * 60_000, async () => {
      await readCache(`${KEY}/d`);
      await readCache(`${KEY}/c`);
    });
    expect(Math.abs(oldestHitMs! - older)).toBeLessThan(1000);
  });
});

// checkProduct 가 그 시각을 확인 시각으로 쓰는지 — 어댑터 안에서 캐시를 읽고 404 로 끝나게 한다
const HIT = `${KEY}/a`;
vi.mock('../core/fetcher.ts', async (orig) => ({
  ...(await orig<typeof import('../core/fetcher.ts')>()),
  fetchJson: async (url: string) => {
    await readCache(HIT);
    throw new HttpStatusError(404, url);
  },
}));

describe('checkProduct 확인 시각', () => {
  it('캐시에서 읽었으면 확인 시각은 그 캐시를 받은 시각이다', async () => {
    const got = await cached(HIT, 30);
    const { checkProduct } = await import('../stock/check.ts');
    const r = await checkProduct('alo', 'https://www.aloyoga.com/en-ca/products/x-y');
    expect(Math.abs(Date.parse(r.checkedAt) - got)).toBeLessThan(1000);
  });

  it('범위를 넘긴 캐시는 읽지 않으므로 확인 시각은 지금이다', async () => {
    await cached(HIT, 120);
    const { checkProduct } = await import('../stock/check.ts');
    const before = Date.now();
    const r = await checkProduct('alo', 'https://www.aloyoga.com/en-ca/products/x-y');
    expect(Date.parse(r.checkedAt)).toBeGreaterThanOrEqual(before - 5);
  });
});
