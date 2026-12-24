/**
 * 매입 보조 — 관리자 주문 화면과 크롬 확장(스크래핑/src/extension)이 주고받는 규격.
 *
 * 확장은 공식몰을 열어 재고·가격을 다시 확인하고 장바구니에 담는 데까지만 한다.
 * 로그인과 결제는 사람이 한다 (CLAUDE.md 규칙 8).
 * 주문번호와 고객 정보는 보내지 않는다 — 공식몰 페이지로 넘어가는 값이라 매입에 필요한 것만 싣는다.
 */
import { centsToCadInput } from '@/lib/admin/ops';
import type { OrderStatus } from '@/lib/supabase/types';

export type BuyItem = {
  brand: string;
  slug: string;
  url: string;
  colour: string;
  size: string;
  sku: string;
  qty: number;
  expectedUnitCadCents: number | null;
};

const STATUSES = ['opened', 'in_cart', 'sold_out', 'price_up', 'needs_manual', 'error'] as const;
export type BuyStatus = (typeof STATUSES)[number];
export type BuyReply = { status: BuyStatus; message: string; unitCadCents: number | null };

export function buyRequest(requestId: string, item: BuyItem) {
  return { source: 'ricky-admin', type: 'buy', v: 1, requestId, item } as const;
}

/** 확장의 답인지 확인한다. 같은 창으로 오는 다른 메시지(우리가 보낸 요청 포함)는 null */
export function parseBuyReply(data: unknown, requestId: string): BuyReply | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  if (d.source !== 'ricky-ext' || d.type !== 'buy-status' || d.v !== 1 || d.requestId !== requestId) return null;
  if (!STATUSES.includes(d.status as BuyStatus)) return null;
  const cents = d.unitCadCents;
  return {
    status: d.status as BuyStatus,
    message: typeof d.message === 'string' ? d.message : '',
    unitCadCents: typeof cents === 'number' && Number.isSafeInteger(cents) && cents >= 0 ? cents : null,
  };
}

/** 매입할 차례인 주문인가. 결제 전·취소·환불 주문과 이미 배대지에 도착한 주문은 사지 않는다 */
export function isBuyable(status: OrderStatus): boolean {
  return status === 'paid' || status === 'sourcing';
}

type Listing = { product_url: string; active: boolean; last_success_at: string | null };

/** 옵션에 연결된 공식몰 주소 중 가장 최근에 읽힌 것. 없으면 상품 주소 */
export function buyUrl(listings: readonly Listing[], officialUrl: string | null): string | null {
  const live = listings
    .filter((l) => l.active)
    .sort((a, b) => (b.last_success_at ?? '').localeCompare(a.last_success_at ?? ''));
  const url = live[0]?.product_url ?? officialUrl;
  return url?.startsWith('https://') ? url : null;
}

/** 결제한 뒤 매입 기록 폼을 채워 여는 주소 */
export function purchaseHref(input: { sku: string; qty: number; orderNo: string; unitCadCents: number | null }): string {
  const q = new URLSearchParams({ sku: input.sku, qty: String(input.qty), order_no: input.orderNo, source: 'official_online' });
  if (input.unitCadCents !== null) q.set('unit_cost', centsToCadInput(input.unitCadCents));
  return `/admin/purchases?${q}`;
}
