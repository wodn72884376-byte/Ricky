import { describe, expect, it } from 'vitest';
import { latestObserved, planPriceSync, type PriceSyncRow } from './price-sync';

const row = (over: Partial<PriceSyncRow> = {}): PriceSyncRow => ({
  variantId: 'v1',
  listingId: 'l1',
  stockType: 'on_demand',
  category: 'outerwear',
  brandSlug: 'arcteryx',
  costCadCents: 44800,
  priceKrw: 540500, // computeStorePrice(44800, outerwear)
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
    // (640 + 6) × 1,000 ÷ 0.84 = 769,047.6 → 769,100
    expect(c.after.price_krw).toBe(769100);
  });

  it('공식몰 세일은 반영하지 않는다 — 정가로 판매가를 정한다 (2026-12-14)', () => {
    expect(planPriceSync([row({ observedCadCents: 35840, onSale: true, listCadCents: 44800 })]).changes).toEqual([]);
  });

  it('세일 중에 정가가 오르면 정가를 따라 올린다', () => {
    const { changes } = planPriceSync([row({ observedCadCents: 35840, onSale: true, listCadCents: 64000 })]);
    expect(changes[0]!.after).toEqual({ cost_cad_cents: 64000, price_krw: 769100 });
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
    expect(changes[0]!.after.price_krw).toBe(540500);
  });

  it('카테고리에 따라 마진이 다르다 — 상의는 15%', () => {
    const { changes } = planPriceSync([row({ category: 'top' })]);
    // (448 + 6) × 1,000 ÷ 0.79 = 574,683.5 → 574,700
    expect(changes[0]!.after.price_krw).toBe(574700);
  });

  it('캐나다구스는 배송비 포함 5% — 브랜드가 카테고리보다 먼저다', () => {
    const { changes } = planPriceSync([row({ brandSlug: 'canada-goose' })]);
    // (454,000 + 운임 23,000) ÷ 0.89 − 99,000 = 436,955.1 → 437,000
    expect(changes[0]!.after.price_krw).toBe(437000);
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
    expect(changes[0]!.after.price_krw).toBe(540500);
  });

  it('사람이 정한 판매가는 공식으로 되돌리지 않는다 (price_manual)', () => {
    expect(planPriceSync([row({ priceKrw: 499000, priceManual: true })]).changes).toEqual([]);
  });

  it('사람이 정한 판매가여도 원가는 공식몰가를 따라간다 — 판매가는 그대로', () => {
    const { changes } = planPriceSync([row({ priceKrw: 499000, priceManual: true, observedCadCents: 64000 })]);
    expect(changes[0]!.after).toEqual({ cost_cad_cents: 64000, price_krw: 499000 });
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
