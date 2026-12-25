import { ltcFreightCadCents } from '@/lib/shipping/ltc';

/**
 * 운임을 아직 적지 않은 주문의 예상 운임 (사장님 결정 2026-12-24). 매출·순이익 리포트 전용이다.
 *
 * 판매가 공식의 `STORE_PRICING.estimatedShipCostKrw` 와 일부러 나눠 둔다 — 그 값을 바꾸면 판매가가 움직인다.
 *
 * 무게는 LTC 가 알려 준 품목별 범위의 **중간값**이다: 상·하의 0.3~2kg, 경량 아우터 0.5~2.5kg,
 * 다운 파카 2~5kg. 상품의 weight_g 는 아크테릭스만 있고 포장 전 옷 무게라 쓰지 않는다.
 * 첫 실제 청구서가 오면 맞춘다.
 */
const PARKA_BRANDS = ['canada-goose', 'nobis'];
const WEIGHT_G = { apparel: 1_150, outerwear: 1_500, parka: 3_500 };

/** LTC 자료가 있는 품목의 예상 상자 무게. 가방·액세서리는 자료가 없어 null */
export function estimatedParcelWeightG(brandSlug: string | null, category: string | null): number | null {
  if (category === 'top' || category === 'bottom') return WEIGHT_G.apparel;
  if (category === 'outerwear') return PARKA_BRANDS.includes(brandSlug ?? '') ? WEIGHT_G.parka : WEIGHT_G.outerwear;
  return null;
}

/** 상품 한 점을 한 상자로 보낼 때의 예상 운임 (CAD 센트). 자료가 없으면 null */
export function estimatedFreightCadCents(brandSlug: string | null, category: string | null, formalClearance: boolean): number | null {
  const actualWeightG = estimatedParcelWeightG(brandSlug, category);
  return actualWeightG == null ? null : ltcFreightCadCents({ actualWeightG, formalClearance });
}
