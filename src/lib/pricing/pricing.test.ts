import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRICING_CONFIG,
  computeLandedCost,
  computeNetMargin,
  computeStorePrice,
  storeMargin,
  computeSalePrice,
  STORE_PRICING,
  targetMarginRate,
} from '@/lib/pricing';

const CAD_KRW = 1000;

describe('매입원가 (알버타 GST 5%)', () => {
  it('GST 5%와 핸들링비가 원가에 반영된다', () => {
    const { landedCostCadCents } = computeLandedCost({
      unitCostCadCents: 20_000, // CA$200
      cadKrwRate: CAD_KRW,
    });
    // 20000 × 1.05 = 21000, + 핸들링 600 = 21600
    expect(landedCostCadCents).toBe(21_600);
  });

  it('PST가 없으므로 12% 과세 주(BC) 대비 원가가 낮다', () => {
    const alberta = computeLandedCost({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW });
    const bcEquivalent = computeLandedCost({
      unitCostCadCents: 20_000,
      cadKrwRate: CAD_KRW,
      config: { ...DEFAULT_PRICING_CONFIG, gstRate: 0.12 },
    });
    expect(alberta.landedCostCadCents).toBeLessThan(bcEquivalent.landedCostCadCents);
  });

  it('환율 버퍼가 원화 원가에 반영된다', () => {
    const { costKrw } = computeLandedCost({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW });
    expect(costKrw).toBe(Math.round(216 * CAD_KRW * 1.02)); // 220,320
  });
});

describe('판매가 산출', () => {
  it('100원 단위로 올림한다', () => {
    const { priceKrw } = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW });
    expect(priceKrw % 100).toBe(0);
  });

  it('마진율을 높이면 판매가가 오른다', () => {
    const low = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW, marginRate: 0.2 });
    const high = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW, marginRate: 0.4 });
    expect(high.priceKrw).toBeGreaterThan(low.priceKrw);
  });

  it('환율이 오르면 판매가도 오른다', () => {
    const cheap = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: 950 });
    const pricey = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: 1_050 });
    expect(pricey.priceKrw).toBeGreaterThan(cheap.priceKrw);
  });
});

describe('순마진 (Stripe 수수료·환전비 반영)', () => {
  it('Stripe 카드 수수료와 환전 수수료가 모두 차감된다', () => {
    const { priceKrw, costKrw } = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW });
    const m = computeNetMargin({ priceKrw, costKrw });

    // 2.9% + 2.0% + 고정 400원
    expect(m.stripeFeeKrw).toBe(Math.round(priceKrw * 0.049 + 400));
    expect(m.netProfitKrw).toBe(priceKrw - costKrw - m.stripeFeeKrw);
  });

  it('마진율이 최소 기준(12%) 아래면 경고 플래그가 선다', () => {
    const { costKrw } = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW });
    const thin = computeNetMargin({ priceKrw: Math.round(costKrw * 1.05), costKrw });
    expect(thin.belowMinMargin).toBe(true);
  });

  it('기본 마진율 28%로 팔면 최소 기준을 넘는다', () => {
    const { priceKrw, costKrw } = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW });
    const m = computeNetMargin({ priceKrw, costKrw });
    expect(m.belowMinMargin).toBe(false);
  });

  it('실제 배송 원가가 청구액보다 크면 마진이 잠식된다', () => {
    const { priceKrw, costKrw } = computeSalePrice({ unitCostCadCents: 20_000, cadKrwRate: CAD_KRW });
    const fair = computeNetMargin({ priceKrw, costKrw, shippingChargedKrw: 20_000, shippingCostKrw: 20_000 });
    const loss = computeNetMargin({ priceKrw, costKrw, shippingChargedKrw: 20_000, shippingCostKrw: 60_000 });
    expect(loss.netProfitKrw).toBeLessThan(fair.netProfitKrw);
  });
});

