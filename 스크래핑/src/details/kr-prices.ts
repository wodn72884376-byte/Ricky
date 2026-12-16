/**
 * 한국 공식몰 정발가 수집 (운영자 요청 2026-11-16 — "가격수집은 할 수 있는거 모두").
 *
 * 스토어는 정발가가 있으면 판매가 옆에 취소선 정발가와 할인율을 보여 준다(preferences #9).
 * 지금까지는 아크테릭스만 사람이 만든 「가격표 비교.xlsx」에서 왔다.
 *
 * ## 어느 브랜드를 받는가 — **상품코드로 정확히 맞출 수 있는 곳만**
 * - 코치·폴로: 캐나다와 한국이 같은 상품 ID 를 쓴다(코치 `CDZ42.html`, 폴로 `-1594.html`).
 *   한국 사이트맵에서 {코드 → 주소} 를 만들고, **우리 카탈로그 상품의 코드만** 상세를 연다.
 * - 룰루레몬: 한국 사이트가 사이트맵부터 403 으로 막는다. 차단을 뚫지 않는다(CLAUDE.md 규칙 8).
 * - 캐나다구스: robots.txt 가 검색엔진 외 전부 `Disallow: /`. 지킨다.
 * - TUMI: 봇 검사 페이지만 온다(2026-12-15 재확인, robots.txt 부터 Client Challenge). 아크테릭스: 한국 사이트가
 *   화면을 브라우저에서 그린다. 둘 다 네이버 쇼핑 화면 캡처(「RICKY 시세수집」 · scripts/market-prices.mjs)로 받는다.
 * 이름으로 찾아 맞추지 않는다. 다른 상품 가격이 정발가로 붙으면 할인율이 거짓이 된다(표시광고법).
 *
 * 결과는 `scripts/kr-prices.json`. 카탈로그 생성(import-catalog)이 읽어 krRetailKrw 로 싣고,
 * DB 에는 시드가 `kr_retail_krw` 로 넣는다. 이번에 못 읽은 상품은 지난 값을 남긴다 — 한 번 실패로
 * 정발가가 사라지면 스토어의 할인율도 같이 사라진다.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAdapter } from '../adapters/index.ts';
import { BRANDS } from '../config/brands.ts';
import { runtime } from '../config/runtime.ts';
import { log } from '../core/logger.ts';
import type { BrandKey } from '../core/types.ts';
import { catalogProducts } from '../stock/products.ts';

export const KR_PRICE_BRANDS: BrandKey[] = ['coach', 'polo'];

export type KrPriceEntry = { krw: number; url: string; code: string; checkedAt: string };
export type KrPriceFile = Record<string, KrPriceEntry>;

const FILE = () => join(fileURLToPath(runtime.paths.app), 'scripts', 'kr-prices.json');

/** 카탈로그 상품 → 캐나다 공식몰 상품코드들 (상품 주소 + 색상별 주소) */
export function caCodesOf(
  brand: BrandKey,
  p: { officialUrl: string | null; variants: { officialUrl: string | null }[] },
): string[] {
  const urls = [p.officialUrl, ...p.variants.map((v) => v.officialUrl)].filter((u): u is string => !!u);
  const codes = urls.map((u) => BRANDS[brand].ca.productCodeFromUrl?.(u) ?? null).filter((c): c is string => !!c);
  return [...new Set(codes)];
}

export async function collectKrPrices(opts: { brands?: BrandKey[]; fresh?: boolean } = {}): Promise<{
  found: number;
  missed: string[];
  file: string;
}> {
  const prev: KrPriceFile = JSON.parse(await readFile(FILE(), 'utf8').catch(() => '{}'));
  const next: KrPriceFile = { ...prev };
  const missed: string[] = [];
  let found = 0;

  for (const brand of opts.brands ?? KR_PRICE_BRANDS) {
    const site = BRANDS[brand].kr;
    if (!site?.productCodeFromUrl) continue;
    const adapter = getAdapter(brand);
    const ours = catalogProducts().filter((p) => p.brandSlug === brand);
    log.step(`${BRANDS[brand].labelKo} 한국 공식몰 정발가 — 우리 상품 ${ours.length}개`);

    const index = new Map<string, string>();
    for (const e of await adapter.discover('KR', { limit: 50_000, fresh: opts.fresh ?? false })) {
      const c = site.productCodeFromUrl(e.url);
      if (c && !index.has(c)) index.set(c, e.url);
    }

    for (const p of ours) {
      const code = caCodesOf(brand, p).find((c) => index.has(c));
      if (!code) {
        missed.push(`${p.slug} — 한국 공식몰에 같은 코드가 없다`);
        continue;
      }
      const url = index.get(code)!;
      const kr = await adapter.fetchListing(url, 'KR', { fresh: opts.fresh ?? false }).catch(() => null);
      if (!kr?.priceMinor || kr.currency !== 'KRW') {
        missed.push(`${p.slug} — 가격을 못 읽었다 (${url})`);
        continue;
      }
      next[p.slug] = { krw: kr.priceMinor, url, code, checkedAt: new Date().toISOString() };
      found += 1;
      log.ok(`  ${p.slug} ₩${kr.priceMinor.toLocaleString('ko-KR')}`);
    }
  }

  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(FILE(), `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');
  return { found, missed, file: FILE() };
}
