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
import { ceilTo, floorTo } from '@/lib/money';
import { competitorShippingKrw, shippingPriceBands } from '@/lib/shipping';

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
 *   원가   = CAD × 960원          ← GST 5% 는 수출 환급을 받으므로 원가에 넣지 않는다
 *            배대지 비용 없음 (2026-12-15 운영자 결정: 공식몰 주문을 직접 받아 검수하고, 받은 박스를
 *            그대로 써서 특송에 넘긴다 — 검수·포장 추가 비용이 없다)
 *   배송비 = 경쟁사식 구간 (src/lib/shipping competitorShippingKrw)
 *   수수료 = 6.63% — 스마트스토어 주문관리수수료 3.63%(카드 결제 수수료가 여기 들어 있다, VAT 포함)
 *            + 판매수수료 2.73% + 그 부가세. 배송비에도 붙는다고 보고 (판매가 + 배송비)에 매긴다.
 *
 * ## 마진을 매기는 세 방식
 * 1) 상품 마진 — 폴로·룰루레몬·노비스·투미
 *      판매가 = ceil100( 원가 ÷ (1 − 수수료 − 순마진) ),  순마진 아우터 10% · 그 외 15%
 * 2) 배송비 포함 마진 — 캐나다구스·코치
 *      (판매가 + 배송비) × (1 − 수수료) − 원가 − 실제 운임 = 순마진 × (판매가 + 배송비)
 *      → 판매가 = ceil100( (원가 + 실제 운임) ÷ (1 − 수수료 − 순마진) − 배송비 )
 *      순마진 6%. 캐나다구스는 6% 로 계산한 판매가가 180만 원 이상이면 5% (2026-12-15, 5%·4% 에서 올림).
 *    경쟁사(찰스월드·세레나마켓)가 이 두 브랜드를 상품 순마진 0~5% 로 팔고 배송비(99,000 · 49,000~)
 *    에서 남긴다(경쟁가 ÷ CAD ≈ 1,075 · 1,085원, 2026-11-07 비교). 상품 마진 10~15% 로는 11개 전부가
 *    6~17% 비쌌다. 이 방식이면 상품만 보면 원가 아래일 수 있다 — **스마트스토어에서 상품마다
 *    배송비를 받아야 한다(묶음배송 할인 없음).** 두 벌에 배송비를 한 번 받으면 두 번째는 손해다.
 * 3) 시세 기준 마진 — 아크테릭스 (2026-12-15 운영자 결정)
 *      배송비 포함 순마진 15% 로 계산하되, 합계(판매가 + 배송비)가
 *        - 한국 정발가보다 3% 싸고 (관부가세는 고객이 따로 내므로 세금 없이 비교한다)
 *        - 경쟁사 최저 합계보다 1% 싸도록 낮춘다.
 *      경쟁사를 따라 내리는 것은 순마진 10% 까지다 (2026-12-24 운영자 결정, 5% 에서 올림 — 실제 운임까지 넣으면
 *      1.5~4.2% 만 남았다). 정발가보다 비싸지면 살 이유가 없으므로 정발가 −3% 에 맞출 때만 5% 까지 내린다.
 *      정발가·경쟁가가 없으면(또는 경쟁가가 오래됐으면 — 호출부가 거른다) 15% 그대로다.
 *    예전엔 상품 마진 10~15% 에 배송비 79,000(실제 운임 약 9,500)을 따로 받아 순마진이 14~25% 였고,
 *    30~60만 원대 후디·자켓이 경쟁사·정발가보다 10~30% 비쌌다.
 *
 *
 * ## 시세 상한 — 모든 브랜드 (2026-12-16 운영자 결정)
 * 위 1)~3) 으로 낸 합계(판매가 + 배송비)가 정발가 −3% 나 경쟁사 최저 합계 −1% 보다 비싸면 그 값까지
 * 내린다. 순마진이 5%(아크테릭스는 경쟁가를 따를 때 10%) 아래로 가면 거기서 멈춘다. 시세를 따라 **올리지는 않는다.**
 * 시세가 없으면 1)~3) 의 가격 그대로다. 아크테릭스는 3) 의 규칙이고 나머지는 marketCap 이다.
 * 순마진은 전부 (판매가 + 배송비) 기준이다 — 받은 배송비 − 실제 운임 추정이 이익에 들어간다.
 * 그래서 상품 마진 브랜드(폴로 등)의 15% 는 합계로 다시 재면 약 19~20% 다.
 *
 * - 실제 운임은 아직 정해지지 않아 추정치다(estimatedShipCostKrw). 운임표가 나오면 바꾼다.
 * - 환율은 960원 고정이다 (2026-12-15 운영자 결정, 1,000원에서 내림). 시장 환율(약 930원)에
 *   3% 를 얹은 값으로, 원화→CAD 송금·환전 비용(1~2%)과 매입~정산 사이 변동을 덮는다.
 *   **시장 환율이 945원을 넘으면 이 값을 올린다** — 여유가 절반 아래로 줄었다는 뜻이다.
 *   매일 따라 바꾸지 않는 것은 스마트스토어 가격을 손으로 고쳐야 해서다.
 *   실제 이익은 주문 시점 환율 스냅샷으로 매출 리포트가 잰다(src/lib/admin/ops monthlyReport).
 * - 수수료는 **판매가(와 배송비) 기준**이다. 그래서 원가에 곱하지 않고 나눈다.
 * - 순마진은 상품 한 점의 세전 이익이다 — 소득세·반품·광고비는 들어 있지 않다.
 * - 원가·마진·환율은 관리자 전용이다 (CLAUDE.md 규칙 1).
 */
