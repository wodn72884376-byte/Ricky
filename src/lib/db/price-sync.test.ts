import { describe, expect, it } from 'vitest';
import { latestObserved, planPriceSync, type PriceSyncRow } from './price-sync';

const row = (over: Partial<PriceSyncRow> = {}): PriceSyncRow => ({
  variantId: 'v1',
  listingId: 'l1',
  stockType: 'on_demand',
  costCadCents: 44800,
  priceKrw: 622000,
  observedCadCents: 44800,
  ...over,
});

describe('planPriceSync', () => {
  it('아울렛 → 본몰 정상가 (Alpha SL 실측 CA$448 → CA$640): 마진 비율을 지킨 채 오른다', () => {
    const { changes } = planPriceSync([row({ observedCadCents: 64000 })]);
    expect(changes).toHaveLength(1);
    const c = changes[0]!;
    expect(c.type).toBe('price_up');
    expect(c.after.cost_cad_cents).toBe(64000);
    // 매입원가 470.40+6 → 672+6, 622,000 × 678/476.4 = 885,214.1 → 100원 올림
    expect(c.after.price_krw).toBe(885300);
    expect(c.after.price_krw % 100).toBe(0);
  });

  it('세일로 내리면 판매가도 내린다', () => {
    const { changes } = planPriceSync([row({ observedCadCents: 35840 })]);
    expect(changes[0]!.type).toBe('price_down');
    expect(changes[0]!.after.price_krw).toBeLessThan(622000);
  });

  it('같으면 아무것도 안 한다', () => {
    expect(planPriceSync([row()]).changes).toEqual([]);
  });

  it('선매입은 건드리지 않는다 — 이미 산 물건이다', () => {
    expect(planPriceSync([row({ stockType: 'preheld', observedCadCents: 64000 })]).changes).toEqual([]);
  });

  it('관측가가 없으면(수집 실패) 그대로 둔다', () => {
    expect(planPriceSync([row({ observedCadCents: null })]).changes).toEqual([]);
  });

  it('기준이 없으면 지어내지 않고 건너뛴다', () => {
    const r = planPriceSync([row({ priceKrw: null, observedCadCents: 64000 })]);
    expect(r.changes).toEqual([]);
    expect(r.skipped).toHaveLength(1);
  });

  it('올렸다 다시 원래 값으로 내리면 원래 판매가 근처로 돌아온다 (100원 올림 오차 안)', () => {
    const up = planPriceSync([row({ observedCadCents: 64000 })]).changes[0]!;
    const down = planPriceSync([
      row({ costCadCents: up.after.cost_cad_cents, priceKrw: up.after.price_krw, observedCadCents: 44800 }),
    ]).changes[0]!;
    expect(Math.abs(down.after.price_krw - 622000)).toBeLessThanOrEqual(200);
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
