import { describe, expect, it } from 'vitest';
import { holdUnpriced, latestObserved, planPriceSync, type PriceSyncRow } from './price-sync';

const row = (over: Partial<PriceSyncRow> = {}): PriceSyncRow => ({
  variantId: 'v1',
  listingId: 'l1',
  stockType: 'on_demand',
  category: 'outerwear',
  brandSlug: 'polo',
  costCadCents: 44800,
  priceKrw: 515900, // computeStorePrice(44800, outerwear, polo)
  observedCadCents: 44800,
  ...over,
});

describe('planPriceSync — 공식몰가로 판매가를 다시 계산한다', () => {
  it('아울렛 → 본몰 정상가 (Alpha SL 실측 CA$448 → CA$640)', () => {
    const { changes } = planPriceSync([row({ observedCadCents: 64000 })]);
    expect(changes).toHaveLength(1);
    const c = changes[0]!;
    expect(c.type).toBe('price_up');
    expect(c.after.cost_cad_cents).toBe(64000);
    // 640 × 960 ÷ 0.8337 = 736,955.8 → 737,000
    expect(c.after.price_krw).toBe(737000);
  });

  it('공식몰 세일은 반영하지 않는다 — 정가로 판매가를 정한다 (2026-12-14)', () => {
    expect(planPriceSync([row({ observedCadCents: 35840, onSale: true, listCadCents: 44800 })]).changes).toEqual([]);
  });

  it('세일 중에 정가가 오르면 정가를 따라 올린다', () => {
    const { changes } = planPriceSync([row({ observedCadCents: 35840, onSale: true, listCadCents: 64000 })]);
    expect(changes[0]!.after).toEqual({ cost_cad_cents: 64000, price_krw: 737000 });
  });

  it('세일 표기가 없으면 표시가를 쓴다 — 정가를 지어내지 않는다', () => {
    const { changes } = planPriceSync([row({ observedCadCents: 35840 })]);
    expect(changes[0]!.type).toBe('price_down');
    expect(changes[0]!.after.cost_cad_cents).toBe(35840);
  });

  it('원가가 같아도 옛 공식의 판매가면 새 공식으로 옮긴다', () => {
    const { changes } = planPriceSync([row({ priceKrw: 622000 })]);
    expect(changes).toHaveLength(1);
    expect(changes[0]!.type).toBe('price_down');
    expect(changes[0]!.after.price_krw).toBe(515900);
  });

  it('카테고리에 따라 마진이 다르다 — 상의는 15%', () => {
    const { changes } = planPriceSync([row({ category: 'top' })]);
    // 448 × 960 ÷ 0.7837 = 548,781.4 → 548,800
    expect(changes[0]!.after.price_krw).toBe(548800);
  });

  it('캐나다구스는 배송비 포함 6% — 브랜드가 카테고리보다 먼저다', () => {
    const { changes } = planPriceSync([row({ brandSlug: 'canada-goose' })]);
    // (430,080 + 운임 23,000) ÷ 0.8737 − 99,000 = 419,573.5 → 419,600
    expect(changes[0]!.after.price_krw).toBe(419600);
  });

  it('공식과 같으면 아무것도 안 한다', () => {
    expect(planPriceSync([row()]).changes).toEqual([]);
  });

  it('선매입은 건드리지 않는다 — 이미 산 물건이다', () => {
    expect(planPriceSync([row({ stockType: 'preheld', observedCadCents: 64000 })]).changes).toEqual([]);
  });

  it('관측가가 없으면(수집 실패) 그대로 둔다', () => {
    expect(planPriceSync([row({ observedCadCents: null })]).changes).toEqual([]);
  });

  it('판매가가 비어 있어도 공식으로 채운다', () => {
    const { changes } = planPriceSync([row({ priceKrw: null })]);
    expect(changes[0]!.after.price_krw).toBe(515900);
  });

  it('사람이 정한 판매가는 공식으로 되돌리지 않는다 (price_manual)', () => {
    expect(planPriceSync([row({ priceKrw: 499000, priceManual: true })]).changes).toEqual([]);
  });

  it('사람이 정한 판매가여도 원가는 공식몰가를 따라간다 — 판매가는 그대로', () => {
    const { changes } = planPriceSync([row({ priceKrw: 499000, priceManual: true, observedCadCents: 64000 })]);
    expect(changes[0]!.after).toEqual({ cost_cad_cents: 64000, price_krw: 499000 });
  });
});

describe('planPriceSync — 배송비·시세 (2026-12-15)', () => {
  const arc = (over: Partial<PriceSyncRow> = {}) =>
    row({ brandSlug: 'arcteryx', category: 'top', costCadCents: 38000, observedCadCents: 38000, priceKrw: 400000, productId: 'p1', productShippingKrw: 49000, ...over });

  it('시세를 넘겨받아 판매가를 맞춘다 — 경쟁 합계 400,000 이면 바닥 10%', () => {
    const r = planPriceSync([arc({ priceKrw: 488700, anchors: { krRetailKrw: 480_000, competitorTotalKrw: 400_000 } })]);
    expect(r.changes[0]!.after.price_krw).toBe(400000);
    expect(r.shipping).toEqual([]);
  });

  it('공식 배송비가 DB 와 다르면 상품 배송비를 고친다', () => {
    const r = planPriceSync([arc({ productShippingKrw: 79000, anchors: { competitorTotalKrw: 400_000 } })]);
    expect(r.shipping).toEqual([{ productId: 'p1', before: 79000, after: 49000 }]);
  });

  it('옵션마다 다르면 가장 많은 값', () => {
    const r = planPriceSync([
      arc({ variantId: 'a', productShippingKrw: null, observedCadCents: 90000, costCadCents: 90000 }), // 49,000 구간
      arc({ variantId: 'b', productShippingKrw: null, observedCadCents: 90000, costCadCents: 90000 }),
      arc({ variantId: 'c', productShippingKrw: null, observedCadCents: 20000, costCadCents: 20000 }), // 30,000 구간
    ]);
    expect(r.shipping).toEqual([{ productId: 'p1', before: null, after: 49000 }]);
  });

  it('사람이 정한 판매가면 배송비도 둔다', () => {
    expect(planPriceSync([arc({ productShippingKrw: 99000, priceManual: true })]).shipping).toEqual([]);
  });
});

describe('latestObserved', () => {
  it('variant 마다 가장 최근에 본 가격 있는 리스팅', () => {
    const m = latestObserved([
      { variant_id: 'a', last_checked_at: '2026-10-08T01:00:00Z', current_price_cad_cents: 100 },
      { variant_id: 'a', last_checked_at: '2026-10-09T01:00:00Z', current_price_cad_cents: 200 },
      { variant_id: 'a', last_checked_at: '2026-10-10T01:00:00Z', current_price_cad_cents: null },
    ]);
    expect(m.get('a')!.current_price_cad_cents).toBe(200);
  });
});

describe('holdUnpriced — 판매가를 못 쓴 옵션은 팔지 않는다', () => {
  const l = (variant_id: string, availability: string) => ({ variant_id, availability });
  it('재고 있음만 모름으로 바꾸고, 품절과 다른 옵션은 그대로 둔다', () => {
    const rows = [l('a', 'in_stock'), l('a', 'low_stock'), l('a', 'out_of_stock'), l('b', 'in_stock')];
    expect(holdUnpriced(rows, new Set(['a'])).map((r) => r.availability)).toEqual(['unknown', 'unknown', 'out_of_stock', 'in_stock']);
    expect(holdUnpriced(rows, new Set())).toEqual(rows);
  });
});
