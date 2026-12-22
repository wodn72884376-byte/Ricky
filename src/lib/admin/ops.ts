/**
 * 운영 화면(재고·매입·모니터링·리포트·설정)의 계산.
 *
 * UI 에서 숫자를 만들지 않는다 (CLAUDE.md 코드 컨벤션). 화면은 여기서 나온 값을 그리기만 한다.
 * 금액은 전부 정수다 — CAD 는 cent, KRW 는 원 (규칙 2).
 */

import { STORE_PRICING, targetMarginRate } from '@/lib/pricing';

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

/** 매출로 세지 않는 상태 — 돈이 들어오지 않았거나 돌려줬다 */
export const NON_REVENUE_STATUSES = ['pending_payment', 'cancelled', 'refunded'] as const;

export type ReportOrder = {
  placed_at: string;
  status: string;
  total_krw: number;
  shipping_krw: number;
  /** 주문 시점 시장환율 스냅샷. 없으면 그 주문의 순이익은 계산하지 않는다 */
  fx_cad_krw: number | null;
  /** 이 주문에 기록된 국제 운임 합계(CAD cent). 출고 전이거나 아직 적지 않았으면 null */
  freight_cad_cents: number | null;
  items: {
    qty: number;
    unit_price_krw: number;
    cost_snapshot_cad_cents: number | null;
    /** 목표 마진을 정한다 — 아우터 10% · 그 외 15% */
    category: string | null;
    /** 캐나다구스·코치는 배송비 포함 5% */
    brand_slug: string | null;
  }[];
};

export type MonthReport = {
  /** `2026-09` (KST 기준) */
  month: string;
  orders: number;
  /** 고객이 낸 돈 전부(상품 + 배송비 − 할인) */
  revenueKrw: number;
  /** 상품 매출(배송비 제외) */
  goodsKrw: number;
  /** 순이익을 계산한 주문(원가·환율이 다 있는 주문)의 매출. 순마진율의 분모 */
  costedRevenueKrw: number;
  /** 판매 수수료 (스마트스토어 6%, 배송비 포함 금액에 매긴다) */
  feeKrw: number;
  /** 상품 원가 + 배대지 수수료, 주문 시점 환율로 환산 */
  costKrw: number;
  /** 기록된 국제 운임, 주문 시점 환율로 환산 */
  freightKrw: number;
  /** 매출 − 수수료 − 원가 − 운임 */
  netKrw: number;
  /** 판매가 공식의 목표 마진대로 팔았다면 남았을 순이익 */
  targetNetKrw: number;
  /** 원가나 환율이 빠져 순이익에서 제외된 주문 수 */
  uncostedOrders: number;
  /** 순이익에 넣었지만 운임이 아직 기록되지 않은 주문 수 — 그만큼 순이익이 크게 잡힌다 */
  unfreightedOrders: number;
};

/** KST 기준 `YYYY-MM`. 서버가 UTC라 그대로 자르면 9시 전 주문이 전달로 간다 */
export function kstMonth(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * 월별 매출·순이익. **환율은 주문에 저장된 스냅샷만 쓴다** — 오늘 환율로 지난달 마진을 다시
 * 계산하면 숫자가 매일 바뀐다(규칙 7).
 *
 *   순이익 = 매출 − 판매 수수료 − (원가 + 배대지) × 주문 환율 − 운임 × 주문 환율
 *
 * 수수료율·배대지는 판매가 공식과 같은 값(`STORE_PRICING`)이다. 판매가는 그 값으로 정하고
 * 리포트는 다른 값으로 재면 두 숫자를 비교할 수 없다.
 *
 * 원가나 환율이 하나라도 빠진 주문은 매출에는 넣고 순이익에서는 **주문째** 뺀다 — 품목 일부만
 * 넣으면 수수료·운임을 어디까지 빼야 할지 정할 수 없다. 몇 건 빠졌는지 밝힌다. 최신 달이 위.
 */
export function monthlyReport(orders: ReportOrder[], cfg = STORE_PRICING): MonthReport[] {
  const map = new Map<string, MonthReport>();
  for (const o of orders) {
    if ((NON_REVENUE_STATUSES as readonly string[]).includes(o.status)) continue;
    const month = kstMonth(o.placed_at);
    const m = map.get(month) ?? {
      month, orders: 0, revenueKrw: 0, goodsKrw: 0, costedRevenueKrw: 0, feeKrw: 0, costKrw: 0,
      freightKrw: 0, netKrw: 0, targetNetKrw: 0, uncostedOrders: 0, unfreightedOrders: 0,
    };
    map.set(month, m);
    m.orders += 1;
    m.revenueKrw += o.total_krw;
    const goodsOf = (it: ReportOrder['items'][number]) => it.unit_price_krw * it.qty;
    const goods = o.items.reduce((a, it) => a + goodsOf(it), 0);
    m.goodsKrw += goods;

    const fx = o.fx_cad_krw;
    if (fx == null || o.items.length === 0 || o.items.some((it) => it.cost_snapshot_cad_cents == null)) {
      m.uncostedOrders += 1;
      continue;
    }

    // cent × 수량을 먼저 정수로 모은 뒤 한 번만 환산한다 — 품목마다 반올림하면 오차가 쌓인다
    const costCents = o.items.reduce(
      (a, it) => a + (it.cost_snapshot_cad_cents! + Math.round(cfg.handlingCad * 100)) * it.qty,
      0,
    );
    const cost = Math.round((costCents / 100) * fx);
    const fee = Math.round(o.total_krw * cfg.feeRate);
    let freight = 0;
    if (o.freight_cad_cents == null) m.unfreightedOrders += 1;
    else freight = Math.round((o.freight_cad_cents / 100) * fx);

    /*
     * 목표 순이익 — 판매가 공식의 하한(5%)을 (판매가 + 배송비)에 곱한다(targetMarginRate).
     * 모든 브랜드가 시세를 따르므로(2026-12-16) 시세에 맞춰 내린 상품도 이 아래로는 가지 않는다.
     * 배송비는 상품 금액 비율로 나눠 붙인다.
     */
    let target = 0;
    for (const it of o.items) {
      const g = goodsOf(it);
      const share = goods > 0 ? (o.shipping_krw * g) / goods : 0;
      target += (g + share) * targetMarginRate(it.brand_slug ?? '', cfg);
    }

    m.costedRevenueKrw += o.total_krw;
    m.feeKrw += fee;
    m.costKrw += cost;
    m.freightKrw += freight;
    m.netKrw += o.total_krw - fee - cost - freight;
    m.targetNetKrw += Math.round(target);
  }
  return [...map.values()].sort((a, b) => b.month.localeCompare(a.month));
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
