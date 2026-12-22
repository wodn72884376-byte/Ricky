/**
 * 통합 재고 현황 — 컴퓨터마다 따로 만든 재고 리포트를 DB 한 곳에서 다시 본다 (운영자 요청 2026-12-22).
 *
 * 재고 리포트(`stock_reports`)는 **그 컴퓨터가 24시간 동안 모은 파일만으로** 만든 일지다.
 * 노트북이 룰루레몬에서 막히고 PC 가 읽었으면 노트북 리포트는 '수집 실패' 로, PC 리포트는
 * '수집' 으로 나온다. 둘 다 그 컴퓨터 입장에서는 맞지만 **최신 리포트 하나만 보면 틀린다.**
 *
 * 여기서는 리포트가 아니라 DB(supplier_listings)를 읽는다. 두 컴퓨터가 같은 칸을 읽었으면
 * 적재 단계에서 이미 더 최근 값이 남았다(load-stock: 더 오래된 관측은 건너뜀). 그래서
 * 칸마다 **가장 최근에 성공한 리스팅**이 곧 두 컴퓨터를 합친 값이다.
 *
 * 원가·판매가는 싣지 않는다 — 재고 상태와 확인 시각만 본다.
 */

export type CombinedListing = {
  brand: string;
  slug: string;
  product: string;
  productStatus: string;
  color: string | null;
  size: string | null;
  availability: string;
  last_checked_at: string | null;
  last_success_at: string | null;
  fail_count: number;
};

export type CombinedCell = {
  size: string;
  availability: string;
  /** 이 칸의 마지막 성공 확인 — 없으면 한 번도 못 읽었다 */
  successAt: string | null;
};

export type CombinedColour = { color: string; cells: CombinedCell[] };

export type CombinedProduct = {
  slug: string;
  name: string;
  status: string;
  colours: CombinedColour[];
  counts: AvailabilityCounts;
  /** 칸들 중 가장 최근/가장 오래된 성공 확인. 오래된 쪽이 "이 상품이 얼마나 낡았나" 다 */
  newest: string | null;
  oldest: string | null;
  /** 한 번도 못 읽은 칸 수 */
  never: number;
  /** 연속 실패 중인 칸 수 (fail_count ≥ maxFail) */
  failing: number;
};

export type CombinedBrand = {
  brand: string;
  products: CombinedProduct[];
  counts: AvailabilityCounts;
  newest: string | null;
  oldest: string | null;
  /** 기준 시간 안에 확인된 칸 / 전체 칸 */
  fresh: number;
  cells: number;
};

export type AvailabilityCounts = {
  in_stock: number;
  low_stock: number;
  out_of_stock: number;
  discontinued: number;
  unknown: number;
};

const emptyCounts = (): AvailabilityCounts => ({ in_stock: 0, low_stock: 0, out_of_stock: 0, discontinued: 0, unknown: 0 });

function addCount(c: AvailabilityCounts, availability: string) {
  const k = (availability in c ? availability : 'unknown') as keyof AvailabilityCounts;
  c[k] += 1;
}

const time = (iso: string | null) => {
  if (!iso) return Number.NaN;
  return new Date(iso).getTime();
};

const later = (a: string | null, b: string | null) => (Number.isNaN(time(a)) ? b : Number.isNaN(time(b)) ? a : time(a) >= time(b) ? a : b);
const earlier = (a: string | null, b: string | null) => (Number.isNaN(time(a)) ? b : Number.isNaN(time(b)) ? a : time(a) <= time(b) ? a : b);

/*
 * 사이즈 순서. 공식몰마다 척도가 달라(문자·숫자·나이·컵) 완전한 순서는 없다 —
 * 아는 문자 사이즈는 그 순서로, 숫자로 시작하면 숫자 순으로, 나머지는 이름 순으로 둔다.
 */
const LETTER = ['XXXS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL'];
export function sizeRank(label: string): [number, number, string] {
  const head = label.trim().toUpperCase().split(/[\s(/]/)[0] ?? '';
  const li = LETTER.indexOf(head);
  if (li >= 0) return [1, li, label];
  const n = Number.parseFloat(label);
  if (Number.isFinite(n)) return [0, n, label];
  return [2, 0, label];
}
export function compareSizeLabels(a: string, b: string): number {
  const x = sizeRank(a);
  const y = sizeRank(b);
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]);
}

