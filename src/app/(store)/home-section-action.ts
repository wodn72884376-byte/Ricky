'use server';

import type { SectionProduct } from '@/components/store/product-section';
import { stockIndex } from '@/lib/stock-visibility.server';
import { withStock } from '@/lib/stock-visibility';
import { allProducts, mixedByBrand, toCardProps } from '@/lib/catalog';
import { SORT_KEYS, sectionView, HOME_GRID_MAX, type SortKey } from '@/lib/product-section-view';

/**
 * 홈 `전체 상품` 섹션에서 추천순이 아닌 정렬을 골랐을 때 그 앞부분을 받아 온다 (2026-12-19).
 *
 * 홈은 탭마다 추천순 앞부분만 먼저 내려보낸다 — 정렬 다섯 가지를 다 실으면 상품 260여 개 중
 * 188개를 넘겨야 해서 줄인 의미가 없었다. 정렬은 드물게 쓰므로 고를 때 받아 온다.
 * 홈 페이지(`page.tsx`)와 같은 데이터·같은 순서 함수를 쓴다.
 *
 * 공개 화면의 공개 데이터만 읽는다. 원가·마진 같은 관리자 필드는 `toCardProps` 에 없다.
 */
export async function homeSectionView(tab: string | null, sort: SortKey): Promise<SectionProduct[]> {
  if (!SORT_KEYS.includes(sort)) return [];
  if (tab !== null && (typeof tab !== 'string' || tab.length > 40)) return [];
  const stocked = withStock(allProducts(), await stockIndex());
  return sectionView(mixedByBrand(stocked).map(toCardProps), tab, sort).slice(0, HOME_GRID_MAX);
}
