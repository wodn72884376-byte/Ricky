/**
 * 상품별 가격 리포트 — 관리자 「시세 › 가격 리포트」(/admin/market/report). 순수 함수.
 *
 * 한 상품 한 줄: 정발가 · 경쟁가 · 우리 판매가 · 순이익 · 무엇이 판매가를 정했나(가격 기준).
 * 회계 재무 요청(2026-12-16). 원가·마진은 관리자 전용이다 (CLAUDE.md 규칙 1).
 *
 * **가격 기준은 공식을 다시 돌려서 받는다.** 세일 중이면 판매가는 정가로 냈는데(basisCadCents)
 * cost_cad_cents 는 세일가라, 그것으로 다시 내면 33개 상품이 '공식가와 다름'으로 잘못 나왔다.
 * 그래서 공식몰 리스팅의 정가 기준 원가로 computeStorePrice 를 돌려 basis 를 받고,
 * 그 공식 판매가가 지금 판매가와 다르면 따로 표시한다(직접 정한 가격 · 아직 적재 전 등).
 * 순이익은 **지금 사는 값**(cost_cad_cents, 세일 중이면 세일가)으로 낸다 — 실제로 남는 돈이다.
 */
import { basisCadCents, competitorLowest, usableCompetitors, latestObserved, type CompetitorPriceRow } from '@/lib/db/price-sync';
import { computeStorePrice, storeMargin, type StorePrice } from '@/lib/pricing';

export type PriceBasis = StorePrice['basis'];

export const PRICE_BASIS_KO: Record<PriceBasis, string> = {
  margin: '기본 마진',
  retail: '정발가 상한',
  competitor: '경쟁가 상한',
  floor: '마진 하한',
};

/**
 * 가격 차이가 이상하게 큰 상품 — 사람이 판매처 페이지를 열어 볼 것 (운영자 요청 2026-12-24).
 * - low:     최저가가 우리보다 많이 싸다 — 다른 상품(아울렛·다른 모델·가품)이 섞였을 수 있다
 * - outlier: 우리는 이미 따라 내렸는데, 그 판매처만 다른 판매처들보다 유독 싸다 — 잘못 섞였으면 괜히 내린 것이다
 * - high:    우리가 최저가보다 많이 싸다 — 원가나 짝지은 상품이 틀렸을 수 있고, 맞다면 올릴 여지다
 */
export type PriceGap = 'low' | 'outlier' | 'high';
export const PRICE_GAP_KO: Record<PriceGap, string> = {
  low: '최저가가 너무 쌈',
  outlier: '한 곳만 유독 쌈',
  high: '우리가 너무 쌈',
};
/** 우리 합계와 최저 합계의 차이 */
export const GAP_RATE = 0.2;
/** 최저 합계가 나머지 판매처 중간값보다 이만큼 싸면 유독 싼 것으로 본다 — 나머지가 두 곳 이상일 때만 */
export const OUTLIER_RATE = 0.3;

function priceGap(total: number, basis: PriceBasis, sellers: number[]): PriceGap | null {
  const [low, ...rest] = [...sellers].sort((a, b) => a - b);
  if (!low) return null;
  if (total >= Math.round(low * (1 + GAP_RATE))) return 'low';
  if (total <= Math.round(low * (1 - GAP_RATE))) return 'high';
  const mid = rest.length >= 2 ? (rest[(rest.length - 1) >> 1]! + rest[rest.length >> 1]!) / 2 : null;
  return mid && low <= mid * (1 - OUTLIER_RATE) && (basis === 'competitor' || basis === 'floor') ? 'outlier' : null;
}

export type ReportListing = {
  variant_id: string;
  /** 꺼진 주소(active=false)·단종(discontinued)은 판매 근거가 아니다 — 대표가·기준 계산에서 뺀다 */
  active?: boolean | null;
  availability?: string | null;
  current_price_cad_cents: number | null;
  on_sale: boolean | null;
  list_price_cad_cents: number | null;
  last_checked_at: string | null;
};