describe('스마트스토어 판매가 — 환율 960원 고정 · GST 환급 · 배대지 없음 · 수수료 6.63%', () => {
  it('아우터는 순마진 10%: 원가 ÷ 0.8337', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // CAD 900 × 960 = 864,000원 → ÷ (1 − 0.0663 − 0.1) = 1,036,344 → 1,036,400
    // marginRate 는 (판매가 + 배송비) 기준이다: (1,115,400 × 0.9337 − 864,000 − 9,500) ÷ 1,115,400
    expect(computeStorePrice(90_000, 'outerwear', 'polo')).toEqual({
      costKrw: 864_000, marginRate: 0.1506, priceKrw: 1_036_400, shippingKrw: 79_000, basis: 'margin',
    });
  });

  it('상의·가방·소품은 순마진 15%: 원가 ÷ 0.7837', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // CAD 128 × 960 = 122,880원 → ÷ 0.7837 = 156,794.7 → 156,800
    expect(computeStorePrice(12_800, 'top').priceKrw).toBe(156_800);
    // 운임 추정이 없는 브랜드는 배송비가 그대로 이익으로 잡힌다
    expect(computeStorePrice(12_800, 'bag').basis).toBe('margin');
  });

  it('수수료를 떼고 나면 정한 마진이 남는다', async () => {
    const { computeStorePrice, STORE_PRICING } = await import('@/lib/pricing');
    for (const [cad, cat, m] of [[90_000, 'outerwear', 0.1], [19_800, 'top', 0.15]] as const) {
      const p = computeStorePrice(cad, cat);
      const net = (p.priceKrw * (1 - STORE_PRICING.feeRate) - p.costKrw) / p.priceKrw;
      expect(net).toBeGreaterThanOrEqual(m - 1e-9);
      expect(net).toBeLessThan(m + 0.001); // 100원 올림 오차만
    }
  });

  it('금액은 정수 원이다', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    const p = computeStorePrice(33_333, 'top');
    expect(Number.isInteger(p.priceKrw) && Number.isInteger(p.costKrw)).toBe(true);
    expect(p.priceKrw % 100).toBe(0);
  });
});

describe('배송비 포함 마진 — 캐나다구스·코치 6%', () => {
  it('캐나다구스 180만 원 이상은 5%: Mystique CAD 1,795', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // 원가 1,795 × 960 = 1,723,200 + 운임 23,000 = 1,746,200
    // 6%: ÷0.8737 − 99,000 = 1,899,700 (180만 이상) → 5%: ÷0.8837 − 99,000 = 1,877,010 → 1,877,100
    expect(computeStorePrice(179_500, 'outerwear', 'canada-goose')).toEqual({
      costKrw: 1_723_200, marginRate: 0.05, priceKrw: 1_877_100, shippingKrw: 99_000, basis: 'margin',
    });
  });

  it('캐나다구스 180만 원 아래는 6%: Garson Vest CAD 650', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // (624,000 + 23,000) ÷ 0.8737 − 99,000 = 641,529 → 641,600
    const p = computeStorePrice(65_000, 'outerwear', 'canada-goose');
    expect(p).toMatchObject({ priceKrw: 641_600, shippingKrw: 99_000 });
    expect(p.marginRate).toBeCloseTo(0.06, 3);
  });

  it('판매가 + 배송비 기준으로 순마진이 남는다', async () => {
    const { computeStorePrice, STORE_PRICING } = await import('@/lib/pricing');
    for (const [cad, brand] of [[65_000, 'canada-goose'], [169_500, 'canada-goose'], [32_000, 'coach']] as const) {
      const p = computeStorePrice(cad, 'outerwear', brand);
      const rev = p.priceKrw + p.shippingKrw;
      const net = (rev * (1 - STORE_PRICING.feeRate) - p.costKrw - STORE_PRICING.estimatedShipCostKrw[brand]!) / rev;
      expect(net).toBeGreaterThanOrEqual(0.05 - 1e-9);
      expect(net).toBeCloseTo(p.marginRate, 3);
    }
  });

  it('코치 CAD 199 가방은 20만 원 아래 구간(배송비 35,000)에서 풀린다', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    expect(computeStorePrice(19_900, 'bag', 'coach')).toMatchObject({ priceKrw: 199_700, shippingKrw: 35_000 });
  });

  it('다른 브랜드 가방은 상품 마진 15% 그대로 — 합계 기준으로 재면 배송비 이익까지 들어간다', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // 191,040 ÷ 0.7837 = 243,800 · 합계 292,800 → (292,800 × 0.9337 − 191,040 − 23,000) ÷ 292,800
    expect(computeStorePrice(19_900, 'bag', 'tumi')).toMatchObject({ marginRate: 0.2027, priceKrw: 243_800, shippingKrw: 49_000 });
  });
});

