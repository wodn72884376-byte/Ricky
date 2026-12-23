'use client';

import type { CartLine } from './cart-store';

/**
 * 장바구니 시트의 열림 상태 (components/store/cart-sheet.tsx).
 *
 * 여는 곳(상품 상세·헤더)과 그리는 곳(스토어 셸)이 멀어서 저장소로 잇는다.
 * 담으면서 열 때는 화면이 이미 아는 이름·사진·가격을 함께 넘긴다 — 서버가 카탈로그를
 * 다시 읽어 오기 전에도 방금 담은 것이 바로 보인다. 금액의 기준은 여전히 서버 응답이다.
 */
export type CartSheetLine = CartLine & {
  slug: string;
  brand: string;
  name: string;
  imageUrl: string;
  unitPriceKrw: number;
};

export type CartSheetState = { open: boolean; preview: CartSheetLine | null };

const CLOSED: CartSheetState = { open: false, preview: null };
let state = CLOSED;
const listeners = new Set<() => void>();

function set(next: CartSheetState) {
  state = next;
  for (const l of listeners) l();
}

export const openCart = (preview: CartSheetLine | null = null) => set({ open: true, preview });
export const closeCart = () => set({ ...state, open: false });
export const getCartSheet = () => state;
export const getCartSheetOnServer = () => CLOSED;
export function subscribeCartSheet(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