export type ReportProductInput = {
  id: string;
  slug: string;
  name: string;
  status: string;
  category: string | null;
  brandSlug: string;
  brandName: string;
  krRetailKrw: number | null;
  shippingKrw: number | null;
  priceManual: boolean;
  variants: { id: string; active: boolean; priceKrw: number | null; costCadCents: number | null }[];
  listings: ReportListing[];
  competitors: (CompetitorPriceRow & { mall?: string; url?: string })[];
};

export type PriceReportRow = {
  id: string;
  slug: string;
  name: string;
  status: string;
  brandSlug: string;
  brandName: string;
  krRetailKrw: number | null;
  /** 확인된 · 30일 이내 · 관부가세 포함 제외 경쟁가 최저 합계 */
  competitorTotalKrw: number | null;
  /** 그 최저 합계를 낸 판매처. 주소가 없거나 웹 주소가 아니면 url 은 null */
  competitorLow: { mall: string; url: string | null; checkedAt: string } | null;
  competitorConfirmed: number;
  competitorAll: number;
  priceManual: boolean;
  /** 원가가 없어 계산 못 한 상품이면 아래는 null */
  priceKrw: number | null;
  shippingKrw: number | null;
  totalKrw: number | null;
  /** 합계 ÷ 정발가 − 1 */
  vsRetail: number | null;
  /** 합계 ÷ 경쟁가 최저 합계 − 1 */
  vsCompetitor: number | null;
  netKrw: number | null;
  marginRate: number | null;
  targetRate: number | null;
  basis: PriceBasis | null;
  /** 공식으로 낸 판매가 합계 — 지금 합계와 다르면 화면에 같이 보여 준다 */
  formulaTotalKrw: number | null;
  /** 가격 차이가 이상하게 크다 — 확인할 것. 아니면 null */
  gap: PriceGap | null;
  /** 정발가도 경쟁가도 없다 */
  noMarket: boolean;
  belowTarget: boolean;
  /** 공식몰 주소가 살아 있는 옵션이 없어 전체 옵션에서 대표가를 골랐다 */
  noLiveListing: boolean;
};

/** 가장 많은 옵션이 쓰는 값. 같으면 낮은 값 */
function mode(xs: number[]): number | null {
  const m = new Map<number, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  let best: [number, number] | null = null;
  for (const e of m) if (!best || e[1] > best[1] || (e[1] === best[1] && e[0] < best[0])) best = e;
  return best?.[0] ?? null;
}

