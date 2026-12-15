/**
 * 판매가 산출 및 마진 계산 (PROJECT.md §5)
 *
 *   매입원가_CAD   = 상품 매입가 × (1 + GST 5%) + 현지 핸들링(배대지 검수/재포장)
 *   원가_KRW       = 매입원가_CAD × 시장환율 × (1 + 환율 버퍼)
 *   판매가_KRW     = ceil100( 원가_KRW × (1 + 마진율) )   ← 고객 노출 통합 단일가
 *
 * 알버타는 PST가 없어 GST 5%만 적용된다(타주 대비 7~8%p 원가 우위).
 * 원가·마진율·환율은 관리자 전용 데이터이며 고객 응답에 절대 포함하지 않는다.
 */
import { ceilTo } from '@/lib/money';
import { competitorShippingKrw } from '@/lib/shipping';

export type PricingConfig = {
  defaultMarginRate: number;
  minMarginRate: number;
  fxBufferRate: number;
  stripeFeeRate: number;
  stripeFeeFixedKrw: number;
  /** KRW 결제 → CAD 정산 시 발생하는 Stripe 환전 수수료 */
  stripeFxFeeRate: number;
  gstRate: number;
  handlingFeeCadCents: number;
  roundToKrw: number;
};

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  defaultMarginRate: 0.28,
  minMarginRate: 0.12,
  fxBufferRate: 0.02,
  stripeFeeRate: 0.029,
  stripeFeeFixedKrw: 400,
  stripeFxFeeRate: 0.02,
  gstRate: 0.05,
  handlingFeeCadCents: 600,
  roundToKrw: 100,
};

export type CostInput = {
  /** 공식몰 표시가 (CAD cent, 세전) */
  unitCostCadCents: number;
  /** 시장환율 CAD/KRW */
  cadKrwRate: number;
  /** 건별 핸들링비를 개별 지정할 때 */
  handlingFeeCadCents?: number;
  config?: PricingConfig;
};

export type LandedCost = {
  /** GST·핸들링 포함 매입원가 (CAD cent) */
  landedCostCadCents: number;
  /** 환율 버퍼를 반영한 원화 원가 */
  costKrw: number;
};

export function computeLandedCost(input: CostInput): LandedCost {
  const config = input.config ?? DEFAULT_PRICING_CONFIG;
  const handling = input.handlingFeeCadCents ?? config.handlingFeeCadCents;

  const landedCostCadCents = Math.round(input.unitCostCadCents * (1 + config.gstRate)) + handling;
  const costKrw = Math.round((landedCostCadCents / 100) * input.cadKrwRate * (1 + config.fxBufferRate));

  return { landedCostCadCents, costKrw };
}

export type SalePriceInput = CostInput & { marginRate?: number };

export type SalePrice = LandedCost & {
  marginRate: number;
  /** 고객 노출 통합 단일가(원). "원가 + 수수료" 분리 표기 금지. */
  priceKrw: number;
};

export function computeSalePrice(input: SalePriceInput): SalePrice {
  const config = input.config ?? DEFAULT_PRICING_CONFIG;
  const marginRate = input.marginRate ?? config.defaultMarginRate;
  const cost = computeLandedCost(input);

  return {
    ...cost,
    marginRate,
    priceKrw: ceilTo(cost.costKrw * (1 + marginRate), config.roundToKrw),
  };
}

export type NetMarginInput = {
  priceKrw: number;
  costKrw: number;
  /** 실제 국제 배송에 든 원가(원). 고객에게 받은 배송비와 별개. */
  shippingCostKrw?: number;
  /** 고객에게 청구한 배송비(원) */
  shippingChargedKrw?: number;
  config?: PricingConfig;
};

export type NetMargin = {
  revenueKrw: number;
  stripeFeeKrw: number;
  netProfitKrw: number;
  /** 매출 대비 순마진율 */
  netMarginRate: number;
  /** 최소 마진율 미달 → 판매 일시중지 + 운영자 승인 대상 */
  belowMinMargin: boolean;
};

export function computeNetMargin(input: NetMarginInput): NetMargin {
  const config = input.config ?? DEFAULT_PRICING_CONFIG;
  const shippingCharged = input.shippingChargedKrw ?? 0;
  const shippingCost = input.shippingCostKrw ?? 0;

  const revenueKrw = input.priceKrw + shippingCharged;
  // Stripe: 카드 수수료 + 고정비 + KRW→CAD 환전 수수료
  const stripeFeeKrw = Math.round(
    revenueKrw * (config.stripeFeeRate + config.stripeFxFeeRate) + config.stripeFeeFixedKrw,
  );

  const netProfitKrw = revenueKrw - input.costKrw - shippingCost - stripeFeeKrw;
  const netMarginRate = revenueKrw > 0 ? netProfitKrw / revenueKrw : 0;

  return {
    revenueKrw,
    stripeFeeKrw,
    netProfitKrw,
    netMarginRate,
    belowMinMargin: netMarginRate < config.minMarginRate,
  };
}

