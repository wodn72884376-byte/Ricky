'use client';

import { useEffect } from 'react';
import { markPurchased } from '@/lib/cart-store';

/** 결제가 확정된 상품을 장바구니에서 뺀다. 화면에는 아무것도 그리지 않는다 */
export function CartPurchased({ orderNo, items }: { orderNo: string; items: { id: string; size: string | null; color: string; qty: number }[] }) {
  useEffect(() => markPurchased(orderNo, items), [orderNo, items]);
  return null;
}