describe('storeMargin — 관리자 목록의 순마진', () => {
  it('공식 판매가를 넣으면 공식의 marginRate 가 나온다 — 목표는 하한 5%', () => {
    const p = computeStorePrice(44800, 'outerwear', 'polo');
    const m = storeMargin({ priceKrw: p.priceKrw, shippingKrw: p.shippingKrw, cadCents: 44800, category: 'outerwear', brandSlug: 'polo' });
    expect(m.costKrw).toBe(430_080);
    expect(m.rate).toBeCloseTo(p.marginRate, 3);
    expect(m.targetRate).toBe(0.05);
  });

  it('캐나다구스는 배송비·운임까지 넣고 6%', () => {
    const p = computeStorePrice(44800, 'outerwear', 'canada-goose');
    const m = storeMargin({ priceKrw: p.priceKrw, shippingKrw: p.shippingKrw, cadCents: 44800, category: 'outerwear', brandSlug: 'canada-goose' });
    expect(m.rate).toBeCloseTo(0.06, 3);
  });

  it('판매가를 원가 아래로 내리면 음수', () => {
    const m = storeMargin({ priceKrw: 340000, shippingKrw: 30000, cadCents: 44800, category: 'outerwear', brandSlug: 'polo' });
    expect(m.netKrw).toBe(Math.round(370000 * 0.9337 - 430_080 - 9_500));
    expect(m.rate).toBeLessThan(0);
  });
});

