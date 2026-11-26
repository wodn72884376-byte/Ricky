import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRICING_CONFIG,
  computeLandedCost,
  computeNetMargin,
  computeStorePrice,
  storeMargin,
  computeSalePrice,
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

describe('스마트스토어 판매가 — 환율 1,000원 고정 · GST 환급 · 수수료 6% 판매가 기준', () => {
  it('아우터는 순마진 10%: 원가 ÷ 0.84', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // CAD 900 + 6 = 906,000원 → ÷ 0.84 = 1,078,571.4 → 1,078,600
    expect(computeStorePrice(90_000, 'outerwear')).toEqual({ costKrw: 906_000, marginRate: 0.1, priceKrw: 1_078_600, shippingKrw: 79_000 });
  });

  it('상의·가방·소품은 순마진 15%: 원가 ÷ 0.79', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // CAD 128 + 6 = 134,000원 → ÷ 0.79 = 169,620.3 → 169,700
    expect(computeStorePrice(12_800, 'top').priceKrw).toBe(169_700);
    expect(computeStorePrice(12_800, 'bag').marginRate).toBe(0.15);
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

describe('배송비 포함 마진 — 캐나다구스·코치', () => {
  it('캐나다구스 180만 원 이상은 4%: Langford CAD 1,695', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // 원가 1,701,000 + 운임 23,000 = 1,724,000
    // 5%: ÷0.89 − 99,000 = 1,838,100 (180만 이상) → 4%: ÷0.90 − 99,000 = 1,816,555.6 → 1,816,600
    expect(computeStorePrice(169_500, 'outerwear', 'canada-goose')).toEqual({
      costKrw: 1_701_000, marginRate: 0.04, priceKrw: 1_816_600, shippingKrw: 99_000,
    });
  });

  it('캐나다구스 180만 원 아래는 5%: Garson Vest CAD 650', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    // (656,000 + 23,000) ÷ 0.89 − 99,000 = 663,921.3 → 664,000
    expect(computeStorePrice(65_000, 'outerwear', 'canada-goose')).toMatchObject({ marginRate: 0.05, priceKrw: 664_000, shippingKrw: 99_000 });
  });

  it('판매가 + 배송비 기준으로 순마진이 남는다', async () => {
    const { computeStorePrice, STORE_PRICING } = await import('@/lib/pricing');
    for (const [cad, brand] of [[65_000, 'canada-goose'], [169_500, 'canada-goose'], [32_000, 'coach']] as const) {
      const p = computeStorePrice(cad, 'outerwear', brand);
      const rev = p.priceKrw + p.shippingKrw;
      const net = (rev * (1 - STORE_PRICING.feeRate) - p.costKrw - STORE_PRICING.estimatedShipCostKrw[brand]!) / rev;
      expect(net).toBeGreaterThanOrEqual(p.marginRate - 1e-9);
      expect(net).toBeLessThan(p.marginRate + 0.002);
    }
  });

  it('코치 CAD 199 가방은 배송비 구간 바닥(200,100원)에 선다 — 그 아래면 배송비가 19,000원으로 떨어진다', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    expect(computeStorePrice(19_900, 'bag', 'coach')).toMatchObject({ priceKrw: 200_100, shippingKrw: 49_000 });
  });

  it('다른 브랜드 가방은 상품 마진 15% 그대로', async () => {
    const { computeStorePrice } = await import('@/lib/pricing');
    expect(computeStorePrice(19_900, 'bag', 'tumi')).toMatchObject({ marginRate: 0.15, priceKrw: 259_500, shippingKrw: 49_000 });
  });
});

describe('storeMargin — 관리자 목록의 순마진', () => {
  it('공식 판매가를 넣으면 목표 마진이 나온다 — 아우터 10%', () => {
    const p = computeStorePrice(44800, 'outerwear', 'arcteryx');
    const m = storeMargin({ priceKrw: p.priceKrw, shippingKrw: p.shippingKrw, cadCents: 44800, category: 'outerwear', brandSlug: 'arcteryx' });
    expect(m.costKrw).toBe(454000);
    expect(m.rate).toBeCloseTo(0.1, 3);
    expect(m.targetRate).toBe(0.1);
  });

  it('캐나다구스는 배송비·운임까지 넣고 5%', () => {
    const p = computeStorePrice(44800, 'outerwear', 'canada-goose');
    const m = storeMargin({ priceKrw: p.priceKrw, shippingKrw: p.shippingKrw, cadCents: 44800, category: 'outerwear', brandSlug: 'canada-goose' });
    expect(m.rate).toBeCloseTo(0.05, 3);
  });

  it('판매가를 원가 아래로 내리면 음수', () => {
    const m = storeMargin({ priceKrw: 400000, shippingKrw: 79000, cadCents: 44800, category: 'outerwear', brandSlug: 'arcteryx' });
    expect(m.netKrw).toBe(400000 * 0.94 - 454000);
    expect(m.rate).toBeLessThan(0);
  });
});
