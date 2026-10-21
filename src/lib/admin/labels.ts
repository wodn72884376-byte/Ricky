/** 운영 화면의 enum 한국어 표기. DB enum 과 같은 목록이어야 한다 (20260825000001_init.sql). */

export const AVAILABILITY_KO: Record<string, string> = {
  in_stock: '재고 있음',
  low_stock: '재고 적음',
  out_of_stock: '품절',
  discontinued: '단종',
  unknown: '모름',
};

export const FRESHNESS_KO: Record<string, string> = {
  fresh: '확인됨',
  stale: '확인 만료',
  never: '확인 전',
  failing: '연속 실패',
};

export const EVENT_KO: Record<string, string> = {
  out_of_stock: '품절',
  restock: '재입고',
  price_up: '가격 인상',
  price_down: '가격 인하',
  sale_start: '세일 시작',
  sale_end: '세일 종료',
  origin_change: '원산지 변경',
  delisted: '판매 중단',
};

export const CUSTOMS_KO: Record<string, string> = {
  not_started: '통관 전',
  list_clearance: '목록통관',
  formal_clearance: '일반통관',
  cleared: '통관 완료',
  held: '통관 보류',
};

export const PURCHASE_SOURCE_KO: Record<string, string> = {
  official_online: '공식 온라인',
  official_store: '공식 매장',
  outlet: '아웃렛',
  other: '기타',
};

export const STOCK_TYPE_KO: Record<string, string> = {
  preheld: '선매입',
  on_demand: '주문매입',
};

/** Supabase 중첩 조회는 관계에 따라 객체 또는 배열로 온다 — 둘 다 받는다 */
export function one<T>(v: T | T[] | null | undefined): T | null {
  return (Array.isArray(v) ? v[0] : v) ?? null;
}