describe('시세 기준 — 아크테릭스 (2026-12-15)', () => {
  // 원가 CAD × 960 + 운임 9,500 을 (판매가 + 배송비)의 (1 − 6.63% − 순마진) 으로 나눈다
  it('정발가·경쟁가가 없으면 배송비 포함 순마진 15%', () => {
    // (864,000 + 9,500) ÷ 0.7837 = 1,114,584 → 1,114,600 = 1,065,600 + 49,000
    expect(computeStorePrice(90_000, 'outerwear', 'arcteryx')).toEqual({
      costKrw: 864_000, marginRate: 0.15, priceKrw: 1_065_600, shippingKrw: 49_000, basis: 'margin',
    });
  });

  it('정발가보다 3% 싸게 — Alpha Jacket 정발 1,090,000 → 합계 1,057,300', () => {
    const p = computeStorePrice(90_000, 'outerwear', 'arcteryx', { krRetailKrw: 1_090_000 });
    expect(p).toMatchObject({ priceKrw: 1_008_300, shippingKrw: 49_000, basis: 'retail' });
    expect(p.marginRate).toBeCloseTo(0.1075, 4);
  });

  it('경쟁가보다 1% 싸게 — Beta Jacket 경쟁 합계 648,000 → 641,500', () => {
    expect(computeStorePrice(52_000, 'outerwear', 'arcteryx', { competitorTotalKrw: 648_000 })).toMatchObject({
      priceKrw: 592_500, shippingKrw: 49_000, basis: 'competitor',
    });
  });

  it('시세가 15% 판매가보다 높으면 15% 에서 멈춘다 — 시세를 따라 올리지 않는다', () => {
    expect(computeStorePrice(90_000, 'outerwear', 'arcteryx', { competitorTotalKrw: 1_211_000 })).toMatchObject({
      priceKrw: 1_065_600, basis: 'margin',
    });
  });

  it('정발가·경쟁가 중 낮은 쪽에 맞춘다', () => {
    const p = computeStorePrice(90_000, 'outerwear', 'arcteryx', { krRetailKrw: 1_090_000, competitorTotalKrw: 1_211_000 });
    expect(p.basis).toBe('retail');
  });

  it('경쟁가를 따르다가 10% 아래로 가면 10% 에서 멈춘다 — CA$380 상의, 경쟁 합계 400,000 (2026-12-24)', () => {
    // (364,800 + 9,500) ÷ 0.8337 = 448,962 → 449,000 (경쟁가 −1% 396,000 은 10% 아래)
    const p = computeStorePrice(38_000, 'top', 'arcteryx', { competitorTotalKrw: 400_000 });
    expect(p).toEqual({ costKrw: 364_800, marginRate: 0.1, priceKrw: 400_000, shippingKrw: 49_000, basis: 'floor' });
    // 패딩(아톰 후디)은 합계가 같고 배송비만 79,000 이다 (2026-12-24)
    const atom = computeStorePrice(38_000, 'top', 'arcteryx', { competitorTotalKrw: 400_000, productSlug: 'arcteryx-atom-hoody-women' });
    expect(atom).toMatchObject({ priceKrw: 370_000, shippingKrw: 79_000, basis: 'floor' });
  });

  it('정발가보다 비싸지지는 않는다 — 정발가에 맞출 때만 5% 까지 (스쿼미시 후디, 2026-12-24)', () => {
    // 10% 바닥은 310,800 이라 정발가 310,000 을 넘는다 → 정발가 −3% 300,700, 순마진 7%대
    const p = computeStorePrice(26_000, 'top', 'arcteryx', { krRetailKrw: 310_000, competitorTotalKrw: 256_900 });
    expect(p.priceKrw + p.shippingKrw).toBe(300_700);
    expect(p.basis).toBe('retail');
    expect(p.marginRate).toBeGreaterThan(0.05);
    // 정발가가 훨씬 낮으면 5% 에서 멈춘다
    const q = computeStorePrice(26_000, 'top', 'arcteryx', { krRetailKrw: 250_000, competitorTotalKrw: 200_000 });
    expect(q).toMatchObject({ marginRate: 0.05, basis: 'floor' });
  });

  it('합계가 배송비 구간 틈(250,000~289,000)에 들면 낮은 배송비로 받는다', () => {
    // CA$200 상의 15%: (192,000 + 9,500) ÷ 0.7837 = 257,114 → 257,200
    // 49,000 이면 판매가 208,200 (22만 아래라 49,000 구간이 아니다) → 227,200 + 30,000
    const p = computeStorePrice(20_000, 'top', 'arcteryx');
    expect(p).toMatchObject({ priceKrw: 227_200, shippingKrw: 30_000 });
  });

  it('코치 배송비는 판매가 구간에 맞는 값이다 — 20만 원대는 49,000', () => {
    // CA$218 가방 6%: (209,280 + 14,000) ÷ 0.8737 = 255,557 → 206,600 + 49,000
    const p = computeStorePrice(21_800, 'bag', 'coach');
    expect(p.shippingKrw).toBe(49_000);
    expect(p.priceKrw).toBeGreaterThan(200_000);
  });

  it('남는 순이익이 표시한 순마진과 같다', () => {
    for (const anchors of [{}, { krRetailKrw: 1_090_000 }, { competitorTotalKrw: 429_000 }]) {
      for (const [cad, cat] of [[90_000, 'outerwear'], [38_000, 'top'], [26_000, 'top']] as const) {
        const p = computeStorePrice(cad, cat, 'arcteryx', anchors);
        const total = p.priceKrw + p.shippingKrw;
        const net = (total * (1 - STORE_PRICING.feeRate) - p.costKrw - 9_500) / total;
        expect(net).toBeGreaterThanOrEqual(STORE_PRICING.anchored.arcteryx!.floor - 1e-9);
        expect(net).toBeCloseTo(p.marginRate, 3);
      }
    }
  });

  it('storeMargin 도 배송비 포함으로 재고, 목표는 바닥 5%', () => {
    const p = computeStorePrice(52_000, 'outerwear', 'arcteryx', { competitorTotalKrw: 648_000 });
    const m = storeMargin({ ...p, cadCents: 52_000, category: 'outerwear', brandSlug: 'arcteryx' });
    expect(m.rate).toBeCloseTo(p.marginRate, 3);
    expect(m.targetRate).toBe(0.05);
  });
});

