/**
 * 재고 리포트(스크래핑 `재고-<tag>.json` / `.html`)를 `stock_reports` 행으로 바꾸는 순수 변환.
 *
 * `stock-load.ts` 와 같은 원칙 — 쓰기와 분리한다. 실제 upsert 는 `scripts/load-stock.mjs` 가 한다.
 *
 * html 은 스크래퍼가 만든 그대로 올린다. 여기서 만드는 건 관리자 화면 머리에 띄울 숫자뿐이다 —
 * 200KB 문서를 열기 전에 "이번 회차가 멀쩡한가"를 먼저 보여 주려는 것이다.
 *
 * **원가(CAD)가 들어 있다 — 관리자 전용이다** (CLAUDE.md 규칙 1).
 */

/** 스크래핑 `재고-*.json` 중 우리가 읽는 부분. */
export type StockSnapshot = {
  meta: { startedAt: string; tag: string; collector?: string; missing?: unknown[]; alerts?: string[] };
  results: { brand: string; error?: string | null; rows: { availability: string }[] }[];
  events: unknown[];
};

export type StockReportSummary = {
  /** 이번에 받은 상품 수 */
  products: number;
  /** 카탈로그 상품인데 수집이 실패한 수 */
  failed: number;
  /** 카탈로그에 있는데 주소가 없어 아예 열지 못한 상품 수 */
  missing: number;
  /** 색상×사이즈 칸 수와 재고 상태별 분포 */
  cells: number;
  inStock: number;
  lowStock: number;
  outOfStock: number;
  unknown: number;
  /** 직전 회차 대비 변화 건수 */
  events: number;
  /** 브랜드 급감 같은 경고 — 리포트 맨 위 빨간 배너와 같은 문장 */
  alerts: string[];
  /** 브랜드별 받은 상품 수 */
  brands: Record<string, number>;
  /** 이 회차를 수집한 컴퓨터 (스크래핑 COLLECTOR_NAME). 이름을 찍기 전 회차는 null */
  collector: string | null;
};

/** 관리자 화면이 남기는 회차 수. 회차당 ~200KB. */
export const KEEP_REPORTS = 30;

const TAG = /^재고-(\d{14})\.(json|html)$/;

/**
 * 가장 최근 회차의 표지. json 과 html 이 **둘 다** 있어야 한다 —
 * 수집 도중 죽어 한쪽만 남은 회차를 올리면 화면이 반쪽이 된다.
 */
export function latestReportTag(names: Iterable<string>): string | null {
  const seen = new Map<string, Set<string>>();
  for (const n of names) {
    const m = TAG.exec(n);
    if (!m) continue;
    const kinds = seen.get(m[1]!) ?? new Set<string>();
    kinds.add(m[2]!);
    seen.set(m[1]!, kinds);
  }
  const complete = [...seen].filter(([, k]) => k.has('json') && k.has('html')).map(([t]) => t);
  return complete.sort().at(-1) ?? null;
}

export function summarizeReport(snap: StockSnapshot): StockReportSummary {
  const ok = snap.results.filter((r) => !r.error);
  const rows = ok.flatMap((r) => r.rows);
  const count = (a: string) => rows.filter((r) => r.availability === a).length;
  const brands: Record<string, number> = {};
  for (const r of ok) brands[r.brand] = (brands[r.brand] ?? 0) + 1;
  return {
    products: ok.length,
    failed: snap.results.length - ok.length,
    missing: snap.meta.missing?.length ?? 0,
    cells: rows.length,
    inStock: count('in_stock'),
    lowStock: count('low_stock'),
    outOfStock: count('out_of_stock') + count('discontinued'),
    unknown: count('unknown'),
    events: snap.events.length,
    alerts: snap.meta.alerts ?? [],
    brands,
    collector: snap.meta.collector?.trim() || null,
  };
}

/** 남길 수보다 오래된 회차 표지 (최신이 앞에 오도록 정렬해 자른다). */
export function reportsToPrune(tags: string[], keep = KEEP_REPORTS): string[] {
  return [...tags].sort().reverse().slice(keep);
}
