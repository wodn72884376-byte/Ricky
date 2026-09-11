import type { CatalogProduct } from '@/lib/catalog.generated';

/**
 * 찜.
 *
 * **찜은 옵션 단위다** — 상품이 아니라 (상품 · 색상 · 사이즈)를 찜한다.
 * `wishlists` 의 키가 `variant_id` 이고, 시드 스크립트도 옵션의 정체를
 * "(상품, 사이즈, 색상)" 으로 본다. 무엇보다 이 브랜드에서 찜의 쓸모가 그것이다 —
 * "한국에 없는 것을 찾는 사람"(DESIGN.md §13)이 기다리는 것은 상품이 아니라
 * **그 색상의 그 사이즈**다. 재입고 알림(`restock_alerts`)도 같은 단위다.
 *
 * 2026-08-28에 찜을 없앴다가(담아 두는 곳은 장바구니 하나) 2026-09-02에 되살렸다.
 * DESIGN.md §4의 계정 드롭다운 규격에는 `찜한 상품` 이 원래 있다.
 */

/** 찜 토글 결과. 무엇이 일어났는지 화면이 알아야 라벨을 바꿀 수 있다. */
export type WishState =
  | { status: 'idle' }
  | { status: 'saved' }
  | { status: 'removed' }
  | { status: 'signin' }
  | { status: 'error'; message: string };

export const WISH_INITIAL: WishState = { status: 'idle' };

/**
 * 색상·사이즈 한 쌍의 키. 서버가 넘긴 "이미 찜한 것" 목록과 화면의 선택을 맞출 때 쓴다.
 * 옵션 id(uuid)를 쓰지 않는 이유는 스토어가 아직 카탈로그 파일로 그려지기 때문이다 —
 * 화면에는 색상 이름과 사이즈만 있다.
 */
export function wishKey(color: string, size: string): string {
  return `${color}|${size}`;
}

/** 찜 목록 한 줄. 카탈로그(사진·브랜드)와 DB(가격·재고)를 합쳐 만든다. */
export type WishItem = {
  variantId: string;
  slug: string;
  brand: string;
  name: string;
  color: string;
  colorKo: string;
  size: string;
  imageUrl: string;
  imageAlt: string;
  priceKrw: number | null;
  /** 공급처 확인이 신선하고 재고가 있을 때만 true (store_variants 가 판단한다) */
  purchasable: boolean;
};

/** 카탈로그에서 이 색상의 카드 사진과 한국어 색상명을 꺼낸다. 없으면 대표값으로 떨어진다. */
export function colorOf(product: CatalogProduct, color: string) {
  return product.variants.find((v) => v.color === color) ?? product.variants[0] ?? null;
}