describe('시세 상한 — 모든 브랜드 (2026-12-16)', () => {
  it('상품별 배송비 — 합계는 그대로 두고 판매가가 움직인다 (원더 퍼프, 2026-12-24)', () => {
    const at = (productSlug?: string) =>
      computeStorePrice(44_800, 'outerwear', 'lululemon', { competitorTotalKrw: 555_900, productSlug });
    const base = at();
    const over = at('lululemon-wunder-puff-oversized-jacket');
    const long = at('lululemon-wunder-puff-600-down-fill-long-jacket-women');
    expect(over.shippingKrw).toBe(49_000);
    expect(long.shippingKrw).toBe(99_000);
    for (const r of [over, long]) expect(r.priceKrw + r.shippingKrw).toBe(base.priceKrw + base.shippingKrw);
  });

  const net = (p: { priceKrw: number; shippingKrw: number; costKrw: number }, freight: number) => {
    const total = p.priceKrw + p.shippingKrw;
    return (total * (1 - STORE_PRICING.feeRate) - p.costKrw - freight) / total;
  };

  it('시세가 없으면 지금 가격 그대로다', () => {
    expect(computeStorePrice(44_800, 'outerwear', 'polo', {})).toMatchObject({ priceKrw: 515_900, basis: 'margin' });
  });

  it('정발가보다 비싸면 정발가 −3% 로 내린다 — 폴로 니트 정발 449,000', () => {
    // 기본 15%: 원가 34,000 × 9.6 = 326,400 ÷ 0.7837 = 416,500 + 25,000 = 441,500 (정발가 −3% 435,500 초과)
    const p = computeStorePrice(34_000, 'top', 'polo', { krRetailKrw: 449_000 });
    expect(p.priceKrw + p.shippingKrw).toBe(435_500);
    expect(p).toMatchObject({ priceKrw: 410_500, shippingKrw: 25_000, basis: 'retail' });
    expect(net(p, 9_500)).toBeCloseTo(p.marginRate, 3);
  });

  it('경쟁가 −1% 가 더 낮으면 그쪽이다 — 룰루레몬', () => {
    const p = computeStorePrice(14_800, 'top', 'lululemon', { krRetailKrw: 239_000, competitorTotalKrw: 200_000 });
    expect(p.priceKrw + p.shippingKrw).toBe(198_000);
    expect(p.basis).toBe('competitor');
  });

  it('내리다가 5% 아래로 가면 5% 에서 멈춘다 — 폴로 재킷 정발 899,000', () => {
    const p = computeStorePrice(85_000, 'outerwear', 'polo', { krRetailKrw: 899_000 });
    expect(p.basis).toBe('floor');
    expect(p.marginRate).toBe(0.05);
    expect(net(p, 9_500)).toBeGreaterThanOrEqual(0.05 - 1e-9);
    expect(p.priceKrw + p.shippingKrw).toBeGreaterThan(Math.floor((899_000 * 0.97) / 100) * 100);
  });

  it('시세가 더 비싸도 올리지 않는다', () => {
    expect(computeStorePrice(44_800, 'outerwear', 'polo', { krRetailKrw: 2_000_000 })).toMatchObject({ priceKrw: 515_900, basis: 'margin' });
  });

  it('캐나다구스 5% 구간처럼 이미 하한이면 그대로다 — 하한 가격이 더 비싸도 올리지 않는다', () => {
    const base = computeStorePrice(179_500, 'outerwear', 'canada-goose');
    const p = computeStorePrice(179_500, 'outerwear', 'canada-goose', { krRetailKrw: 1_500_000 });
    expect(p.priceKrw + p.shippingKrw).toBeLessThanOrEqual(base.priceKrw + base.shippingKrw);
    expect(p.basis).toBe('floor');
  });

  it('코치도 6% 에서 5% 까지만 내려간다', () => {
    const p = computeStorePrice(32_000, 'bag', 'coach', { krRetailKrw: 300_000 });
    expect(p.basis).toBe('floor');
    expect(net(p, 14_000)).toBeGreaterThanOrEqual(0.05 - 1e-9);
  });

  it('하한은 브랜드마다 5% — 목표 순마진도 같다', () => {
    for (const b of ['polo', 'lululemon', 'alo', 'tumi', 'nobis', 'coach', 'canada-goose', 'arcteryx']) {
      expect(targetMarginRate(b)).toBe(0.05);
      expect(STORE_PRICING.estimatedShipCostKrw[b]).toBeGreaterThan(0);
    }
  });
});
