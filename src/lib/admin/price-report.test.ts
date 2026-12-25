import { describe, expect, it } from 'vitest';
import { computeStorePrice } from '@/lib/pricing';
import { filterReport, priceReportRow, sortByGap, sortByVsRetail, type ReportProductInput } from './price-report';

const now = new Date('2026-12-16T00:00:00Z');

function product(over: Partial<ReportProductInput> = {}): ReportProductInput {
  return {
    id: 'p1',
    slug: 'beta-lt',
    name: 'Beta LT 자켓',
    status: 'active',
    category: 'outer',
    brandSlug: 'arcteryx',
    brandName: "Arc'teryx",
    krRetailKrw: null,
    shippingKrw: null,
    priceManual: false,
    variants: [],
    listings: [],
    competitors: [],
    ...over,
  };
}

/** 공식 그대로 낸 판매가를 가진 옵션 하나 */
function formulaVariant(cad: number, category = 'outer', brand = 'arcteryx', anchors = {}) {
  const f = computeStorePrice(cad, category, brand, anchors);
  return { priced: f, variant: { id: 'v1', active: true, priceKrw: f.priceKrw, costCadCents: cad } };
}

describe('priceReportRow', () => {
  it('판매가 공식을 다시 돌려 가격 기준을 받는다 — 시세가 없으면 기본 마진', () => {
    const { priced, variant } = formulaVariant(60000);
    const r = priceReportRow(product({ variants: [variant], shippingKrw: priced.shippingKrw }), now);
    expect(r.basis).toBe('margin');
    expect(r.formulaTotalKrw).toBe(r.totalKrw);
    expect(r.noMarket).toBe(true);
    expect(r.vsRetail).toBeNull();
  });

  it('정발가가 낮으면 정발가 상한, 정발가 대비 %는 합계 기준', () => {
    const anchors = { krRetailKrw: 720_000 };
    const { priced, variant } = formulaVariant(60000, 'outer', 'arcteryx', anchors);
    const r = priceReportRow(product({ krRetailKrw: 720_000, variants: [variant], shippingKrw: priced.shippingKrw }), now);
    expect(r.basis).toBe('retail');
    expect(r.vsRetail).toBeCloseTo(r.totalKrw! / 720_000 - 1);
    expect(r.noMarket).toBe(false);
  });

  it('경쟁가 최저를 낸 판매처와 주소를 같이 준다 — 확인 안 된 줄·오래된 줄은 빼고, 웹 주소가 아니면 링크 없음', () => {
    const c = (over: object) => ({
      price_krw: 500_000, shipping_krw: 50_000, tax_included: false, confirmed: true,
      checked_at: '2026-12-15T00:00:00Z', mall: '세레나마켓', url: 'https://smartstore.naver.com/main/products/1', ...over,
    });
    const at = (competitors: ReturnType<typeof c>[]) => priceReportRow(product({ competitors }), now);
    const r = at([
      c({}),
      c({ price_krw: 510_000, shipping_krw: 0, mall: '찰스월드', url: 'https://smartstore.naver.com/main/products/2' }),
      c({ price_krw: 1, confirmed: false, mall: '확인 전' }),
      c({ price_krw: 2, checked_at: '2026-10-01T00:00:00Z', mall: '오래된 곳' }),
    ]);
    expect(r.competitorTotalKrw).toBe(510_000);
    expect(r.competitorLow).toEqual({ mall: '찰스월드', url: 'https://smartstore.naver.com/main/products/2', checkedAt: '2026-12-15T00:00:00Z' });
    expect(at([c({ url: '' })]).competitorLow).toMatchObject({ mall: '세레나마켓', url: null });
    expect(at([c({ url: 'javascript:alert(1)' })]).competitorLow!.url).toBeNull();
    expect(at([]).competitorLow).toBeNull();
  });

  it('가격 차이가 이상하게 큰 상품을 가린다', () => {
    const at = (totals: number[], own: number, cost = 60000) =>
      priceReportRow(
        product({
          variants: [{ id: 'v1', active: true, priceKrw: own, costCadCents: cost }],
          shippingKrw: 0,
          competitors: totals.map((t) => ({ price_krw: t, shipping_krw: 0, tax_included: false, confirmed: true, checked_at: '2026-12-15T00:00:00Z' })),
        }),
        now,
      );
    expect(at([500_000], 600_000).gap).toBe('low'); // +20% 부터
    expect(at([501_000], 600_000).gap).toBeNull();
    expect(at([1_000_000], 800_000).gap).toBe('high'); // −20% 부터
    expect(at([1_000_000], 801_000).gap).toBeNull();
    // 따라 내렸는데 그 한 곳만 유독 싸다 — 나머지가 두 곳은 있어야 판단한다
    expect(at([600_000, 900_000, 950_000], 650_000).gap).toBe('outlier');
    expect(at([600_000, 900_000], 650_000).gap).toBeNull();
    expect(at([600_000, 700_000, 750_000], 650_000).gap).toBeNull();
    expect(at([], 600_000).gap).toBeNull();
    const rows = [at([501_000], 600_000), at([500_000], 700_000), at([1_000_000], 500_000)];
    expect(sortByGap(filterReport(rows, { gap: true })).map((r) => r.gap)).toEqual(['high', 'low']);
  });

  it('세일 중이면 원가가 세일가여도 정가로 기준을 낸다 — 공식과 같다고 나온다', () => {
    const { priced } = formulaVariant(60000);
    const variant = { id: 'v1', active: true, priceKrw: priced.priceKrw, costCadCents: 42000 };
    const r = priceReportRow(
      product({
        variants: [variant],
        shippingKrw: priced.shippingKrw,
        listings: [
          { variant_id: 'v1', current_price_cad_cents: 42000, on_sale: true, list_price_cad_cents: 60000, last_checked_at: '2026-12-15' },
        ],
      }),
      now,
    );
    expect(r.formulaTotalKrw).toBe(r.totalKrw);
    // 순이익은 지금 사는 값(세일가)으로 — 정가로 낸 공식 마진보다 크다
    expect(r.marginRate!).toBeGreaterThan(priced.marginRate);
  });

  it('대표 판매가는 가장 많은 옵션이 쓰는 값, 비활성 옵션은 빼고', () => {
    const v = (id: string, priceKrw: number, active = true) => ({ id, active, priceKrw, costCadCents: 50000 });
    const r = priceReportRow(product({ variants: [v('a', 500_000), v('b', 520_000), v('c', 520_000), v('d', 400_000, false), v('e', 400_000, false)] }), now);
    expect(r.priceKrw).toBe(520_000);
  });

  it('경쟁가는 확인된 · 30일 안 · 관부가세 별도만, 줄 수는 전부 센다', () => {
    const r = priceReportRow(
      product({
        competitors: [
          { price_krw: 700_000, shipping_krw: 0, tax_included: false, confirmed: true, checked_at: '2026-12-10' },
          { price_krw: 600_000, shipping_krw: 0, tax_included: false, confirmed: false, checked_at: '2026-12-10' },
          { price_krw: 650_000, shipping_krw: 0, tax_included: true, confirmed: true, checked_at: '2026-12-10' },
        ],
      }),
      now,
    );
    expect(r.competitorTotalKrw).toBe(700_000);
    expect(r.competitorConfirmed).toBe(2);
    expect(r.competitorAll).toBe(3);
  });

  it('대표 옵션은 공식몰 주소가 살아 있는 옵션에서 — 단종·꺼진·리스팅 없는 옵션의 옛 판매가는 무시', () => {
    const v = (id: string, priceKrw: number) => ({ id, active: true, priceKrw, costCadCents: 26000 });
    const l = (variant_id: string, over = {}) => ({
      variant_id, active: true, availability: 'in_stock', current_price_cad_cents: 26000, on_sale: false,
      list_price_cad_cents: null, last_checked_at: '2026-12-16', ...over,
    });
    const r = priceReportRow(
      product({
        variants: [v('live', 270_700), v('gone1', 336_800), v('gone2', 336_800), v('off', 336_800), v('none', 336_800)],
        listings: [l('live'), l('gone1', { availability: 'discontinued' }), l('gone2', { availability: 'discontinued' }), l('off', { active: false })],
      }),
      now,
    );
    expect(r.priceKrw).toBe(270_700);
    expect(r.noLiveListing).toBe(false);
    const none = priceReportRow(product({ variants: [v('none', 336_800)] }), now);
    expect(none.priceKrw).toBe(336_800);
    expect(none.noLiveListing).toBe(true);
  });

  it('원가가 없으면 계산하지 않는다 (지어내지 않는다)', () => {
    const r = priceReportRow(product({ variants: [{ id: 'v', active: true, priceKrw: 500_000, costCadCents: null }] }), now);
    expect(r.priceKrw).toBeNull();
    expect(r.basis).toBeNull();
    expect(r.belowTarget).toBe(false);
  });
});

