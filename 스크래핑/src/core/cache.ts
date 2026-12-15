/**
 * 파일 기반 HTTP 응답 캐시.
 * 개발 중 같은 페이지를 반복 요청하지 않는 것이 가장 확실한 "정중한 크롤링"이다.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { runtime } from '../config/runtime.ts';

// 프로젝트 경로에 한글이 포함된다 → new URL().pathname 대신 fileURLToPath (CLAUDE.md 코드 컨벤션)
const CACHE_DIR = fileURLToPath(runtime.paths.cache);

const keyOf = (url: string, salt = '') =>
  createHash('sha1').update(`${url} ${salt}`).digest('hex').slice(0, 32);

/*
 * 재고 조회 범위 (2026-12-14).
 *
 * 실측: 감시 서비스가 19:19 에 받아 둔 아크테릭스 페이지를 20:36 회차에 캐시로 읽고
 * 확인 시각을 20:36 으로 적었다. 캐시 수명(6h)과 신선도 게이트(6h)가 겹쳐 최악엔
 * **12시간 묵은 재고로 결제가 열릴 수 있었다** (CLAUDE.md 규칙 6).
 * 그래서 재고 조회 동안에는 (1) 캐시 수명을 짧게 잡고 (2) 실제로 읽힌 캐시 중 가장 오래된
 * 파일 시각을 모아 확인 시각으로 쓴다. 어댑터를 거치지 않고 여기서 잡으므로
 * fetchText·renderHtml 어느 길로 읽어도 빠지지 않는다.
 */
type CacheScope = { maxAgeMs: number; oldestHitMs: number | null };
const scope = new AsyncLocalStorage<CacheScope>();

/**
 * fn 안에서 일어나는 캐시 읽기를 maxAgeMs 보다 새것으로 제한하고,
 * 캐시에서 읽은 것이 있으면 그중 가장 오래된 파일 시각을 돌려준다(없으면 null — 전부 새로 받았다).
 */
export async function withCacheScope<T>(
  maxAgeMs: number,
  fn: () => Promise<T>,
): Promise<{ result: T; oldestHitMs: number | null }> {
  const s: CacheScope = { maxAgeMs, oldestHitMs: null };
  const result = await scope.run(s, fn);
  return { result, oldestHitMs: s.oldestHitMs };
}

export async function readCache(url: string, salt = ''): Promise<string | null> {
  const file = join(CACHE_DIR, `${keyOf(url, salt)}.txt`);
  const s = scope.getStore();
  const ttl = s ? Math.min(runtime.cacheTtlMs, s.maxAgeMs) : runtime.cacheTtlMs;
  try {
    const st = await stat(file);
    if (Date.now() - st.mtimeMs > ttl) return null;
    const body = await readFile(file, 'utf8');
    if (s && (s.oldestHitMs === null || st.mtimeMs < s.oldestHitMs)) s.oldestHitMs = st.mtimeMs;
    return body;
  } catch {
    return null;
  }
}

export async function writeCache(url: string, body: string, salt = ''): Promise<void> {
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(join(CACHE_DIR, `${keyOf(url, salt)}.txt`), body, 'utf8');
}
