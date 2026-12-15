/**
 * 공식몰 가격에 맞춰 판매가를 정한다 — 순수 계산. 쓰기는 `scripts/load-stock.mjs` 가 한다.
 *
 * ## 공식으로 다시 계산한다 (2026-11-16 운영자 결정)
 *   새 판매가 = computeStorePrice(공식몰가, 카테고리, 브랜드)    (src/lib/pricing)
 *
 * 예전엔 "지금 판매가가 원가의 몇 배인지" 를 지킨 채 원가만 옮겼다. 엑셀 가격표에서 사람이
 * 정한 마진을 조용히 바꾸지 않으려던 것인데, 판매가를 전 상품 같은 공식으로 정하기로 하면서
 * 그 이유가 사라졌다. 비율로 옮기면 옛 공식의 마진이 영영 남는다.
 *
 * 그래서 **원가가 그대로여도** 공식이 말하는 판매가와 다르면 바꾼다 — 공식이 바뀐 뒤 첫 적재에서
 * 전 상품이 새 공식으로 옮겨 간다.
 *
 * ## 공식몰 세일은 반영하지 않는다 (2026-12-14 운영자 결정)
 * 공식몰이 할인 중이면(`on_sale` · 정가 `list_price_cad_cents` 가 할인가보다 높다)
 * **정가로** 판매가를 정한다. 할인가로 내렸다가 세일이 끝나면, 스마트스토어 가격을 고치기
 * 전에 들어온 주문은 정가로 사서 할인가로 판 셈이 된다. 원가(cost_cad_cents)도 정가로 둔다 —
 * 관리자 화면의 마진은 정가 기준 보수값이고, 세일 중에 사면 그만큼 더 남는다.
 * 세일 표기 없이 한 색상만 싼 경우는 정가를 모르므로 관측가를 쓴다(수집 리포트가 경고한다).
 *
 * ## 무엇은 건드리지 않는가
 * - 선매입(`preheld`): 이미 산 물건이다. 공식몰가가 바뀌어도 우리 원가는 그대로다.
 * - 관측가가 없는 것(수집 실패): 지어내지 않는다.
 * - 판매가를 사람이 정한 상품(`price_manual`): 판매가는 두고 원가만 공식몰가로 옮긴다.
 *
 * 판매가는 고객에게 통합 단일가로만 나간다 (CLAUDE.md 규칙 1). 금액은 전부 정수다 (규칙 2).
 */
import { computeStorePrice } from '../pricing';

export type PriceSyncRow = {
  variantId: string;
  listingId: string;
  stockType: 'preheld' | 'on_demand';
  /** 상품 카테고리 — 마진이 갈린다(아우터 10% · 그 외 15%) */
  category: string | null;
  /** 브랜드 슬러그 — 캐나다구스·코치는 카테고리와 상관없이 5% */
  brandSlug: string | null;
  /** 지금 DB 의 원가(공식몰가, CAD cent) */
  costCadCents: number | null;
  /** 지금 DB 의 판매가(원) */
  priceKrw: number | null;
  /** 이번에 공식몰에서 본 가격(CAD cent) — 세일 중이면 할인가 */
  observedCadCents: number | null;
  /** 공식몰 세일 여부 (supplier_listings.on_sale) */
  onSale?: boolean;
  /** 세일 중일 때의 정가(CAD cent) (supplier_listings.list_price_cad_cents) */
  listCadCents?: number | null;
  /** 관리자가 판매가를 직접 정한 상품(products.price_manual). 판매가는 두고 원가만 따라간다 */
  priceManual?: boolean;
};

export type PriceChange = {
  variantId: string;
  listingId: string;
  type: 'price_up' | 'price_down';
  before: { cost_cad_cents: number | null; price_krw: number | null };
  after: { cost_cad_cents: number; price_krw: number };
};

export function planPriceSync(
  rows: readonly PriceSyncRow[],
): { changes: PriceChange[]; skipped: { variantId: string; reason: string }[] } {
  const changes: PriceChange[] = [];
  const skipped: { variantId: string; reason: string }[] = [];

  for (const r of rows) {
    if (r.stockType !== 'on_demand') continue;
    const observed = basisCadCents(r);
    if (observed == null || observed <= 0) continue;

    // 사람이 정한 판매가는 그대로 둔다 — 공식으로 되돌리면 고친 의미가 없다 (20261116000022)
    const price =
      r.priceManual && r.priceKrw != null
        ? r.priceKrw
        : computeStorePrice(observed, r.category ?? '', r.brandSlug ?? '').priceKrw;
    if (observed === r.costCadCents && price === r.priceKrw) continue;

    const up =
      r.costCadCents != null && observed !== r.costCadCents
        ? observed > r.costCadCents
        : price > (r.priceKrw ?? 0);
    changes.push({
      variantId: r.variantId,
      listingId: r.listingId,
      type: up ? 'price_up' : 'price_down',
      before: { cost_cad_cents: r.costCadCents, price_krw: r.priceKrw },
      after: { cost_cad_cents: observed, price_krw: price },
    });
  }
  return { changes, skipped };
}

/** 판매가의 기준이 되는 공식몰가 — 세일 중이면 정가, 아니면 표시가 */
export function basisCadCents(r: Pick<PriceSyncRow, 'observedCadCents' | 'onSale' | 'listCadCents'>): number | null {
  const shown = r.observedCadCents;
  if (r.onSale && r.listCadCents != null && (shown == null || r.listCadCents > shown)) return r.listCadCents;
  return shown;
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
