/**
 * 시세 수집용 네이버 쇼핑 검색 목록 — 우리 카탈로그에서 그때그때 만든다.
 * 상품을 등록하거나 지우면 목록도 따라 바뀐다(관리자 「시세」 화면이 매번 DB 에서 그린다).
 *
 * 남녀 이름이 같은 상품은 검색 한 번이면 둘 다 나온다 — 이름으로 묶는다.
 * 아크테릭스가 먼저다: 판매가가 시세를 따르는 브랜드는 아크테릭스뿐이다(computeStorePrice 3).
 * 나머지는 정발가(스토어의 취소선 가격)만 채우므로 가끔이면 된다. 노비스는 뺀다(운영자 2026-12-15).
 */
import { koProductName } from '../product-name-ko';

export const SEARCH_BRANDS: { slug: string; ko: string; monthly: boolean }[] = [
  { slug: 'arcteryx', ko: '아크테릭스', monthly: true },
  { slug: 'canada-goose', ko: '캐나다구스', monthly: false },
  { slug: 'tumi', ko: '투미', monthly: false },
  { slug: 'coach', ko: '코치', monthly: false },
  { slug: 'polo', ko: '폴로 랄프로렌', monthly: false },
  { slug: 'lululemon', ko: '룰루레몬', monthly: false },
  { slug: 'alo', ko: '알로 요가', monthly: false },
];

export type SearchLink = { query: string; url: string; slugs: string[] };
export type SearchGroup = { brand: string; ko: string; monthly: boolean; links: SearchLink[] };

export const naverSearchUrl = (query: string) =>
  `https://search.shopping.naver.com/ns/search?query=${encodeURIComponent(query)}`;

/** `Beta SL Jacket (아울렛)` → `베타 SL 재킷` — 괄호 설명과 쉼표는 검색어에서 뺀다. */
export function searchName(name: string): string {
  return koProductName(name)
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchGroups(products: { slug: string; name: string; brand: string }[]): SearchGroup[] {
  return SEARCH_BRANDS.map(({ slug, ko, monthly }) => {
    const byQuery = new Map<string, SearchLink>();
    for (const p of products) {
      if (p.brand !== slug) continue;
      const query = `${ko} ${searchName(p.name)}`;
      const link = byQuery.get(query) ?? { query, url: naverSearchUrl(query), slugs: [] };
      link.slugs.push(p.slug);
      byQuery.set(query, link);
    }
    return { brand: slug, ko, monthly, links: [...byQuery.values()].sort((a, b) => a.query.localeCompare(b.query, 'ko')) };
  }).filter((g) => g.links.length > 0);
}
