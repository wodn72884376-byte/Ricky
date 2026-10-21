/**
 * 운영 화면(재고·매입·모니터링·리포트·설정)의 계산.
 *
 * UI 에서 숫자를 만들지 않는다 (CLAUDE.md 코드 컨벤션). 화면은 여기서 나온 값을 그리기만 한다.
 * 금액은 전부 정수다 — CAD 는 cent, KRW 는 원 (규칙 2).
 */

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

// ── 공급처 신선도 (규칙 6) ────────────────────────────────────────────────────

export type Freshness = 'fresh' | 'stale' | 'never' | 'failing';

/**
 * 공급처 리스팅 하나의 상태.
 *
 * - `failing` — 연속 실패가 경보 기준 이상. 마지막 성공값이 남아 있어도 **그 값으로 팔지 않는다**(규칙 6).
 *   그래서 신선해 보여도 failing 이 이긴다.
 * - `never`   — 한 번도 성공하지 못했다.
 * - `stale`   — 마지막 성공이 임계(기본 6h)보다 오래됐다. 결제가 막힌다.
 * - `fresh`   — 임계 안.
 *
 * 경계: 정확히 임계 시각이면 이미 stale 이다. store_variants 뷰가 `last_success_at > now() - hours` 로
 * 판정하므로 같은 기준이어야 한다 — 관리자 화면이 '확인됨'인데 스토어는 결제를 막는 일이 없게.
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
 * 주문매입 옵션 하나를 지금 팔 수 있는가 — **store_variants 뷰의 `purchasable` 과 같은 판정**(규칙 6).
 * 신선도가 먼저다: 확인이 오래됐으면 공식몰 표기가 무엇이든 팔지 않는다.
 * 연속 실패는 여기서 따로 보지 않는다(뷰도 보지 않는다). 화면이 실패 횟수를 옆에 병기한다.
 */
export function supplierSellability(
  listing: { availability: string; last_success_at: string | null } | null,
  opts: { hours: number; now?: Date },
): Sellability {
  if (!listing) return 'unlisted';
  const f = listingFreshness({ last_success_at: listing.last_success_at, fail_count: 0 }, { hours: opts.hours, maxFail: Infinity, now: opts.now });
  if (f === 'never') return 'never';
  if (f === 'stale') return 'stale';
  if ((SELLABLE_AVAILABILITY as readonly string[]).includes(listing.availability)) return 'sellable';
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

// ── 매출·마진 (규칙 7: 주문 시점 환율 스냅샷) ─────────────────────────────────

/** 매출로 세지 않는 상태 — 돈이 들어오지 않았거나 돌려줬다 */
export const NON_REVENUE_STATUSES = ['pending_payment', 'cancelled', 'refunded'] as const;

export type ReportOrder = {
  placed_at: string;
  status: string;
  total_krw: number;
  shipping_krw: number;
  /** 주문 시점 시장환율 스냅샷. 없으면 그 주문의 마진은 계산하지 않는다 */
  fx_cad_krw: number | null;
  items: { qty: number; unit_price_krw: number; cost_snapshot_cad_cents: number | null }[];
};

export type MonthReport = {
  /** `2026-09` (KST 기준) */
  month: string;
  orders: number;
  revenueKrw: number;
  /** 상품 매출(배송비 제외) */
  goodsKrw: number;
  /** 원가 환산액. 원가·환율이 다 있는 품목만 더한다 */
  costKrw: number;
  /** 원가를 알 수 있는 품목의 상품 매출. 마진율의 분모 */
  costedGoodsKrw: number;
  /** 원가나 환율이 빠져 마진에서 제외된 품목 수 */
  uncostedItems: number;
};

/** KST 기준 `YYYY-MM`. 서버가 UTC라 그대로 자르면 9시 전 주문이 전달로 간다 */
export function kstMonth(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * 월별 매출·마진. **환율은 주문에 저장된 스냅샷만 쓴다** — 오늘 환율로 지난달 마진을 다시
 * 계산하면 숫자가 매일 바뀐다(규칙 7). 스냅샷이 없는 주문은 매출에는 넣고 마진에서는 뺀다.
 * 최신 달이 위.
 */
export function monthlyReport(orders: ReportOrder[]): MonthReport[] {
  const map = new Map<string, MonthReport>();
  for (const o of orders) {
    if ((NON_REVENUE_STATUSES as readonly string[]).includes(o.status)) continue;
    const month = kstMonth(o.placed_at);
    const m = map.get(month) ?? {
      month, orders: 0, revenueKrw: 0, goodsKrw: 0, costKrw: 0, costedGoodsKrw: 0, uncostedItems: 0,
    };
    m.orders += 1;
    m.revenueKrw += o.total_krw;
    for (const it of o.items) {
      const goods = it.unit_price_krw * it.qty;
      m.goodsKrw += goods;
      if (it.cost_snapshot_cad_cents == null || o.fx_cad_krw == null) {
        m.uncostedItems += 1;
        continue;
      }
      // cent × 수량을 먼저 정수로 모은 뒤 한 번만 환산한다 — 품목마다 반올림하면 오차가 쌓인다
      m.costKrw += Math.round(((it.cost_snapshot_cad_cents * it.qty) / 100) * o.fx_cad_krw);
      m.costedGoodsKrw += goods;
    }
    map.set(month, m);
  }
  return [...map.values()].sort((a, b) => b.month.localeCompare(a.month));
}

/** 마진율(0~1). 원가를 아는 매출이 0이면 null — 0%로 보이게 두지 않는다 */
export function marginRate(m: Pick<MonthReport, 'costKrw' | 'costedGoodsKrw'>): number | null {
  if (m.costedGoodsKrw <= 0) return null;
  return (m.costedGoodsKrw - m.costKrw) / m.costedGoodsKrw;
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