export function priceReportRow(p: ReportProductInput, now = new Date()): PriceReportRow {
  const low = competitorLowest(p.competitors, now);
  const ct = low && low.price_krw + low.shipping_krw;
  const base = {
    id: p.id,
    slug: p.slug,
    name: p.name,
    status: p.status,
    brandSlug: p.brandSlug,
    brandName: p.brandName,
    krRetailKrw: p.krRetailKrw,
    competitorTotalKrw: ct,
    competitorLow: low && {
      mall: low.mall || '판매처',
      url: /^https?:\/\//.test(low.url ?? '') ? low.url! : null,
      checkedAt: low.checked_at,
    },
    competitorConfirmed: p.competitors.filter((c) => c.confirmed).length,
    competitorAll: p.competitors.length,
    priceManual: p.priceManual,
    noMarket: !p.krRetailKrw && !ct,
  };
  /*
   * 대표 옵션은 **공식몰 주소가 살아 있는 옵션**에서 고른다. 리스팅이 없거나(공식몰과 못 이은 색·사이즈)
   * 꺼졌거나 단종된 옵션은 판매가 연동이 다시 내지 않아 옛 공식 판매가가 남아 있다 — 팔 수도 없다.
   * 살아 있는 옵션이 하나도 없을 때만 전체에서 고른다 (회계 재무 점검 2026-12-16).
   */
  const live = p.listings.filter((l) => l.active !== false && l.availability !== 'discontinued');
  const liveIds = new Set(live.map((l) => l.variant_id));
  const pricedAll = p.variants.filter((v) => v.active && v.priceKrw != null && v.costCadCents != null);
  const pricedLive = pricedAll.filter((v) => liveIds.has(v.id));
  const priced = pricedLive.length ? pricedLive : pricedAll;
  const price = mode(priced.map((v) => v.priceKrw!));
  const v = priced.find((x) => x.priceKrw === price);
  if (price == null || !v) {
    return {
      ...base,
      priceKrw: null, shippingKrw: null, totalKrw: null, vsRetail: null, vsCompetitor: null,
      netKrw: null, marginRate: null, targetRate: null, basis: null, formulaTotalKrw: null, gap: null, belowTarget: false,
      noLiveListing: !pricedLive.length,
    };
  }

  const ship = p.shippingKrw ?? 0;
  const total = price + ship;
  const category = p.category ?? '';
  const m = storeMargin({ priceKrw: price, shippingKrw: ship, cadCents: v.costCadCents!, category, brandSlug: p.brandSlug });

  const listing = latestObserved(live.filter((l) => l.variant_id === v.id)).get(v.id);
  const basisCad =
    (listing &&
      basisCadCents({
        observedCadCents: listing.current_price_cad_cents,
        onSale: listing.on_sale === true,
        listCadCents: listing.list_price_cad_cents,
      })) ??
    v.costCadCents!;
  const formula = computeStorePrice(basisCad, category, p.brandSlug, { krRetailKrw: p.krRetailKrw, competitorTotalKrw: ct, productSlug: p.slug });

  return {
    ...base,
    priceKrw: price,
    shippingKrw: ship,
    totalKrw: total,
    vsRetail: p.krRetailKrw ? total / p.krRetailKrw - 1 : null,
    vsCompetitor: ct ? total / ct - 1 : null,
    netKrw: m.netKrw,
    marginRate: m.rate,
    targetRate: m.targetRate,
    basis: formula.basis,
    formulaTotalKrw: formula.priceKrw + formula.shippingKrw,
    gap: priceGap(total, formula.basis, usableCompetitors(p.competitors, now).map((c) => c.price_krw + c.shipping_krw)),
    belowTarget: m.rate < m.targetRate,
    noLiveListing: !pricedLive.length,
  };
}

export type ReportFilter = { brand?: string; basis?: PriceBasis | 'manual'; noMarket?: boolean; belowTarget?: boolean; gap?: boolean };

export function filterReport(rows: readonly PriceReportRow[], f: ReportFilter): PriceReportRow[] {
  return rows.filter(
    (r) =>
      (!f.brand || r.brandSlug === f.brand) &&
      (!f.basis || (f.basis === 'manual' ? r.priceManual : r.basis === f.basis)) &&
      (!f.noMarket || r.noMarket) &&
      (!f.gap || r.gap != null) &&
      (!f.belowTarget || r.belowTarget),
  );
}

/** 가격 차이가 큰 것부터 — 싼 쪽이든 비싼 쪽이든 */
export function sortByGap(rows: readonly PriceReportRow[]): PriceReportRow[] {
  return [...rows].sort((a, b) => Math.abs(b.vsCompetitor ?? 0) - Math.abs(a.vsCompetitor ?? 0) || a.name.localeCompare(b.name));
}

/** 정발가 대비 % — 비싼 것부터(정발가에 가까운 것이 위). 정발가가 없는 줄은 뒤로, 그 안에서는 브랜드·상품명 순 */
export function sortByVsRetail(rows: readonly PriceReportRow[], dir: 'desc' | 'asc' = 'desc'): PriceReportRow[] {
  const k = dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    if (a.vsRetail == null || b.vsRetail == null) {
      if (a.vsRetail != null) return -1;
      if (b.vsRetail != null) return 1;
      return a.brandName.localeCompare(b.brandName) || a.name.localeCompare(b.name);
    }
    return k * (a.vsRetail - b.vsRetail) || a.name.localeCompare(b.name);
  });
}
