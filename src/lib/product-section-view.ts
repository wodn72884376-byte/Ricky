/**
 * 상품 섹션의 탭 · 정렬 계산 (`components/store/product-section.tsx`).
 *
 * 서버와 클라이언트가 같은 함수를 쓴다. 홈은 서버에서 탭마다 미리 잘라
 * 보이는 만큼만 내려보낸다 — 전체 카탈로그(260여 개)를 클라이언트로 넘기면 RSC 페이로드가
 * 그만큼 커진다 (2026-12-19). 두 곳이 따로 계산하면 순서가 갈리므로 한 곳에 둔다.
 */

export type SortKey = 'recommended' | 'newest' | 'price_low' | 'price_high' | 'discount';

export const SORT_KEYS: SortKey[] = ['recommended', 'newest', 'price_low', 'price_high', 'discount'];

type Sortable = {
  category: string;
  priceKrw: number;
  compareAtKrw?: number;
  arrivedAt?: string;
  availability?: string;
};

/**
 * 살 수 있는 상품을 앞에, 품절을 뒤에. 각각의 안에서는 넘겨받은 순서를 지킨다 (2026-12-25).
 * 정렬을 바꿔도 품절이 첫 줄을 차지하지 않게, 정렬한 **뒤에** 부른다.
 */
export function soldOutLast<T extends { availability?: string; soldOut?: boolean }>(items: readonly T[]): T[] {
  const out = (p: T) => p.soldOut === true || p.availability === 'sold_out';
  return [...items.filter((p) => !out(p)), ...items.filter(out)];
}

export function sectionView<T extends Sortable>(products: readonly T[], tab: string | null, sort: SortKey): T[] {
  return soldOutLast(sorted(products, tab, sort));
}

function sorted<T extends Sortable>(products: readonly T[], tab: string | null, sort: SortKey): T[] {
  const filtered = tab ? products.filter((p) => p.category === tab) : [...products];
  const rate = (p: T) => (p.compareAtKrw ? 1 - p.priceKrw / p.compareAtKrw : 0);

  switch (sort) {
    case 'price_low':
      return filtered.sort((a, b) => a.priceKrw - b.priceKrw);
    case 'price_high':
      return filtered.sort((a, b) => b.priceKrw - a.priceKrw);
    case 'discount':
      return filtered.sort((a, b) => rate(b) - rate(a));
    case 'newest':
      return filtered.sort((a, b) => (b.arrivedAt ?? '').localeCompare(a.arrivedAt ?? ''));
    default:
      return filtered;
  }
}

/**
 * 홈 그리드가 가장 넓은 화면에서 필요로 하는 개수. 첫 상품이 네 칸을 차지하므로
 * 5열 3줄은 12개, 4열 3줄은 9개다. 그 이상은 보이지 않으므로 보내지 않는다.
 * 'use client' 파일이 아니라 여기 두는 이유: 클라이언트 모듈의 상수는 서버 컴포넌트에서 값이 아니다.
 */
export const HOME_GRID_MAX = 12;

/** 탭 · 정렬 조합의 키. 탭 `null`(전체)은 빈 문자열이다 */
export const viewKey = (tab: string | null, sort: SortKey) => `${tab ?? ''}|${sort}`;

/**
 * 탭마다 추천순 앞 `limit` 개의 id 와, 그 id 들이 가리키는 상품만 남긴 목록.
 * 같은 상품이 여러 탭에 나와도 한 번만 보낸다. 다른 정렬은 고를 때 받아 온다
 * (`app/(store)/home-section-action.ts`) — 다섯 정렬을 다 실으면 188개라 줄인 의미가 없다.
 */
export function precomputeViews<T extends Sortable & { id: string }>(
  products: readonly T[],
  tabs: readonly { value: string | null }[],
  limit: number,
): { products: T[]; views: Record<string, string[]> } {
  const views: Record<string, string[]> = {};
  const used = new Set<string>();
  for (const { value } of tabs) {
    const ids = sectionView(products, value, 'recommended').slice(0, limit).map((p) => p.id);
    ids.forEach((id) => used.add(id));
    views[viewKey(value, 'recommended')] = ids;
  }
  return { products: products.filter((p) => used.has(p.id)), views };
}
