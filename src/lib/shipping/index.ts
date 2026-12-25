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

// ── 경쟁사식 배송비 (2026-12-24 운영자 결정 — 찰스월드·세레나마켓에 맞춘다) ───────
/*
 * 두 곳 스토어에서 읽은 상품 2,800개(세레나마켓 전체 2,560 + 찰스월드 240, 2026-12-24)의 배송비를
 * 브랜드·품목·가격대로 나눠 중간값으로 정했다. 둘 다 관부가세는 별도다.
 *
 *   캐나다구스 아우터    99,000        230개 중 224개
 *   아크테릭스          22만 원 넘으면 49,000, 패딩은 30만 원 넘으면 79,000 (운영자 결정 2026-12-24)
 *                       두 곳의 중간값: 얇은 옷 49,000·69,000, 패딩 79,000·89,000 (찰스월드·세레나)
 *   코치 가방           35,000 → 49,000 → 59,000 → 69,000 (판매가 20만 · 30만 · 40만 경계)
 *   폴로 상의           15,000 → 19,000 → 25,000,  아우터 25,000~30,000
 *   룰루레몬 상·하의     15,000~20,000,  아우터 20,000~25,000, 30만 원 넘는 것 69,000
 *                       (원더 퍼프 두 개는 상품별로 정했다 — PRODUCT_FEES)
 *   알로 상·하의         15,000~20,000,  아우터 25,000~49,000
 *   투미 가방           49,000 → 59,000 → 69,000
 *
 * 자료가 없거나 적은 칸은 2026-11-16 표(DEFAULT_BANDS)를 그대로 쓴다. 폴로 40만 원 넘는 아우터는
 * 두 곳이 25,000~30,000 을 받지만(4개) 실제 운임이 그보다 클 수 있어 79,000 그대로 둔다 (운영자 결정).
 *
 * 배송비는 면세 한도(USD 150) 판정에서는 빠지지만, 과세되면 과세가격에 들어간다(관부가세 대상).
 * 상품 마진을 배송비로 옮겨 한도를 맞추지 않는다 — 신고가를 낮춘 것으로 볼 수 있다. 그래서
 * 아크테릭스의 49,000 이상은 판매가가 220,000 원(한도보다 조금 위)을 넘을 때만 받는다.
 */
/** [이 판매가 이하까지, 배송비]. 판매가가 오르면 배송비도 오르거나 같다 */
type FeeBands = ReadonlyArray<readonly [maxPriceKrw: number, feeKrw: number]>;

const TOP = Number.MAX_SAFE_INTEGER;
const FLAT_99: FeeBands = [[TOP, 99_000]];
const DEFAULT_BANDS: Record<string, FeeBands> = {
  accessory: [[200_000, 15_000], [400_000, 30_000], [TOP, 79_000]],
  bag: [[200_000, 19_000], [400_000, 49_000], [TOP, 79_000]],
  other: [[200_000, 19_000], [400_000, 30_000], [TOP, 79_000]],
};
const BRAND_BANDS: Record<string, Record<string, FeeBands>> = {
  'canada-goose': { other: FLAT_99 },
  nobis: { other: FLAT_99 },
  arcteryx: { other: [[200_000, 19_000], [220_000, 30_000], [TOP, 49_000]] },
  coach: { bag: [[200_000, 35_000], [300_000, 49_000], [400_000, 59_000], [TOP, 69_000]] },
  tumi: { bag: [[400_000, 49_000], [700_000, 59_000], [TOP, 69_000]] },
  polo: {
    top: [[100_000, 15_000], [300_000, 19_000], [TOP, 25_000]],
    outerwear: [[150_000, 25_000], [400_000, 30_000], [TOP, 79_000]],
  },
  lululemon: {
    top: [[150_000, 15_000], [TOP, 20_000]],
    bottom: [[200_000, 15_000], [TOP, 19_000]],
    outerwear: [[250_000, 20_000], [300_000, 25_000], [TOP, 69_000]],
  },
  alo: {
    top: [[150_000, 15_000], [TOP, 20_000]],
    bottom: [[150_000, 15_000], [TOP, 19_000]],
    outerwear: [[200_000, 25_000], [TOP, 49_000]],
  },
};

/**
 * 상품 하나만 따로 정한 배송비 (상품 slug → 원). 위 표보다 먼저 쓰고, 판매가가 얼마든 이 값이다.
 * 값이 비슷한데 부피가 크게 다른 옷은 가격대로 나눌 수 없어서 둔다.
 */
const PRODUCT_FEES: Record<string, number> = {
  // 두 스토어의 롱은 99,000, 오버사이즈는 찰스월드 50,000 (운영자 결정 2026-12-24)
  'lululemon-wunder-puff-oversized-jacket': 49_000,
  'lululemon-wunder-puff-600-down-fill-long-jacket-women': 99_000,
};

/** 아크테릭스 패딩(보온재가 든 옷) — 부피가 커서 배송비가 다르다. 상품 slug 로 가린다. 아톰 SL 은 얇아서 뺀다 */
const ARCTERYX_PADDED =
  /(^|-)(atom(?!-sl)|cerium|thorium|proton|nuclei|ralle|therme|fissile|andessa|elec|clarkia|epsilon|allium|omineca|insulated|down|parka)(-|$)/;
const ARCTERYX_PADDED_BANDS: FeeBands = [[200_000, 19_000], [220_000, 30_000], [300_000, 49_000], [TOP, 79_000]];

const feeBands = (brandSlug: string, category: string, productSlug?: string | null): FeeBands => {
  const own = productSlug ? PRODUCT_FEES[productSlug] : undefined;
  if (own !== undefined) return [[TOP, own]];
  if (brandSlug === 'arcteryx' && productSlug && ARCTERYX_PADDED.test(productSlug)) return ARCTERYX_PADDED_BANDS;
  const brand = BRAND_BANDS[brandSlug];
  return brand?.[category] ?? brand?.other ?? DEFAULT_BANDS[category] ?? DEFAULT_BANDS.other;
};

export function competitorShippingKrw(
  brandSlug: string,
  category: string,
  priceKrw: number,
  productSlug?: string | null,
): number {
  return feeBands(brandSlug, category, productSlug).find(([max]) => priceKrw <= max)![1];
}

/** 배송비가 바뀌는 판매가 구간 [하한, 상한] — 판매가를 푸는 쪽(src/lib/pricing)이 쓴다 */
export function shippingPriceBands(
  brandSlug: string,
  category: string,
  productSlug?: string | null,
): Array<[number, number]> {
  let lo = 0;
  return feeBands(brandSlug, category, productSlug).map(([max]) => {
    const band: [number, number] = [lo, max];
    lo = max + 100;
    return band;
  });
}
