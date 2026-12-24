'use server';

import { resolveCartLines } from '@/lib/catalog';
import type { CartLine } from '@/lib/cart-store';
import type { CheckoutLine } from '@/lib/checkout';
import { livePrices } from '@/lib/store-catalog.server';

/**
 * 장바구니에 그릴 이름·사진·현재 가격·배송비·판매 가능 여부. 카탈로그(약 2MB)를 브라우저로 보내지 않으려고
 * 서버에서 찾는다. 저장된 항목에는 가격이 없다 — 가격은 언제나 여기서 다시 읽는다 (docs/IA.md §5-6).
 * 장바구니 시트·장바구니 화면·주문 안내가 같이 쓴다. 공개 화면의 공개 데이터만 돌려준다.
 */
export async function resolveCart(lines: CartLine[]): Promise<CheckoutLine[]> {
  if (!Array.isArray(lines)) return [];
  const safe = lines
    .slice(0, 50)
    .filter((l) => typeof l?.id === 'string' && Number.isInteger(l.qty) && (l.size === null || typeof l.size === 'string'));
  return resolveCartLines(safe, await livePrices());
}