export type AnchoredRule = {
  /** 시세가 없을 때의 배송비 포함 순마진 */
  margin: number;
  /** 경쟁가에 맞추며 내려갈 수 있는 바닥 순마진 */
  floor: number;
  /** 정발가에 맞출 때의 바닥 순마진. 없으면 floor 와 같다 */
  retailFloor?: number;
  /** 정발가보다 이만큼 싸게 (합계 기준) */
  underRetail: number;
  /** 경쟁사 최저 합계보다 이만큼 싸게 */
  underCompetitor: number;
};

export const STORE_PRICING = {
  cadKrwRate: 960,
  handlingCad: 0,
  feeRate: 0.0663,
  marginByCategory: { outerwear: 0.1 } as Record<string, number>,
  defaultMarginRate: 0.15,
  /** 배송비 포함 마진으로 파는 브랜드와 그 순마진 */
  shippingInclusiveMargin: { 'canada-goose': 0.06, coach: 0.06 } as Record<string, number>,
  /** 배송비 포함 마진에서, 이 판매가 이상이면 낮춘 마진을 쓴다 (기본 마진으로 계산한 판매가 기준) */
  premiumTier: { 'canada-goose': { fromKrw: 1_800_000, margin: 0.05 } } as Record<string, { fromKrw: number; margin: number }>,
  /** 시세 기준 마진으로 파는 브랜드 — 시세가 없을 때도 배송비 포함 마진으로 계산한다 */
  anchored: {
    arcteryx: { margin: 0.15, floor: 0.1, retailFloor: 0.05, underRetail: 0.03, underCompetitor: 0.01 },
  } as Record<string, AnchoredRule>,
  /** 나머지 브랜드의 시세 상한 (2026-12-16 운영자 결정). margin 은 쓰지 않는다 — 기본 가격은 1)·2) 다 */
  marketCap: { floor: 0.05, underRetail: 0.03, underCompetitor: 0.01 } as Omit<AnchoredRule, 'margin'>,
  /**
   * 실제 운임 추정 (원/점). 우리 배송비 설정(기본 5,000 + 500g당 4,500)에 무게를 넣은 값이다 —
   * 캐나다구스는 파카 2kg, 코치는 가방 900g, 아크테릭스는 자켓 500g 으로 잡았다. 운임표가 나오면 바꾼다.
   * 폴로·룰루레몬·알로는 의류라 아크테릭스와 같게, 투미·노비스는 캐나다구스와 같게 잡았다(2026-12-16).
   */
  estimatedShipCostKrw: {
    'canada-goose': 23_000, nobis: 23_000, tumi: 23_000, coach: 14_000,
    arcteryx: 9_500, polo: 9_500, lululemon: 9_500, alo: 9_500,
  } as Record<string, number>,
  roundToKrw: 100,
} as const;

/** 판매가를 맞추는 시세 (원). 없으면 null */
export type PriceAnchors = {
  /**
   * 한국 정발가 (products.kr_retail_krw). 관부가세 포함 국내 가격이다.
   * 2026-12-16 운영자 결정: 네이버 쇼핑 국내 판매처 취소선 정가의 다수결이 정본이다(「시세」 반영).
   * 공식몰 수집(코치·폴로 kr-prices, 아크테릭스 엑셀)은 빈 칸만 채운다.
   */
  krRetailKrw?: number | null;
  /** 경쟁사 최저 합계 (판매가 + 배송비). 오래된 값은 넘기지 않는다 */
  competitorTotalKrw?: number | null;
  /** 상품 slug — 배송비를 따로 정한 상품이면 그 값을 쓴다 (src/lib/shipping PRODUCT_FEES) */
  productSlug?: string | null;
};

