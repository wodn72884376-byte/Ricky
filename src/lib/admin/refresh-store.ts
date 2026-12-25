import { updateTag } from 'next/cache';

/**
 * 고객 화면이 5분씩 들고 있는 판매가·재고 표를 바로 버린다. 서버 액션에서만 부른다.
 * 상품을 판매 중으로 바꿨는데 장바구니가 옛 표를 읽어 "주문할 수 없습니다" 로 남았다 (2026-12-25).
 */
export function refreshStore(): void {
  updateTag('store-live-prices');
  updateTag('store-stock-status');
}