// ── 스마트스토어 판매가 (2026-11-16 운영자 결정) ───────────────────────────
/*
 * 위의 computeSalePrice 는 Stripe 직판 시절 공식이다(원가 × (1 + 마진)). 결제가 스마트스토어로
 * 넘어간 뒤 판매가·배송비는 computeStorePrice 하나가 정한다. 카탈로그 생성·재고 적재·DB 시드가
 * 모두 이 함수를 부른다 — 공식을 다른 곳에 옮겨 적지 않는다.
 *
 *   원가   = (CAD + 배대지 6 CAD) × 1,000원        ← GST 5% 는 수출 환급을 받으므로 원가에 넣지 않는다
 *   배송비 = 경쟁사식 구간 (src/lib/shipping competitorShippingKrw)
 *
 * ## 마진을 매기는 두 방식
 * 1) 상품 마진 — 아크테릭스·폴로·룰루레몬·노비스·투미
 *      판매가 = ceil100( 원가 ÷ (1 − 수수료 6% − 순마진) ),  순마진 아우터 10% · 그 외 15%
 * 2) 배송비 포함 마진 — 캐나다구스·코치
 *      (판매가 + 배송비) × (1 − 수수료) − 원가 − 실제 운임 = 순마진 × (판매가 + 배송비)
 *      → 판매가 = ceil100( (원가 + 실제 운임) ÷ (1 − 수수료 − 순마진) − 배송비 )
 *      순마진 5%. 캐나다구스는 5% 로 계산한 판매가가 180만 원 이상이면 4%.
 *    경쟁사(찰스월드·세레나마켓)가 이 두 브랜드를 상품 순마진 0~5% 로 팔고 배송비(99,000 · 49,000~)
 *    에서 남긴다(경쟁가 ÷ CAD ≈ 1,075 · 1,085원, 2026-11-07 비교). 상품 마진 10~15% 로는 11개 전부가
 *    6~17% 비쌌다. 이 방식이면 상품만 보면 원가 아래일 수 있다 — **스마트스토어에서 상품마다
 *    배송비를 받아야 한다(묶음배송 할인 없음).** 두 벌에 배송비를 한 번 받으면 두 번째는 손해다.
 *
 * - 실제 운임은 아직 정해지지 않아 추정치다(estimatedShipCostKrw). 운임표가 나오면 바꾼다.
 * - 환율은 1,000원 고정이다. 시장 환율(2026-11 약 936원)보다 높게 잡아 송금 손실·변동을 덮는다.
 *   시장 환율이 약 985원을 넘으면 이 값을 올린다.
 * - 수수료는 **판매가(와 배송비) 기준**이다. 그래서 원가에 곱하지 않고 나눈다.
 * - 원가·마진·환율은 관리자 전용이다 (CLAUDE.md 규칙 1).
 */
export const STORE_PRICING = {
  cadKrwRate: 1000,
  handlingCad: 6,
  feeRate: 0.06,
  marginByCategory: { outerwear: 0.1 } as Record<string, number>,
  defaultMarginRate: 0.15,
  /** 배송비 포함 마진으로 파는 브랜드와 그 순마진 */
  shippingInclusiveMargin: { 'canada-goose': 0.05, coach: 0.05 } as Record<string, number>,
  /** 배송비 포함 마진에서, 이 판매가 이상이면 낮춘 마진을 쓴다 (5% 로 계산한 판매가 기준) */
  premiumTier: { 'canada-goose': { fromKrw: 1_800_000, margin: 0.04 } } as Record<string, { fromKrw: number; margin: number }>,
  /**
   * 실제 운임 추정 (원/점). 우리 배송비 설정(기본 5,000 + 500g당 4,500)에 무게를 넣은 값이다 —
   * 캐나다구스는 파카 2kg, 코치는 가방 900g 으로 잡았다. 운임표가 나오면 바꾼다.
   */
  estimatedShipCostKrw: { 'canada-goose': 23_000, coach: 14_000 } as Record<string, number>,
  roundToKrw: 100,
} as const;

export type StorePrice = { costKrw: number; marginRate: number; priceKrw: number; shippingKrw: number };

/** 배송비 구간 경계 — competitorShippingKrw 와 같아야 한다 */
const SHIPPING_BANDS: Array<[number, number]> = [
  [0, 200_000],
  [200_100, 400_000],
  [400_100, Number.MAX_SAFE_INTEGER],
];

/**
 * @param cadCents  공식몰 표시가(세전, CAD cent)
 * @param brandSlug 카탈로그 브랜드 슬러그(`canada-goose` · `coach` …)
 */
