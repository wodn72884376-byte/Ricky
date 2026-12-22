/**
 * 공식몰 색상 변화를 DB 에 반영하는 판단 (2026-12-22, 운영자 요청 "없는 색상 빠지고 추가된 색상 들어가고").
 *
 * 수집기(스크래핑 src/stock/colour-diff.ts)는 회차마다 두 가지를 보고만 한다.
 *   missing  페이지를 읽었는데 이 카탈로그 색상이 없었다
 *   fresh    페이지에 있는데 카탈로그 어느 색상에도 안 붙었다
 * 여기서 여러 회차를 모아 판단한다. scripts/load-stock.mjs 가 쓴다.
 *
 * ## 빠진 색상 → 단종은 느리게
 * 한 번 안 보였다고 단종으로 적지 않는다. 실측(2026-12-22): 폴로 같은 페이지가 2시간 간격으로
 * 4색 → 1색 → 1색 → 4색을 돌려줬다 — "2회 연속 없음" 규칙이면 파는 색상이 단종됐다.
 * 그래서 **마지막 성공 확인이 판매 유효 기간(48시간)보다 오래됐고, 그 뒤로 이 페이지를 3번 넘게 읽었는데
 * 한 번도 안 보였을 때만** 단종으로 적는다. 그 시점엔 이미 판매가 막혀 있으므로(20261222000033)
 * 단종은 판매를 닫는 게 아니라 관리자 화면에 이유를 남기는 일이다. 다시 보이면 적재 upsert 가 되살린다.
 *
 * ## 새 색상 → 후보로만
 * 카탈로그에 자동으로 넣지 않는다 — 20261222000034 머리말. 후보 표(colour_candidates)에 적는다.
 */

/** 한 페이지를 한 번 읽는 동안 생기는 시각 차이 (stock-retire.ts 와 같은 값) */
const SAME_READ_MS = 15 * 60_000;

export type MissingObservation = { slug: string; color: string; url: string; readAt: string };

export type ColourListing = {
  id: string;
  slug: string;
  color: string;
  product_url: string;
  last_success_at: string | null;
  availability: string;
};

/** 쿼리·해시를 뗀 페이지 열쇠 (스크래핑 link.ts urlKey 와 같은 규칙) */
export function pageKey(url: string): string | null {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`.toLowerCase().replace(/\/$/, '');
  } catch {
    return null;
  }
}

/** 색상 이름 비교용. 대소문자·공백·구분 기호 차이는 같은 색상으로 본다 */
export function colourKey(colour: string): string {
  return colour.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** 시각들을 '한 번 읽기' 단위로 묶어 센다 */
function distinctReads(times: number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  let n = 0;
  let start = -Infinity;
  for (const t of sorted) {
    if (t - start > SAME_READ_MS) {
      n += 1;
      start = t;
    }
  }
  return n;
}

export function goneColourListings(input: {
  active: readonly ColourListing[];
  missing: readonly MissingObservation[];
  now: Date;
  /** 이보다 오래 성공 확인이 없어야 한다 (판매 유효 기간과 같은 48시간) */
  staleHours?: number;
  /** 그 뒤로 이만큼 읽었는데 한 번도 안 보여야 한다 */
  minReads?: number;
}): { id: string; at: string }[] {
  const staleMs = (input.staleHours ?? 48) * 3_600_000;
  const minReads = input.minReads ?? 3;
  const now = input.now.getTime();

  const reads = new Map<string, number[]>();
  for (const m of input.missing) {
    const t = Date.parse(m.readAt);
    const page = pageKey(m.url);
    if (!Number.isFinite(t) || !page) continue;
    const k = `${m.slug}|${colourKey(m.color)}|${page}`;
    (reads.get(k) ?? reads.set(k, []).get(k)!).push(t);
  }

  const out: { id: string; at: string }[] = [];
  for (const l of input.active) {
    if (l.availability === 'discontinued') continue;
    const page = pageKey(l.product_url);
    if (!page) continue;
    const times = reads.get(`${l.slug}|${colourKey(l.color)}|${page}`);
    if (!times?.length) continue;
    const success = l.last_success_at ? Date.parse(l.last_success_at) : Number.NaN;
    if (Number.isFinite(success) && now - success < staleMs) continue;
    // 성공 확인 뒤의 읽기만 센다 — 그 전의 '없음' 은 이미 지난 일이다
    const after = Number.isFinite(success) ? times.filter((t) => t > success + SAME_READ_MS) : times;
    if (distinctReads(after) < minReads) continue;
    out.push({ id: l.id, at: new Date(Math.max(...after)).toISOString() });
  }
  return out;
}

export type FreshObservation = {
  slug: string;
  url: string;
  colour: string;
  sizes: string[];
  inStock: number;
  cadCents: number | null;
  listCadCents: number | null;
  onSale: boolean;
  readAt: string;
};

export type CandidateProduct = { id: string; slug: string; status: string; colours: readonly string[] };

export type CandidateRow = {
  product_id: string;
  colour: string;
  url: string;
  sizes: string[];
  in_stock: number;
  cad_cents: number | null;
  list_cad_cents: number | null;
  on_sale: boolean;
  last_seen_at: string;
};

/**
 * 새 색상 후보. 같은 (상품, 색상)은 가장 최근에 본 것 하나.
 * 카탈로그에 그 색상이 있으면(꺼 둔 옵션 포함) 후보가 아니다 — 꺼 둔 것은 사람이 내린 결정이다.
 * 보관(archived)한 상품은 보지 않는다.
 */
export function colourCandidates(fresh: readonly FreshObservation[], products: readonly CandidateProduct[]): CandidateRow[] {
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const latest = new Map<string, { p: CandidateProduct; f: FreshObservation }>();
  for (const f of fresh) {
    const p = bySlug.get(f.slug);
    if (!p || p.status === 'archived') continue;
    const ck = colourKey(f.colour);
    if (!ck || p.colours.some((c) => colourKey(c) === ck)) continue;
    const k = `${p.id}|${ck}`;
    const prev = latest.get(k);
    if (!prev || f.readAt > prev.f.readAt) latest.set(k, { p, f });
  }
  return [...latest.values()].map(({ p, f }) => ({
    product_id: p.id,
    colour: f.colour,
    url: f.url,
    sizes: f.sizes,
    in_stock: f.inStock,
    cad_cents: f.cadCents,
    list_cad_cents: f.listCadCents,
    on_sale: f.onSale,
    last_seen_at: f.readAt,
  }));
}