describe('filterReport · sortByVsRetail', () => {
  const rows = [
    priceReportRow(product({ id: 'a', name: 'A', krRetailKrw: 1_000_000, variants: [{ id: 'v', active: true, priceKrw: 720_000, costCadCents: 50000 }] }), now),
    priceReportRow(product({ id: 'b', name: 'B', krRetailKrw: 1_000_000, variants: [{ id: 'v', active: true, priceKrw: 980_000, costCadCents: 50000 }] }), now),
    priceReportRow(product({ id: 'c', name: 'C', brandSlug: 'coach', priceManual: true, variants: [{ id: 'v', active: true, priceKrw: 300_000, costCadCents: 50000 }] }), now),
  ];

  it('정발가 대비 % 높은 것부터, 정발가 없는 줄은 뒤로', () => {
    expect(sortByVsRetail(rows).map((r) => r.id)).toEqual(['b', 'a', 'c']);
    expect(sortByVsRetail(rows, 'asc').map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('브랜드 · 직접 정함 · 시세 없음 · 목표 미달', () => {
    expect(filterReport(rows, { brand: 'coach' }).map((r) => r.id)).toEqual(['c']);
    expect(filterReport(rows, { basis: 'manual' }).map((r) => r.id)).toEqual(['c']);
    expect(filterReport(rows, { noMarket: true }).map((r) => r.id)).toEqual(['c']);
    expect(filterReport(rows, { belowTarget: true }).every((r) => r.belowTarget)).toBe(true);
  });
});
