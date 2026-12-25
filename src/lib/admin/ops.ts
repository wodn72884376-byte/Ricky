/**
 * 운영 화면(재고·매입·모니터링·리포트·설정)의 계산.
 *
 * UI 에서 숫자를 만들지 않는다 (CLAUDE.md 코드 컨벤션). 화면은 여기서 나온 값을 그리기만 한다.
 * 금액은 전부 정수다 — CAD 는 cent, KRW 는 원 (규칙 2).
 */

import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { STORE_PRICING, targetMarginRate } from '@/lib/pricing';
import { estimatedFreightCadCents } from './freight-estimate';

// ── 금액 입력 ────────────────────────────────────────────────────────────────

/**
 * 운영자가 적은 CAD 금액(`459.99`, `$1,299`, `12.5`)을 cent 정수로 바꾼다.
 *
 * `parseFloat(x) * 100` 을 쓰지 않는다 — `19.99 * 100 === 1998.9999999999998` 이다.
 * 문자열에서 정수부와 소수부를 따로 읽는다. 소수 셋째 자리부터는 받지 않는다(null).
 */
export function parseCadToCents(raw: string): number | null {
  const s = raw.trim().replace(/^CA\$|^\$/i, '');
  // 쉼표는 천 단위 자리에만 허용한다 — `12,` 나 `1,2` 를 12 로 읽지 않는다
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const dollars = Number(m[1].replace(/,/g, ''));
  const cents = m[2] ? Number(m[2].padEnd(2, '0')) : 0;
  const total = dollars * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

/** cent → 입력칸 기본값 (`45999` → `459.99`) */
export function centsToCadInput(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

// ── 매입 ─────────────────────────────────────────────────────────────────────

/**
 * 매입 한 건의 GST. **단가 × 수량에 매긴다**(영수증이 그렇게 찍힌다).
 * 알버타는 GST 5% 만 있고 PST 가 없다 (DESIGN.md §11). 1 cent 미만은 반올림 — 영수증 관행.
 */
export function purchaseGstCents(unitCostCents: number, qty: number, gstRate: number): number {
  return Math.round(unitCostCents * qty * gstRate);
}

/** 매입 한 건의 총액(cent) = 단가×수량 + GST + 배대지 수수료 */
export function purchaseTotalCents(p: {
  unit_cost_cad_cents: number;
  qty: number;
  gst_cad_cents: number;
  handling_fee_cad_cents: number;
}): number {
  return p.unit_cost_cad_cents * p.qty + p.gst_cad_cents + p.handling_fee_cad_cents;
}

// ── 공급처 모니터링 경보 · 판매 가능 판정 ─────────────────────────────────────

export type Freshness = 'fresh' | 'stale' | 'never' | 'failing';

/**
 * 공급처 리스팅 하나의 모니터링 상태 (경보용 — 결제를 막지 않는다, 2026-12-15 결정).
 *
 * - `failing` — 연속 실패가 경보 기준 이상.
 * - `never`   — 한 번도 성공하지 못했다.
 * - `stale`   — 마지막 성공이 모니터링 기준 시간(기본 6h)보다 오래됐다.
 * - `fresh`   — 기준 시간 안.
 */
export function listingFreshness(
  l: { last_success_at: string | null; fail_count: number },
  opts: { hours: number; maxFail: number; now?: Date },
): Freshness {
  if (l.fail_count >= opts.maxFail) return 'failing';
  if (!l.last_success_at) return 'never';
  const t = new Date(l.last_success_at).getTime();
  if (Number.isNaN(t)) return 'never';
  const now = (opts.now ?? new Date()).getTime();
  return now - t < opts.hours * 3_600_000 ? 'fresh' : 'stale';
}

/**
 * 수집 파이프라인이 **통째로** 멈췄는가.
 *
 * 리스팅 하나하나의 신선도와는 다른 질문이다. 실측(2026-10-06~09): 크롬 확장은 3시간마다
 * 9번 수집했는데 적재(`stock:all`)가 한 번도 안 돌아서 DB 가 사흘 동안 그대로였다.
 * 리스팅마다 '확인 만료'로 하나씩 쌓이기만 해서 원인이 한눈에 안 보였다.
 * 마지막 적재가 신선도 임계보다 오래됐으면 그게 원인이다.
 *
 * 경계는 `listingFreshness` 와 같다 — 정확히 임계 시각이면 아직 멈추지 않았다(`<=`).
 */
export function pipelineStalled(lastCheckedAt: string | null | undefined, opts: { hours: number; now?: Date }): boolean {
  if (!lastCheckedAt) return true;
  const t = new Date(lastCheckedAt).getTime();
  if (Number.isNaN(t)) return true;
  return (opts.now ?? new Date()).getTime() - t > opts.hours * 3_600_000;
}

/** 공식몰 표기가 "살 수 있음"인 상태. store_variants 뷰와 같은 목록 */
export const SELLABLE_AVAILABILITY = ['in_stock', 'low_stock'] as const;

export type Sellability = 'sellable' | 'sold_out' | 'unknown' | 'stale' | 'never' | 'unlisted';

/**
 * 주문매입 옵션 하나를 지금 팔 수 있는가 — **store_variants 뷰의 `purchasable` 과 같은 판정**.
 * 마지막 성공 확인이 재고 있음이고 판매 유효 기간(기본 48시간, 20261222000033) 안이면 판다.
 * 기간이 지났으면 `stale` — 마지막 표기가 재고 있음이어도 팔지 않는다.
 * 한 번도 확인되지 않았거나(`never`) 공식몰 미등록(`unlisted`)이면 팔지 않는다.
 */
export function supplierSellability(
  listing: { availability: string; last_success_at: string | null } | null,
  opts: { sellWindowHours: number; now?: Date },
): Sellability {
  if (!listing) return 'unlisted';
  const t = listing.last_success_at ? new Date(listing.last_success_at).getTime() : Number.NaN;
  if (Number.isNaN(t)) return 'never';
  if ((SELLABLE_AVAILABILITY as readonly string[]).includes(listing.availability)) {
    const now = (opts.now ?? new Date()).getTime();
    return now - t < opts.sellWindowHours * 3_600_000 ? 'sellable' : 'stale';
  }
  if (listing.availability === 'unknown') return 'unknown';
  return 'sold_out';
}

export type BrandMonitorSummary = {
  brand: string;
  total: number;
  fresh: number;
  stale: number;
  never: number;
  failing: number;
  /** 이 브랜드에서 가장 최근 성공 시각 (ISO). 없으면 null */
  lastSuccessAt: string | null;
};

/** 브랜드별 집계. 정렬: 문제(failing+stale+never)가 많은 브랜드가 위 */
export function summarizeByBrand(
  rows: { brand: string; last_success_at: string | null; fail_count: number }[],
  opts: { hours: number; maxFail: number; now?: Date },
): BrandMonitorSummary[] {
  const map = new Map<string, BrandMonitorSummary>();
  for (const r of rows) {
    const s = map.get(r.brand) ?? {
      brand: r.brand, total: 0, fresh: 0, stale: 0, never: 0, failing: 0, lastSuccessAt: null,
    };
    s.total += 1;
    s[listingFreshness(r, opts)] += 1;
    if (r.last_success_at && (!s.lastSuccessAt || r.last_success_at > s.lastSuccessAt)) {
      s.lastSuccessAt = r.last_success_at;
    }
    map.set(r.brand, s);
  }
  const trouble = (s: BrandMonitorSummary) => s.failing + s.stale + s.never;
  return [...map.values()].sort((a, b) => trouble(b) - trouble(a) || a.brand.localeCompare(b.brand));
}

export type ManualUrlGroup = {
  brand: string;
  product: string;
  productStatus: string;
  productUrl: string;
  variantCount: number;
  worstFreshness: Exclude<Freshness, 'fresh'>;
  maxFail: number;
  lastSuccessAt: string | null;
};

const FRESHNESS_SEVERITY: Record<Exclude<Freshness, 'fresh'>, number> = {
  failing: 0,
  never: 1,
  stale: 2,
};

function canonicalUrlKey(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

/**
 * 패시브 수집용 직접 열기 링크 목록 — 문제가 있는 리스팅을 상품 URL 단위로 1줄씩 묶는다.
 *
 * 옵션(색상×사이즈) 단위 표는 같은 상품 URL 이 수십 줄 반복돼 사람이 하나씩 열기 어렵다.
 * 판매 중(`active`) 상품을 먼저 두고, 그 안에서 연속 실패 → 확인 전 → 오래된 순으로 정렬한다.
 */
export function groupManualUrls(
  rows: {
    brand: string;
    product: string;
    productStatus: string;
    product_url: string;
    last_success_at: string | null;
    fail_count: number;
    freshness: Freshness;
  }[],
  opts: { activeOnly?: boolean } = {},
): ManualUrlGroup[] {
  const map = new Map<string, ManualUrlGroup>();
  for (const r of rows) {
    if (r.freshness === 'fresh') continue;
    if (opts.activeOnly && r.productStatus !== 'active') continue;
    const key = canonicalUrlKey(r.product_url);
    const cur = map.get(key);
    if (!cur) {
      map.set(key, {
        brand: r.brand,
        product: r.product,
        productStatus: r.productStatus,
        productUrl: r.product_url,
        variantCount: 1,
        worstFreshness: r.freshness,
        maxFail: r.fail_count,
        lastSuccessAt: r.last_success_at,
      });
      continue;
    }
    cur.variantCount += 1;
    if (r.productStatus === 'active') cur.productStatus = 'active';
    if (FRESHNESS_SEVERITY[r.freshness] < FRESHNESS_SEVERITY[cur.worstFreshness]) {
      cur.worstFreshness = r.freshness;
    }
    if (r.fail_count > cur.maxFail) cur.maxFail = r.fail_count;
    if (r.last_success_at && (!cur.lastSuccessAt || r.last_success_at > cur.lastSuccessAt)) {
      cur.lastSuccessAt = r.last_success_at;
    }
  }
  return [...map.values()].sort((a, b) => {
    const activeDiff = (a.productStatus === 'active' ? 0 : 1) - (b.productStatus === 'active' ? 0 : 1);
    if (activeDiff !== 0) return activeDiff;
    const sevDiff = FRESHNESS_SEVERITY[a.worstFreshness] - FRESHNESS_SEVERITY[b.worstFreshness];
    if (sevDiff !== 0) return sevDiff;
    const ta = a.lastSuccessAt ? new Date(a.lastSuccessAt).getTime() : 0;
    const tb = b.lastSuccessAt ? new Date(b.lastSuccessAt).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return a.brand.localeCompare(b.brand) || a.product.localeCompare(b.product);
  });
}

// ── 매출·마진 (규칙 7: 주문 시점 환율 스냅샷) ─────────────────────────────────

/** 매출로 세지 않는 상태 — 돈이 들어오지 않았거나 돌려줬다. Stripe 로 돌려준 주문은 아래에서 손실로 센다 */
export const NON_REVENUE_STATUSES = ['pending_payment', 'cancelled', 'refunded'] as const;

export type ReportOrder = {
  placed_at: string;
  status: string;
  total_krw: number;
  shipping_krw: number;
  /** 주문 시점 환율 스냅샷. 없으면 그 주문의 순이익은 계산하지 않는다 */
  fx_cad_krw: number | null;
  /** 주문 때 쓴 관세청 고시환율(USD). 운임 추정에서 일반통관(USD 150 초과)인지 가른다 */
  fx_usd_krw_customs?: number | null;
  /** 이 주문에 기록된 국제 운임 합계(CAD cent). 출고 전이거나 아직 적지 않았으면 null → 추정값을 쓴다 */
  freight_cad_cents: number | null;
  /** Stripe 가 CAD 로 정산한 총액·수수료(cent). 카드 결제가 아니거나 정산 전이면 null */
  settled_gross_cad_cents: number | null;
  stripe_fee_cad_cents: number | null;
  /** 환불 누적액 — 고객에게 돌려준 원화와, 그때 CAD 잔액에서 빠진 금액 */
  refunded_krw: number;
  refunded_cad_cents: number;
  /** 분쟁으로 CAD 잔액에서 빠진 순액(분쟁 수수료 포함) */
  dispute_loss_cad_cents: number;
  /** 이 주문에 연결된 매입. 단가는 GST 제외 — GST 는 환급받으므로 원가가 아니다 */
  purchases: { qty: number; unit_cost_cad_cents: number; handling_fee_cad_cents: number }[];
  items: {
    qty: number;
    unit_price_krw: number;
    cost_snapshot_cad_cents: number | null;
    /** 운임 추정과 목표 마진을 정한다 */
    brand_slug: string | null;
    category?: string | null;
  }[];
};

export type MonthReport = {
  /** `2026-09` (KST 기준) */
  month: string;
  /** 매출로 센 주문. 전액 환불은 refundedOrders 에 따로 센다 */
  orders: number;
  refundedOrders: number;
  /** 고객이 낸 돈(상품 + 배송비 − 할인)에서 환불액을 뺀 것 */
  revenueKrw: number;
  /** 순이익을 계산한 주문의 매출. 순마진율의 분모 */
  costedRevenueKrw: number;
  /** 판매 수수료 — 카드는 Stripe 가 실제로 뗀 비율, 정산값이 없으면 판매가 공식의 6.63% */
  feeKrw: number;
  /** 상품 원가 — 연결된 매입이 있으면 그 금액(GST 제외), 없으면 주문 때 원가 */
  costKrw: number;
  /** 국제 운임 — 기록이 없으면 LTC 요율 추정(`freight-estimate.ts`) */
  freightKrw: number;
  /** 고객에게 받은 배송비(환불한 비율만큼 뺀 것). 매출에 이미 들어 있다 — 운임과 견줘 보려고 따로 둔다 */
  shippingIncomeKrw: number;
  /** 환불할 때 환율 차이로 더(덜) 나간 돈 + 분쟁으로 빠진 돈 */
  lossKrw: number;
  /** 매출 − 수수료 − 원가 − 운임 − 손실 */
  netKrw: number;
  /** 판매가 공식의 목표 마진대로 팔았다면 남았을 순이익 */
  targetNetKrw: number;
  /** 원가나 환율이 빠져 순이익에서 제외된 주문 수 */
  uncostedOrders: number;
  /** 운임을 추정값으로 계산한 주문 수 */
  estimatedFreightOrders: number;
  /** 정산값도 시장환율 기록도 없어 판매가 공식의 환율(960)로 계산한 주문 수 */
  estimatedFxOrders: number;
};

/** KST 기준 `YYYY-MM`. 서버가 UTC라 그대로 자르면 9시 전 주문이 전달로 간다 */
export function kstMonth(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * 월별 매출·순이익. **환율은 주문에 저장된 값만 쓴다** — 오늘 환율로 지난달 마진을 다시
 * 계산하면 숫자가 매일 바뀐다(규칙 7). 카드 결제가 정산됐으면 그 결제의 실제 환율
 * (고객이 낸 원화 ÷ 정산된 CAD)이고, 아니면 주문 때 저장한 `fx_cad_krw` 다 (회계 재무 2026-12-23).
 *
 *   순이익 = (매출 − 환불) − 판매 수수료 − 원가 − 운임 − 환불·분쟁 손실
 *
 * 매출에 고객이 낸 배송비가 들어 있으므로 배송비에서 남긴 돈(받은 배송비 − 운임)도 순이익에 이미 있다.
 * 실제로 일어난 값이 있으면 그것을, 없으면 추정을 쓴다 — 운임은 LTC 요율, 나머지는 판매가 공식(`STORE_PRICING`).
 *
 * 전액 환불한 주문은 매출 0 이지만 사라지지 않는다 — 수수료는 돌려받지 못하고, 이미 산 상품값과
 * 운임도 나갔다. 매입을 연결했거나 운임을 적은 만큼만 센다(안 샀으면 원가도 없다).
 *
 * 원가나 환율이 빠진 주문은 매출에는 넣고 순이익에서는 **주문째** 뺀다 — 품목 일부만
 * 넣으면 수수료·운임을 어디까지 빼야 할지 정할 수 없다. 몇 건 빠졌는지 밝힌다. 최신 달이 위.
 */
export function monthlyReport(orders: ReportOrder[], cfg = STORE_PRICING): MonthReport[] {
  const map = new Map<string, MonthReport>();
  for (const o of orders) {
    // 상태만 환불·취소이고 Stripe 환불 기록이 없으면 매출도 손실도 확인할 수 없다 (대시보드가 따로 알린다)
    if (o.refunded_krw <= 0 && (NON_REVENUE_STATUSES as readonly string[]).includes(o.status)) continue;
    const fullyRefunded = o.refunded_krw > 0 && o.refunded_krw >= o.total_krw;
    const revenue = Math.max(0, o.total_krw - o.refunded_krw);

    const month = kstMonth(o.placed_at);
    const m = map.get(month) ?? {
      month, orders: 0, refundedOrders: 0, revenueKrw: 0, costedRevenueKrw: 0, feeKrw: 0, costKrw: 0,
      freightKrw: 0, shippingIncomeKrw: 0, lossKrw: 0, netKrw: 0, targetNetKrw: 0, uncostedOrders: 0, estimatedFreightOrders: 0, estimatedFxOrders: 0,
    };
    map.set(month, m);
    if (fullyRefunded) m.refundedOrders += 1;
    else m.orders += 1;
    m.revenueKrw += revenue;

    const orderQty = o.items.reduce((a, it) => a + it.qty, 0);
    const bought = o.purchases.reduce((a, p) => a + p.qty, 0);
    const boughtCents = o.purchases.reduce((a, p) => a + p.unit_cost_cad_cents * p.qty + p.handling_fee_cad_cents, 0);
    const hasSnapshot = o.items.length > 0 && o.items.every((it) => it.cost_snapshot_cad_cents != null);

    // cent × 수량을 먼저 정수로 모은 뒤 한 번만 환산한다 — 품목마다 반올림하면 오차가 쌓인다
    let costCents: number | null;
    if (fullyRefunded || (orderQty > 0 && bought >= orderQty)) costCents = boughtCents;
    else if (hasSnapshot) costCents = o.items.reduce((a, it) => a + (it.cost_snapshot_cad_cents! + Math.round(cfg.handlingCad * 100)) * it.qty, 0);
    else costCents = null;

    // 정산된 결제는 그 비율(고객이 낸 원화 ÷ 정산된 CAD)이 이 주문의 실제 환율이다. 정산 전이면 주문 때 저장한 환율
    const gross = o.settled_gross_cad_cents;
    const settled = gross != null && gross > 0;
    const fx = settled ? (o.total_krw * 100) / gross : o.fx_cad_krw;
    if (fx == null || costCents == null) {
      m.uncostedOrders += 1;
      continue;
    }
    if (!settled && fx === cfg.cadKrwRate) m.estimatedFxOrders += 1;
    const fromCad = (cents: number) => Math.round((cents * fx) / 100);
    const cost = fromCad(costCents);

    let freight: number;
    if (o.freight_cad_cents != null) freight = fromCad(o.freight_cad_cents);
    else if (fullyRefunded) freight = 0;
    else {
      m.estimatedFreightOrders += 1;
      const goodsKrw = o.items.reduce((a, it) => a + it.unit_price_krw * it.qty, 0);
      const formal = goodsKrw > 150 * (o.fx_usd_krw_customs ?? CUSTOMS_USD_KRW);
      freight = o.items.reduce((a, it) => {
        const cents = estimatedFreightCadCents(it.brand_slug, it.category ?? null, formal);
        // LTC 자료가 없는 품목(가방·액세서리)은 판매가 공식의 추정값
        return a + (cents != null ? fromCad(cents) : (cfg.estimatedShipCostKrw[it.brand_slug ?? ''] ?? 0)) * it.qty;
      }, 0);
    }

    const fee = settled && o.stripe_fee_cad_cents != null ? fromCad(o.stripe_fee_cad_cents) : Math.round(o.total_krw * cfg.feeRate);
    const refundFxLoss = o.refunded_cad_cents > 0 ? fromCad(o.refunded_cad_cents) - o.refunded_krw : 0;
    const loss = refundFxLoss + fromCad(o.dispute_loss_cad_cents);

    /*
     * 목표 순이익 — 판매가 공식의 하한(5%)을 (판매가 + 배송비)에 곱한다(targetMarginRate).
     * 모든 브랜드가 시세를 따르므로(2026-12-16) 시세에 맞춰 내린 상품도 이 아래로는 가지 않는다.
     * 배송비는 상품 금액 비율로 나눠 붙이고, 환불한 만큼 줄인다.
     */
    const goodsOf = (it: ReportOrder['items'][number]) => it.unit_price_krw * it.qty;
    const goods = o.items.reduce((a, it) => a + goodsOf(it), 0);
    let target = 0;
    for (const it of o.items) {
      const g = goodsOf(it);
      const share = goods > 0 ? (o.shipping_krw * g) / goods : 0;
      target += (g + share) * targetMarginRate(it.brand_slug ?? '', cfg);
    }
    if (o.total_krw > 0) target *= revenue / o.total_krw;

    m.costedRevenueKrw += revenue;
    m.feeKrw += fee;
    m.costKrw += cost;
    m.freightKrw += freight;
    m.shippingIncomeKrw += o.total_krw > 0 ? Math.round((o.shipping_krw * revenue) / o.total_krw) : 0;
    m.lossKrw += loss;
    m.netKrw += revenue - fee - cost - freight - loss;
    m.targetNetKrw += Math.round(target);
  }
  return [...map.values()].sort((a, b) => b.month.localeCompare(a.month));
}

// ── 분기 세금 집계 (GST) ─────────────────────────────────────────────────────

const EDMONTON_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', year: 'numeric', month: '2-digit', day: '2-digit' });

/** 캘거리 날짜 `YYYY-MM-DD`. 신고는 사업장 날짜로 한다 */
export function calgaryDate(iso: string): string {
  return EDMONTON_DATE.format(new Date(iso));
}

/** `2026-12-23` → `2026 Q4` */
export function quarterOf(date: string): string {
  return `${date.slice(0, 4)} Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
}

export type TaxQuarter = {
  quarter: string;
  /** 카드 매출 — Stripe 가 정산한 CAD 총액. 수수료를 빼기 전 */
  salesCadCents: number;
  salesCount: number;
  /** 그 분기에 환불한 CAD */
  refundsCadCents: number;
  /** 카드로 받았지만 정산 CAD 가 아직 없는 주문 — 매출에 빠져 있다 */
  unsettledCount: number;
  /** 매입 금액(GST·수수료 제외)과 낸 GST */
  purchasesCadCents: number;
  purchaseGstCadCents: number;
};

/**
 * 분기별 CAD 매출과 매입 GST. 스마트스토어 매출은 들어 있지 않다(CAD 환산 기준 미정).
 *
 * 매출·환불은 캘거리 날짜다. **매입일은 운영자가 고른 날짜 그대로** 쓴다 — 폼이 KST 정오로 저장하므로
 * 캘거리로 바꾸면 하루 앞당겨져 분기 첫날 매입이 전 분기로 간다.
 */
export function quarterlyTax(
  orders: { paid_at: string | null; is_card: boolean; settled_gross_cad_cents: number | null; refunded_at: string | null; refunded_cad_cents: number }[],
  purchases: { purchased_at: string; unit_cost_cad_cents: number; qty: number; gst_cad_cents: number }[],
): TaxQuarter[] {
  const map = new Map<string, TaxQuarter>();
  const at = (date: string) => {
    const quarter = quarterOf(date);
    const q = map.get(quarter) ?? { quarter, salesCadCents: 0, salesCount: 0, refundsCadCents: 0, unsettledCount: 0, purchasesCadCents: 0, purchaseGstCadCents: 0 };
    map.set(quarter, q);
    return q;
  };
  for (const o of orders) {
    if (!o.is_card) continue;
    if (o.paid_at) {
      const q = at(calgaryDate(o.paid_at));
      if (o.settled_gross_cad_cents == null) q.unsettledCount += 1;
      else {
        q.salesCount += 1;
        q.salesCadCents += o.settled_gross_cad_cents;
      }
    }
    if (o.refunded_at && o.refunded_cad_cents > 0) at(calgaryDate(o.refunded_at)).refundsCadCents += o.refunded_cad_cents;
  }
  for (const p of purchases) {
    const q = at(new Date(new Date(p.purchased_at).getTime() + 9 * 3_600_000).toISOString().slice(0, 10));
    q.purchasesCadCents += p.unit_cost_cad_cents * p.qty;
    q.purchaseGstCadCents += p.gst_cad_cents;
  }
  return [...map.values()].sort((a, b) => b.quarter.localeCompare(a.quarter));
}

/** 순마진율(0~1). 순이익을 계산한 매출이 0이면 null — 0%로 보이게 두지 않는다 */
export function netMarginRate(m: Pick<MonthReport, 'netKrw' | 'costedRevenueKrw'>): number | null {
  if (m.costedRevenueKrw <= 0) return null;
  return m.netKrw / m.costedRevenueKrw;
}

/** 목표 순마진율 — 같은 주문을 공식대로 팔았을 때. 분모가 같아 순마진율과 바로 비교된다 */
export function targetNetMarginRate(m: Pick<MonthReport, 'targetNetKrw' | 'costedRevenueKrw'>): number | null {
  if (m.costedRevenueKrw <= 0) return null;
  return m.targetNetKrw / m.costedRevenueKrw;
}

/** 월별 매입 지출(cent). 최신 달이 위 */
export function monthlyPurchaseSpend(
  rows: { purchased_at: string; unit_cost_cad_cents: number; qty: number; gst_cad_cents: number; handling_fee_cad_cents: number }[],
): { month: string; count: number; totalCents: number }[] {
  const map = new Map<string, { month: string; count: number; totalCents: number }>();
  for (const r of rows) {
    const month = kstMonth(r.purchased_at);
    const m = map.get(month) ?? { month, count: 0, totalCents: 0 };
    m.count += 1;
    m.totalCents += purchaseTotalCents(r);
    map.set(month, m);
  }
  return [...map.values()].sort((a, b) => b.month.localeCompare(a.month));
}

// ── 설정 (settings 테이블의 jsonb) ───────────────────────────────────────────

export type SettingField = { path: string; value: number | string | boolean };

/**
 * 중첩 JSON 을 `a.b.c` 경로의 잎 목록으로 편다. 폼 한 칸 = 잎 하나.
 * 배열은 펴지 않는다(지금 설정에 없다) — 만나면 그 값은 건너뛴다.
 */
export function flattenSetting(value: unknown, prefix = ''): SettingField[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
      return [{ path: prefix, value }];
    }
    return [];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    flattenSetting(v, prefix ? `${prefix}.${k}` : k),
  );
}

/**
 * 폼 입력을 원래 JSON 모양으로 되돌린다. **원래 값의 타입을 지킨다** —
 * 숫자였던 칸에 숫자가 아닌 것이 오면 거절한다. 경로가 원본에 없으면 무시한다
 * (폼을 조작해 새 키를 심을 수 없게).
 */
export function applySettingInput(
  original: unknown,
  input: Record<string, string>,
): { ok: true; value: unknown } | { ok: false; path: string } {
  const clone: unknown = structuredClone(original);
  for (const field of flattenSetting(original)) {
    if (!(field.path in input)) continue;
    const raw = input[field.path].trim();
    let next: number | string | boolean;
    if (typeof field.value === 'number') {
      if (raw === '' || !/^-?\d+(\.\d+)?$/.test(raw)) return { ok: false, path: field.path };
      next = Number(raw);
    } else if (typeof field.value === 'boolean') {
      next = raw === 'true' || raw === 'on';
    } else {
      next = raw;
    }
    const keys = field.path.split('.');
    let node = clone as Record<string, unknown>;
    for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
    node[keys[keys.length - 1]] = next;
  }
  return { ok: true, value: clone };
}

// ── 배송 ─────────────────────────────────────────────────────────────────────

/** 출고 후 `days` 일이 지나도 도착하지 않았는가. 출고 전이거나 도착했으면 false */
export function isShipmentLate(
  s: { shipped_at: string | null; delivered_at: string | null },
  days: number,
  now: Date = new Date(),
): boolean {
  if (s.delivered_at || !s.shipped_at) return false;
  const t = new Date(s.shipped_at).getTime();
  return !Number.isNaN(t) && now.getTime() - t > days * 86_400_000;
}