/**
 * 리스팅을 브랜드 → 상품 → 색상 → 사이즈 칸으로 접는다.
 *
 * 한 칸(같은 상품·색상·사이즈)에 리스팅이 여럿이면(색상마다 페이지가 다른 브랜드) **가장 최근에
 * 성공한 것**을 쓴다. 판매가 연동(price-sync)이 쓰는 규칙과 같다.
 */
export function buildCombined(
  listings: readonly CombinedListing[],
  opts: { hours: number; maxFail: number; now?: Date },
): CombinedBrand[] {
  const now = (opts.now ?? new Date()).getTime();
  const freshMs = opts.hours * 3_600_000;

  type Cell = CombinedCell & { failing: boolean };
  const byProduct = new Map<string, { brand: string; name: string; status: string; cells: Map<string, Cell> }>();

  for (const l of listings) {
    const key = `${l.color ?? ''}\u0000${l.size ?? ''}`;
    const p = byProduct.get(l.slug) ?? { brand: l.brand, name: l.product, status: l.productStatus, cells: new Map<string, Cell>() };
    byProduct.set(l.slug, p);
    const prev = p.cells.get(key);
    const cand: Cell = {
      size: l.size ?? '—',
      availability: l.last_success_at ? l.availability : 'unknown',
      successAt: l.last_success_at,
      failing: l.fail_count >= opts.maxFail,
    };
    if (!prev) p.cells.set(key, cand);
    else if (time(cand.successAt) > time(prev.successAt) || (!prev.successAt && cand.successAt)) p.cells.set(key, cand);
    // 둘 다 못 읽었으면 하나라도 실패가 아니면 실패로 세지 않는다
    else if (!prev.successAt && !cand.successAt) prev.failing = prev.failing && cand.failing;
  }

  const brands = new Map<string, CombinedBrand>();
  for (const [slug, p] of byProduct) {
    const colourMap = new Map<string, CombinedCell[]>();
    const counts = emptyCounts();
    let newest: string | null = null;
    let oldest: string | null = null;
    let never = 0;
    let failing = 0;
    for (const [key, c] of p.cells) {
      const color = key.split('\u0000')[0] || '—';
      const list = colourMap.get(color) ?? [];
      list.push({ size: c.size, availability: c.availability, successAt: c.successAt });
      colourMap.set(color, list);
      addCount(counts, c.availability);
      if (c.successAt) {
        newest = later(newest, c.successAt);
        oldest = earlier(oldest, c.successAt);
      } else never += 1;
      if (c.failing) failing += 1;
    }
    const colours = [...colourMap]
      .map(([color, cells]) => ({ color, cells: cells.sort((a, b) => compareSizeLabels(a.size, b.size)) }))
      .sort((a, b) => a.color.localeCompare(b.color));
    const product: CombinedProduct = { slug, name: p.name, status: p.status, colours, counts, newest, oldest, never, failing };

    const b = brands.get(p.brand) ?? { brand: p.brand, products: [], counts: emptyCounts(), newest: null, oldest: null, fresh: 0, cells: 0 };
    brands.set(p.brand, b);
    b.products.push(product);
    for (const k of Object.keys(counts) as (keyof AvailabilityCounts)[]) b.counts[k] += counts[k];
    b.newest = later(b.newest, newest);
    b.oldest = earlier(b.oldest, oldest);
    for (const cells of colourMap.values()) {
      for (const c of cells) {
        b.cells += 1;
        if (c.successAt && now - time(c.successAt) < freshMs) b.fresh += 1;
      }
    }
  }

  for (const b of brands.values()) {
    // 오래 못 읽은 상품이 위로 — 손볼 것이 먼저 보이게
    b.products.sort((x, y) => (time(x.oldest) || 0) - (time(y.oldest) || 0) || x.name.localeCompare(y.name));
  }
  return [...brands.values()].sort((a, b) => a.brand.localeCompare(b.brand));
}