export function computeStorePrice(cadCents: number, category: string, brandSlug = '', cfg = STORE_PRICING): StorePrice {
  const costKrw = Math.round((cadCents / 100 + cfg.handlingCad) * cfg.cadKrwRate);
  const keep = 1 - cfg.feeRate;

  const inclusive = cfg.shippingInclusiveMargin[brandSlug];
  if (inclusive === undefined) {
    const marginRate = cfg.marginByCategory[category] ?? cfg.defaultMarginRate;
    const priceKrw = ceilTo(costKrw / (keep - marginRate), cfg.roundToKrw);
    return { costKrw, marginRate, priceKrw, shippingKrw: competitorShippingKrw(brandSlug, category, priceKrw) };
  }

  /*
   * 배송비가 판매가 구간에 따라 바뀌므로 구간마다 풀고, 그 구간 안에 드는 가장 낮은 판매가를 고른다.
   * 구간 아래로 떨어지면 배송비도 떨어져 마진이 깨지므로 그때는 구간의 바닥값을 쓴다
   * (예: 코치 CAD 199 가방 → 200,100원 · 배송비 49,000).
   */
  const solve = (margin: number) => {
    let best: { priceKrw: number; shippingKrw: number } | null = null;
    for (const [lo, hi] of SHIPPING_BANDS) {
      const ship = competitorShippingKrw(brandSlug, category, lo);
      const raw = (costKrw + (cfg.estimatedShipCostKrw[brandSlug] ?? 0)) / (keep - margin) - ship;
      let price = ceilTo(raw, cfg.roundToKrw);
      if (price > hi) continue;
      price = Math.max(price, lo);
      if (!best || price < best.priceKrw) best = { priceKrw: price, shippingKrw: ship };
    }
    return best!;
  };

  let marginRate = inclusive;
  let r = solve(marginRate);
  const tier = cfg.premiumTier[brandSlug];
  if (tier && r.priceKrw >= tier.fromKrw) {
    marginRate = tier.margin;
    r = solve(marginRate);
  }
  return { costKrw, marginRate, ...r };
}

/** 배송비 포함 마진으로 파는 브랜드인가 (캐나다구스·코치) */
export function isShippingInclusive(brandSlug: string, cfg = STORE_PRICING): boolean {
  return cfg.shippingInclusiveMargin[brandSlug] !== undefined;
}

/**
 * 이 상품의 목표 순마진율 — computeStorePrice 가 판매가를 정할 때 쓰는 값과 같다.
 * 배송비 포함 브랜드는 (판매가 + 배송비)에, 나머지는 판매가에 곱하는 비율이다.
 * 캐나다구스 할증 구간은 판매가(5% 로 계산한 값)로 판정하므로 여기서도 판매가를 받는다.
 */
export function targetMarginRate(priceKrw: number, category: string, brandSlug: string, cfg = STORE_PRICING): number {
  const inclusive = cfg.shippingInclusiveMargin[brandSlug];
  if (inclusive === undefined) return cfg.marginByCategory[category] ?? cfg.defaultMarginRate;
  const tier = cfg.premiumTier[brandSlug];
  return tier && priceKrw >= tier.fromKrw ? tier.margin : inclusive;
}

export type StoreMargin = {
  /** (CAD + 배대지) × 고정 환율 */
  costKrw: number;
  /** 수수료·원가(·실제 운임)를 뺀 순이익(원) */
  netKrw: number;
  /** 순마진율 — 공식이 쓰는 기준과 같다(아래) */
  rate: number;
  /** 이 상품의 목표 순마진율 (공식 값) */
  targetRate: number;
};

/**
 * 지금 판매가·배송비·원가로 남는 순이익 — 관리자 상품 목록에서 판매가를 고칠 때 바로 보여 준다.
 *
 * computeStorePrice 를 거꾸로 푼 것이라, **공식 판매가를 넣으면 목표 마진이 그대로 나온다.**
 *   상품 마진 브랜드:   순이익 = 판매가 × (1 − 수수료) − 원가,             비율 = 순이익 ÷ 판매가
 *     (배송비는 받은 만큼 운임으로 나간다고 본다 — 운임이 정해지면 바꾼다)
 *   배송비 포함 브랜드: 순이익 = (판매가 + 배송비) × (1 − 수수료) − 원가 − 실제 운임 추정,
 *                       비율 = 순이익 ÷ (판매가 + 배송비)
 */
export function storeMargin(
  input: { priceKrw: number; shippingKrw: number; cadCents: number; category: string; brandSlug: string },
  cfg = STORE_PRICING,
): StoreMargin {
  const costKrw = Math.round((input.cadCents / 100 + cfg.handlingCad) * cfg.cadKrwRate);
  const keep = 1 - cfg.feeRate;
  const inclusive = cfg.shippingInclusiveMargin[input.brandSlug];
  if (inclusive === undefined) {
    const netKrw = Math.round(input.priceKrw * keep - costKrw);
    return {
      costKrw,
      netKrw,
      rate: input.priceKrw > 0 ? netKrw / input.priceKrw : 0,
      targetRate: targetMarginRate(input.priceKrw, input.category, input.brandSlug, cfg),
    };
  }
  const revenue = input.priceKrw + input.shippingKrw;
  const netKrw = Math.round(revenue * keep - costKrw - (cfg.estimatedShipCostKrw[input.brandSlug] ?? 0));
  return {
    costKrw,
    netKrw,
    rate: revenue > 0 ? netKrw / revenue : 0,
    targetRate: targetMarginRate(input.priceKrw, input.category, input.brandSlug, cfg),
  };
}
