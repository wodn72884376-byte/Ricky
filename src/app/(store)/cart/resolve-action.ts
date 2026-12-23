'use server';

import { resolveCartLines } from '@/lib/catalog';
import type { CartLine } from '@/lib/cart-store';
import type { CartSheetLine } from '@/lib/cart-sheet-store';

/**
 * 장바구니 시트에 그릴 이름·사진·현재 가격. 카탈로그(약 2MB)를 브라우저로 보내지 않으려고
 * 서버에서 찾는다. 저장된 항목에는 가격이 없다 — 가격은 언제나 여기서 다시 읽는다 (docs/IA.md §5-6).
 * 공개 화면의 공개 데이터만 돌려준다.
 */
export async function resolveCart(lines: CartLine[]): Promise<CartSheetLine[]> {
  if (!Array.isArray(lines)) return [];
  const safe = lines.slice(0, 50).filter((l) => typeof l?.id === 'string' && Number.isInteger(l.qty));
  return safe.flatMap((stored) =>
    resolveCartLines([stored]).map((l) => ({
      // 색상은 저장된 값 그대로 돌려준다 — 화면이 이 값으로 줄을 맞춘다
      id: stored.id, size: stored.size, color: stored.color, qty: stored.qty,
      slug: l.slug, brand: l.brand, name: l.name, imageUrl: l.imageUrl, unitPriceKrw: l.unitPriceKrw,
    })),
  );
}