export type StorePrice = {
  costKrw: number;
  /** (판매가 + 배송비) 기준 순마진 — storeMargin 의 rate 와 같다 */
  marginRate: number;
  priceKrw: number;
  shippingKrw: number;
  /** 무엇이 판매가를 정했나 — 기본 마진 · 정발가 · 경쟁가 · 하한 */
  basis: 'margin' | 'retail' | 'competitor' | 'floor';
};

/**
 * @param cadCents  공식몰 표시가(세전, CAD cent)
 * @param brandSlug 카탈로그 브랜드 슬러그(`canada-goose` · `coach` …)
 * @param anchors   정발가·경쟁가 — 모든 브랜드가 이 값을 넘지 않게 내린다 (시세 상한)
 */
export function computeStorePrice(
  cadCents: number,
  category: string,
  brandSlug = '',
  anchors: PriceAnchors = {},
  cfg = STORE_PRICING,
): StorePrice {
  const costKrw = Math.round((cadCents / 100 + cfg.handlingCad) * cfg.cadKrwRate);
  const keep = 1 - cfg.feeRate;
  const freight = cfg.estimatedShipCostKrw[brandSlug] ?? 0;

  const { productSlug } = anchors;
  const ctx = { costKrw, keep, freight, category, brandSlug, productSlug, cfg };
  const anchored = cfg.anchored[brandSlug];
  if (anchored) return capToMarket(splitTotal(totalForMargin(anchored.margin, ctx), ctx), anchored, anchors, ctx);

  const inclusive = cfg.shippingInclusiveMargin[brandSlug];
  const rule = cfg.marketCap;
  if (inclusive === undefined) {
    const marginRate = cfg.marginByCategory[category] ?? cfg.defaultMarginRate;
    const priceKrw = ceilTo(costKrw / (keep - marginRate), cfg.roundToKrw);
    return capToMarket({ priceKrw, shippingKrw: competitorShippingKrw(brandSlug, category, priceKrw, productSlug) }, rule, anchors, ctx);
  }

  /*
   * 배송비가 판매가 구간에 따라 바뀌므로 구간마다 풀고, 그 구간 안에 드는 가장 낮은 판매가를 고른다.
   * 구간 아래로 떨어지면 배송비도 떨어져 마진이 깨지므로 그때는 구간의 바닥값을 쓴다
   * (예: 판매가가 구간 하한 바로 아래로 풀리면 하한값에 선다).
   */
  const solve = (margin: number) => {
    let best: { priceKrw: number; shippingKrw: number } | null = null;
    for (const [lo, hi] of shippingPriceBands(brandSlug, category, productSlug)) {
      const ship = competitorShippingKrw(brandSlug, category, lo, productSlug);
      const raw = (costKrw + freight) / (keep - margin) - ship;
      let price = ceilTo(raw, cfg.roundToKrw);
      if (price > hi) continue;
      price = Math.max(price, lo);
      if (!best || price < best.priceKrw) best = { priceKrw: price, shippingKrw: ship };
    }
    return best!;
  };

  let r = solve(inclusive);
  const tier = cfg.premiumTier[brandSlug];
  if (tier && r.priceKrw >= tier.fromKrw) r = solve(tier.margin);
  return capToMarket(r, rule, anchors, ctx);
}

type PriceCtx = { costKrw: number; keep: number; freight: number; category: string; brandSlug: string; productSlug?: string | null; cfg: typeof STORE_PRICING };

/** 합계(판매가 + 배송비)가 이 순마진이 되는 가장 낮은 합계 */
const totalForMargin = (margin: number, { costKrw, freight, keep, cfg }: PriceCtx) =>
  ceilTo((costKrw + freight) / (keep - margin), cfg.roundToKrw);

/** 합계의 (판매가 + 배송비) 기준 순마진 */
const rateOfTotal = (total: number, { costKrw, freight, keep }: PriceCtx) =>
  Math.round(((total * keep - costKrw - freight) / total) * 10_000) / 10_000;

/**
 * 합계를 판매가와 배송비로 나눈다.
 * 배송비가 구간 경계에서 뛰어서(예: 40만 원에서 30,000 → 79,000), 판매가로 풀면 합계 430,000~479,100 이
 * 만들어지지 않는다 — 시세가 그 사이에 있으면 47.9만 원으로 밀려 올라간다(Atom Hoody 실측). 그래서
 * **가장 높은 배송비 구간부터 맞춰 보고, 판매가가 그 구간 아래로 떨어지면 한 단계 낮은 배송비로 받는다**
 * (예: 410,800 + 30,000). 캐나다구스·노비스처럼 배송비가 고정이면 어느 구간이든 같다.
 */
