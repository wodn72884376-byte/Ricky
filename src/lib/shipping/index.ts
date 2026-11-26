/**
 * 국제 항공 특송 운임 계산 (PROJECT.md §3.5)
 *
 * IATA 규정에 따라 실무게와 부피무게 중 큰 값으로 운임이 책정된다.
 * 패딩·백팩처럼 가볍고 부피가 큰 상품은 부피무게가 지배적이므로
 * 상품 등록 시 치수 입력을 필수로 한다.
 * 최장변 1m 초과 시 대형 화물 할증이 붙는다.
 */

export type ShippingConfig = {
  /** 부피무게 = L(cm) × W(cm) × H(cm) / divisor */
  volumetricDivisor: number;
  oversizeMaxSideMm: number;
  oversizeFeeKrw: number;
  ratePer500gKrw: number;
  baseFeeKrw: number;
};

export const DEFAULT_SHIPPING_CONFIG: ShippingConfig = {
  volumetricDivisor: 6000,
  oversizeMaxSideMm: 1000,
  oversizeFeeKrw: 30000,
  ratePer500gKrw: 4500,
  baseFeeKrw: 5000,
};

export type Dimensions = {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
};

/** 부피무게(g). 치수는 mm로 받아 cm로 환산해 계산한다. */
export function volumetricWeightG(dims: Dimensions, divisor = DEFAULT_SHIPPING_CONFIG.volumetricDivisor): number {
  const cm3 = (dims.lengthMm / 10) * (dims.widthMm / 10) * (dims.heightMm / 10);
  return Math.ceil((cm3 / divisor) * 1000);
}

/** 운임 적용 무게(g) = max(실무게, 부피무게) */
export function chargeableWeightG(actualWeightG: number, dims?: Dimensions, divisor?: number): number {
  if (!dims) return actualWeightG;
  return Math.max(actualWeightG, volumetricWeightG(dims, divisor));
}

/** 최장변이 한도를 넘으면 대형 화물 할증 대상 */
export function isOversize(dims: Dimensions, maxSideMm = DEFAULT_SHIPPING_CONFIG.oversizeMaxSideMm): boolean {
  return Math.max(dims.lengthMm, dims.widthMm, dims.heightMm) > maxSideMm;
}

export type ShippingQuote = {
  chargeableWeightG: number;
  oversize: boolean;
  shippingKrw: number;
};

export function quoteShipping(
  actualWeightG: number,
  dims?: Dimensions,
  config: ShippingConfig = DEFAULT_SHIPPING_CONFIG,
): ShippingQuote {
  const weight = chargeableWeightG(actualWeightG, dims, config.volumetricDivisor);
  const oversize = dims ? isOversize(dims, config.oversizeMaxSideMm) : false;
  const units = Math.ceil(weight / 500);

  return {
    chargeableWeightG: weight,
    oversize,
    shippingKrw: config.baseFeeKrw + units * config.ratePer500gKrw + (oversize ? config.oversizeFeeKrw : 0),
  };
}

// ── 경쟁사식 배송비 (2026-11-16 운영자 결정 — 실제 운임이 정해지기 전까지) ───────
/*
 * 찰스월드·세레나마켓 스마트스토어 화면(2026-11-16)에서 읽은 배송비 체계를 따른다.
 * 둘 다 관부가세는 별도이고, 배송비가 상품 가격대·종류에 따라 갈린다.
 *
 *   캐나다구스 (플리스 72만~파카 175만)          99,000   두 곳 모두 전 상품 동일
 *   셔츠·니트·레깅스 등 20만 원 이하             15,000~20,000
 *   Polo 니트·블레이저 등 20만~40만              29,000~30,000
 *   Coach 가방·패딩 베스트 20만~40만             49,000
 *   아크테릭스 부츠 40만 · Burberry 72만          79,000
 *
 * 노비스는 화면에 없었다 — 같은 다운 파카라 캐나다구스와 같게 둔다.
 * 40만 원 넘는 구간은 근거가 두 건뿐이다. 실제 운임표가 나오면 이 표를 바꾼다.
 *
 * 배송비는 면세 한도(USD 150) 판정에서는 빠지지만, 과세되면 과세가격에 들어간다(관부가세 대상).
 * 상품 마진을 배송비로 옮겨 한도를 맞추지 않는다 — 신고가를 낮춘 것으로 볼 수 있다.
 */
export function competitorShippingKrw(brandSlug: string, category: string, priceKrw: number): number {
  if (brandSlug === 'canada-goose' || brandSlug === 'nobis') return 99_000;
  if (priceKrw <= 200_000) return category === 'accessory' ? 15_000 : 19_000;
  if (priceKrw <= 400_000) return category === 'bag' ? 49_000 : 30_000;
  return 79_000;
}
