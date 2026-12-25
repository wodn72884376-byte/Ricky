'use client';

import { useSearchParams } from 'next/navigation';

/**
 * 상품 상세에서 고른 색상. 주소의 `?color=` 가 유일한 상태다 — 공유하면 같은 색이 열린다.
 *
 * 색을 바꿀 때 서버에 다시 다녀오지 않는다. `history.replaceState` 는 Next 라우터와 이어져 있어
 * 주소만 바꿔도 `useSearchParams` 가 새 값을 주고, 사진·가격·사양이 바로 바뀐다.
 * `replace` 라 뒤로가기는 목록으로 간다 (운영자 요청 2026-12-15).
 *
 * 주소에 색이 없으면 `first` — 서버가 고른, 살 수 있는 첫 색이다.
 */
export function useColorIndex(count: number, first = 0): number {
  const n = Number(useSearchParams().get('color') ?? first);
  return Number.isInteger(n) && n >= 0 && n < count ? n : first;
}

export function selectColor(index: number) {
  const url = new URL(window.location.href);
  url.searchParams.set('color', String(index));
  window.history.replaceState(null, '', url);
}