function splitTotal(total: number, { brandSlug, category, productSlug, cfg }: PriceCtx): { priceKrw: number; shippingKrw: number } {
  for (const [lo] of shippingPriceBands(brandSlug, category, productSlug).reverse()) {
    const ship = competitorShippingKrw(brandSlug, category, lo, productSlug);
    if (total - ship >= lo) return { priceKrw: total - ship, shippingKrw: ship };
  }
  const ship = competitorShippingKrw(brandSlug, category, 0, productSlug);
  return { priceKrw: Math.max(total - ship, cfg.roundToKrw), shippingKrw: ship };
}

/**
 * 시세 상한 — 합계가 정발가 −3% · 경쟁사 최저 합계 −1% 보다 비싸면 그 값까지 내린다.
 * 시세마다 하한이 따로 있다. 하한 아래로는 그 시세를 따라가지 않고(그 상품은 시세를 못 맞춘다), 둘 중 낮은 합계를 쓴다.
 * 기본 가격이 이미 하한 근처(캐나다구스 5% 구간)면 하한 가격이 더 비쌀 수 있다 — 그때는 기본 가격 그대로다.
 */
function capToMarket(
  base: { priceKrw: number; shippingKrw: number },
  rule: Omit<AnchoredRule, 'margin'>,
  anchors: PriceAnchors,
  ctx: PriceCtx,
): StorePrice {
  const { costKrw, cfg } = ctx;
  const baseTotal = base.priceKrw + base.shippingKrw;
  type Target = { total: number; rate: number; basis: StorePrice['basis'] };
  const targets: Target[] = [];
  const cap = (basis: 'retail' | 'competitor', market: number | null | undefined, under: number, floor: number) => {
    if (!market || market <= 0) return;
    const total = floorTo(market * (1 - under), cfg.roundToKrw);
    if (baseTotal <= total) return;
    const rate = rateOfTotal(total, ctx);
    targets.push(rate >= floor ? { total, rate, basis } : { total: totalForMargin(floor, ctx), rate: floor, basis: 'floor' });
  };
  cap('retail', anchors.krRetailKrw, rule.underRetail, rule.retailFloor ?? rule.floor);
  cap('competitor', anchors.competitorTotalKrw, rule.underCompetitor, rule.floor);

  const best = targets.reduce<Target | null>((x, y) => (!x || y.total < x.total ? y : x), null);
  if (!best || best.total >= baseTotal)
    return { costKrw, marginRate: rateOfTotal(baseTotal, ctx), ...base, basis: best ? 'floor' : 'margin' };
  return { costKrw, marginRate: best.rate, ...splitTotal(best.total, ctx), basis: best.basis };
}

/**
 * 이 상품의 목표 순마진율 — (판매가 + 배송비) 기준. 모든 브랜드가 시세를 따르므로(2026-12-16)
 * **가장 낮은 하한(5%)** 을 목표로 본다 — 그 아래만 경고한다. 시세가 없을 때의 기본 가격은 이보다 높다.
 */
export function targetMarginRate(brandSlug: string, cfg = STORE_PRICING): number {
  const rule: Omit<AnchoredRule, 'margin'> = cfg.anchored[brandSlug] ?? cfg.marketCap;
  return Math.min(rule.floor, rule.retailFloor ?? rule.floor);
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
 * computeStorePrice 를 거꾸로 푼 것이라, **공식 판매가를 넣으면 공식의 marginRate 가 그대로 나온다.**
 *   순이익 = (판매가 + 배송비) × (1 − 수수료) − 원가 − 실제 운임 추정,  비율 = 순이익 ÷ (판매가 + 배송비)
 */
export function storeMargin(
  input: { priceKrw: number; shippingKrw: number; cadCents: number; category: string; brandSlug: string },
  cfg = STORE_PRICING,
): StoreMargin {
  const costKrw = Math.round((input.cadCents / 100 + cfg.handlingCad) * cfg.cadKrwRate);
  const keep = 1 - cfg.feeRate;
  const revenue = input.priceKrw + input.shippingKrw;
  const netKrw = Math.round(revenue * keep - costKrw - (cfg.estimatedShipCostKrw[input.brandSlug] ?? 0));
  return {
    costKrw,
    netKrw,
    rate: revenue > 0 ? netKrw / revenue : 0,
    targetRate: targetMarginRate(input.brandSlug, cfg),
  };
}
