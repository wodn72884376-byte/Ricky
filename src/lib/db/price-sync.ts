/**
 * 공식몰 가격이 바뀌면 판매가를 따라 바꾼다 — 순수 계산. 쓰기는 `scripts/load-stock.mjs` 가 한다.
 *
 * ## 왜 공식으로 새로 계산하지 않고 비율로 옮기는가
 * 판매가는 두 갈래로 정해져 왔다 — 엑셀 가격표(사람이 마진을 정한 값)와
 * `priceFromCad` 공식. 공식으로 다시 계산하면 엑셀 상품의 마진이 조용히 바뀐다.
 * 그래서 **지금 판매가가 원가 대비 몇 배인지를 그대로 두고** 원가만 바꾼다:
 *
 *   새 판매가 = ceil100( 지금 판매가 × 새 매입원가 / 지금 매입원가 )
 *   매입원가  = 공식몰가 × (1 + GST) + 배대지 핸들링     (src/lib/pricing 과 같은 정의)
 *
 * 환율이 분자·분모에서 지워지므로 환율 값이 없어도 계산된다.
 *
 * ## 무엇은 건드리지 않는가
 * - 선매입(`preheld`): 이미 산 물건이다. 공식몰가가 바뀌어도 우리 원가는 그대로다.
 * - 관측가가 없거나(수집 실패) 지금 원가와 같은 것.
 * - 기준 원가·판매가가 없는 것: 비율을 낼 수 없다. 지어내지 않고 건너뛴다.
 *
 * 판매가는 고객에게 통합 단일가로만 나간다 (CLAUDE.md 규칙 1). 금액은 전부 정수다 (규칙 2).
 */
import { ceilTo } from '../money';
import { DEFAULT_PRICING_CONFIG, type PricingConfig } from '../pricing';

export type PriceSyncRow = {
  variantId: string;
  listingId: string;
  stockType: 'preheld' | 'on_demand';
  /** 지금 DB 의 원가(공식몰가, CAD cent) */
  costCadCents: number | null;
  /** 지금 DB 의 판매가(원) */
  priceKrw: number | null;
  /** 이번에 공식몰에서 본 가격(CAD cent) */
  observedCadCents: number | null;
};

export type PriceChange = {
  variantId: string;
  listingId: string;
  type: 'price_up' | 'price_down';
  before: { cost_cad_cents: number; price_krw: number };
  after: { cost_cad_cents: number; price_krw: number };
};

function landedCents(cadCents: number, config: PricingConfig): number {
  return Math.round(cadCents * (1 + config.gstRate)) + config.handlingFeeCadCents;
}

export function planPriceSync(
  rows: readonly PriceSyncRow[],
  config: PricingConfig = DEFAULT_PRICING_CONFIG,
): { changes: PriceChange[]; skipped: { variantId: string; reason: string }[] } {
  const changes: PriceChange[] = [];
  const skipped: { variantId: string; reason: string }[] = [];

  for (const r of rows) {
    if (r.stockType !== 'on_demand') continue;
    const observed = r.observedCadCents;
    if (observed == null || observed <= 0 || observed === r.costCadCents) continue;
    if (r.costCadCents == null || r.costCadCents <= 0 || r.priceKrw == null || r.priceKrw <= 0) {
      skipped.push({ variantId: r.variantId, reason: '기준 원가·판매가가 없어 비율을 낼 수 없다' });
      continue;
    }

    // 정수 곱셈 후 한 번만 나눈다 — float 누적을 피한다 (규칙 2)
    const price = ceilTo(
      (r.priceKrw * landedCents(observed, config)) / landedCents(r.costCadCents, config),
      config.roundToKrw,
    );

    changes.push({
      variantId: r.variantId,
      listingId: r.listingId,
      type: observed > r.costCadCents ? 'price_up' : 'price_down',
      before: { cost_cad_cents: r.costCadCents, price_krw: r.priceKrw },
      after: { cost_cad_cents: observed, price_krw: price },
    });
  }
  return { changes, skipped };
}

/**
 * 한 variant 에 공식몰 페이지가 여럿 붙어 있으면(색상별 주소) 가장 최근에 본 값을 쓴다.
 */
export function latestObserved<T extends { variant_id: string; last_checked_at: string | null; current_price_cad_cents: number | null }>(
  listings: readonly T[],
): Map<string, T> {
  const out = new Map<string, T>();
  for (const l of listings) {
    if (l.current_price_cad_cents == null) continue;
    const prev = out.get(l.variant_id);
    if (!prev || (l.last_checked_at ?? '') > (prev.last_checked_at ?? '')) out.set(l.variant_id, l);
  }
  return out;
}
