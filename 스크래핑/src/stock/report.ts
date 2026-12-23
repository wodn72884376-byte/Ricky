/**
 * 재고 리포트.
 *
 * 운영자가 보는 단위는 표 한 줄이 아니라 **색상 × 사이즈 매트릭스**다.
 * "어느 색 어느 사이즈가 비었나"를 한눈에 보려면 격자로 그려야 한다.
 */
import { BRANDS } from '../config/brands.ts';
import { EVENT_LABEL, sortEvents, type StockEvent } from './diff.ts';
import { compareSizes } from './normalize.ts';
import { summarize, unknownColours, type ProductStock, type StockRow } from './types.ts';

const cad = (c: number | null) => (c === null ? '—' : `CA$${(c / 100).toFixed(2)}`);

/** 재고 상태 → 격자 기호. 한 칸에 들어가야 하므로 문자 하나로 만든다. */
const MARK: Record<string, string> = {
  in_stock: '●',
  low_stock: '◐',
  out_of_stock: '○',
  discontinued: '✕',
  unknown: '?',
};

// ---------------------------------------------------------------------------
// CSV — variant 한 줄에 한 행. 엑셀에서 필터·피벗하기 위한 것.
// ---------------------------------------------------------------------------

const esc = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const CSV_COLUMNS: Array<[string, (r: StockRow) => unknown]> = [
  ['브랜드', (r) => BRANDS[r.brand].labelKo],
  ['상품명', (r) => r.productName],
  ['상품코드', (r) => r.productCode],
  ['SKU', (r) => r.sku],
  ['색상', (r) => r.colour],
  ['색상코드', (r) => r.colourCode],
  ['사이즈', (r) => r.size.label],
  ['사이즈_치수', (r) => r.size.code],
  ['사이즈_폭', (r) => r.size.width],
  ['사이즈_원문', (r) => r.size.declared],
  ['재고', (r) => r.availability],
  ['가격CAD', (r) => (r.priceCents === null ? '' : (r.priceCents / 100).toFixed(2))],
  ['정가CAD', (r) => (r.listPriceCents === null ? '' : (r.listPriceCents / 100).toFixed(2))],
  ['세일', (r) => (r.onSale ? 'Y' : '')],
  ['GTIN', (r) => r.gtin],
  ['확인시각', (r) => r.checkedAt],
  ['수집경로', (r) => r.source],
  ['URL', (r) => r.productUrl],
];

export function toStockCsv(rows: StockRow[]): string {
  const lines = [CSV_COLUMNS.map(([h]) => esc(h)).join(',')];
  for (const r of rows) lines.push(CSV_COLUMNS.map(([, get]) => esc(get(r))).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------------------
// 마크다운
// ---------------------------------------------------------------------------

/** 색상 × 사이즈 격자를 그린다. 사이즈가 없는 상품은 색상 목록으로 대신한다. */
function renderMatrix(rows: StockRow[]): string[] {
  const out: string[] = [];
  const sizes = [...new Set(rows.map((r) => r.size.label))].filter((s) => s !== '-').sort(compareSizes);
  const colours = [...new Set(rows.map((r) => r.colour ?? '(색상 없음)'))].sort();

  if (sizes.length === 0) {
    /*
     * 가방·지갑 — 사이즈 축이 없다.
     * 색상으로 묶으면 안 된다. Coach 는 같은 색상명("Brass/Black")을 가진
     * 서로 다른 스타일이 한 페이지에 섞여 있어(SKU·가격이 다름) 색상 기준으로
     * 접으면 variant 가 조용히 사라진다. SKU 한 줄씩 그대로 편다.
     */
    out.push('| 색상 | SKU | 재고 | 가격 |');
    out.push('|---|---|:--:|---:|');
    for (const r of rows) {
      out.push(
        `| ${r.colour ?? '(색상 없음)'} | \`${r.sku ?? '-'}\` | ${MARK[r.availability] ?? '?'} | ${cad(r.priceCents)} |`,
      );
    }
    return out;
  }

  out.push(`| 색상 \\ 사이즈 | ${sizes.join(' | ')} |`);
  out.push(`|---|${sizes.map(() => ':--:').join('|')}|`);

  for (const c of colours) {
    const mine = rows.filter((x) => (x.colour ?? '(색상 없음)') === c);

    /*
     * 사이즈 정보가 아예 없는 색상은 "미편성"이 아니라 "미확인"이다.
     * 랄프로렌은 선택된 색상의 사이즈만 싣는다 — 나머지를 미편성으로 그리면
     * 재고가 멀쩡한 색상이 "살 수 없음"으로 보인다.
     */
    const known = mine.some((x) => x.size.label !== '-');
    const cells = known
      ? sizes.map((s) => {
          const r = mine.find((x) => x.size.label === s);
          // 해당 조합이 애초에 편성되지 않은 경우와 품절은 다르다.
          return r ? (MARK[r.availability] ?? '?') : '·';
        })
      : sizes.map(() => '?');

    out.push(`| ${c} | ${cells.join(' | ')} |`);
  }
  return out;
}

/**
 * 한 상품의 재고를 그린다.
 *
 * (색상, 사이즈)가 variant 를 유일하게 지목하지 못하는 경우가 있다 —
 * Coach 는 스타일코드가 다른 관련 상품을 한 페이지에 묶어 두어서
 * 같은 "Black / 7 D" 가 스타일별로 재고가 다르게 두 줄 존재한다.
 * 그럴 때는 스타일코드로 먼저 갈라 매트릭스를 여러 개 그린다.
 * 하나로 뭉개면 한 쪽이 조용히 사라진다.
 */
function renderProduct(rows: StockRow[]): string[] {
  const cellKey = (r: StockRow) => `${r.colour ?? ''}|${r.size.label}`;
  const collides = new Set(rows.map(cellKey)).size !== rows.length;

  const styles = [...new Set(rows.map((r) => r.styleCode).filter((c): c is string => Boolean(c)))];
  if (!collides || styles.length <= 1) return renderMatrix(rows);

  const out: string[] = [];
  for (const style of styles.sort()) {
    const group = rows.filter((r) => r.styleCode === style);
    const prices = group.map((r) => r.priceCents).filter((x): x is number => x !== null);
    const price = prices.length ? cad(Math.min(...prices)) : '—';
    out.push(`**스타일 \`${style}\`** · ${price} · 재고 ${group.filter((r) => r.availability === 'in_stock').length}/${group.length}`);
    out.push('');
    out.push(...renderMatrix(group));
    out.push('');
  }
  return out;
}

export function renderStockReport(
  results: ProductStock[],
  events: StockEvent[],
  meta: { startedAt: string; durationMs: number; comparedWith: string | null; collector?: string },
): string {
  const out: string[] = [];
  const ok = results.filter((r) => !r.error);
  const failed = results.filter((r) => r.error);
  const allRows = ok.flatMap((r) => r.rows);
  const total = summarize(allRows);

  const date = albertaStamp(meta.startedAt);

  out.push('# 캐나다 공식몰 재고 조회');
  out.push('');
  out.push(`> ${meta.collector ? `수집 컴퓨터 ${meta.collector} · ` : ''}${date} · 소요 ${(meta.durationMs / 1000).toFixed(0)}초`);
  out.push(
    `> 상품 ${ok.length}건 · variant ${total.totalVariants}개 · 재고 ${total.inStock} / 품절 ${total.outOfStock}` +
      (failed.length ? ` · **수집 실패 ${failed.length}건**` : ''),
  );
  out.push('');
  out.push('기호: ● 재고 · ◐ 임박 · ○ 품절 · ✕ 단종 · **? 미확인** · · 미편성');
  out.push('');
  out.push(
    '`?` 는 그 색상의 사이즈별 재고를 못 받았다는 뜻이지 재고가 없다는 뜻이 아니다. ' +
      '사이트가 선택된 색상의 사이즈만 보여 주기 때문이며, 그 색상을 고른 뒤 재고수집을 누르면 채워진다.',
  );
  out.push('');

  // -------------------------------------------------------------------------
  if (events.length > 0) {
    out.push(`## 변화 (${meta.comparedWith ? `이전 스냅샷 ${meta.comparedWith} 대비` : '최초 실행'})`);
    out.push('');
    out.push('| 유형 | 브랜드 | 상품 | 색상 | 사이즈 | 변화 |');
    out.push('|---|---|---|---|:--:|---|');
    for (const e of sortEvents(events).slice(0, 60)) {
      const change =
        e.deltaCents !== undefined
          ? `${cad(Number(e.before))} → ${cad(Number(e.after))} (${e.deltaCents > 0 ? '+' : ''}${(e.deltaCents / 100).toFixed(2)})`
          : `${e.before ?? '—'} → ${e.after ?? '—'}`;
      out.push(
        `| ${EVENT_LABEL[e.type]} | ${BRANDS[e.brand].labelKo} | [${trim(e.productName, 34)}](${e.productUrl}) | ${e.colour ?? '—'} | ${e.size} | ${change} |`,
      );
    }
    if (events.length > 60) out.push(`\n_외 ${events.length - 60}건은 JSON 참고._`);
    out.push('');
  } else if (meta.comparedWith) {
    out.push('## 변화');
    out.push('');
    out.push(`_이전 스냅샷(${meta.comparedWith}) 대비 변화 없음._`);
    out.push('');
  }

  // -------------------------------------------------------------------------
  out.push('## 상품별 재고 매트릭스');
  out.push('');

  const byBrand = new Map<string, ProductStock[]>();
  for (const r of ok) {
    const list = byBrand.get(r.brand) ?? [];
    list.push(r);
    byBrand.set(r.brand, list);
  }

  for (const [brand, products] of byBrand) {
    out.push(`### ${BRANDS[brand as keyof typeof BRANDS].labelKo}`);
    out.push('');
    for (const p of products) {
      const s = summarize(p.rows);
      out.push(`#### [${p.productName}](${p.productUrl})`);
      out.push('');
      /*
       * 사이즈를 하나도 못 받은 색상은 "재고 있음"이 아니라 **모르는 것**이다.
       * 안 적으면 랄프로렌처럼 사이즈를 빼고 전부 InStock 으로 주는 사이트에서
       * 아무것도 모르는 상품이 만점으로 보인다 — 실측 사고(638616 "재고 15/15").
       */
      const unknown = unknownColours(p.rows);
      out.push(
        `\`${p.productCode ?? '-'}\` · ${priceLabel(p.rows)}` +
          ` · 색상 ${s.colours} × 사이즈 ${s.sizes || 1} · **재고 ${s.inStock}/${s.totalVariants}**` +
          (unknown > 0 ? ` · ⚠️ 사이즈 미확인 ${unknown}색` : ''),
      );
      out.push('');
      out.push(...renderProduct(p.rows));
      out.push('');
    }
  }

  // -------------------------------------------------------------------------
  if (failed.length > 0) {
    out.push('## 수집 실패');
    out.push('');
    out.push('**실패는 품절이 아니다.** 마지막 성공값으로 판매를 지속하면 안 된다 (PROJECT.md §6.3 5번).');
    out.push('');
    out.push('| 브랜드 | URL | 사유 |');
    out.push('|---|---|---|');
    for (const f of failed) {
      out.push(`| ${BRANDS[f.brand].labelKo} | ${f.productUrl} | ${f.error} |`);
    }
    out.push('');
  }

  out.push('---');
  out.push('');
  out.push(
    '재고는 이 시각 기준 스냅샷이다. 주문매입 상품 판매는 §6.5 신선도 게이트(기본 6시간)를 통과해야 한다.',
  );

  return out.join('\n');
}

/**
 * 가격 표시.
 * variant 마다 가격이 다르면 하나만 골라 보여 주는 건 거짓말이다 — 범위로 적는다.
 */
function priceLabel(rows: StockRow[]): string {
  const prices = rows.map((r) => r.priceCents).filter((p): p is number => p !== null);
  if (prices.length === 0) return '—';

  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const sale = rows.find((r) => r.onSale);

  if (min !== max) return `${cad(min)} ~ ${cad(max)}`;
  return sale ? `${cad(min)} _(세일, 정가 ${cad(sale.listPriceCents)})_` : cad(min);
}

function trim(s: string, n: number): string {
  const c = s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  return c.length > n ? `${c.slice(0, n - 1)}…` : c;
}


export type BrandDrop = { brand: string; before: number; after: number };

/**
 * 직전 회차보다 **상품 수가 절반 아래로 준 브랜드**.
 *
 * 실측 2026-10: 캐나다구스가 회차마다 20 → 9 → 1 → 0건으로 줄었는데 아무 경고가 없었다.
 * 수집 실패분이 리포트에서 사라지고 있었고, 남은 숫자만 보면 "그런가 보다"였다 —
 * 사장님이 로그인 화면을 직접 보고서야 알았다. 브랜드 하나가 통째로 빠지는 건
 * 상품이 줄어서가 아니라 수집이 막혀서인 경우가 거의 전부다.
 *
 * 상품은 (상품코드 또는 주소)로 센다. 작은 브랜드의 1~2건 증감은 흔하므로
 * 직전에 3건 이상 있었을 때만 본다.
 */
export function brandDrops(before: StockRow[], after: StockRow[]): BrandDrop[] {
  const count = (rows: StockRow[]) => {
    const m = new Map<string, Set<string>>();
    for (const r of rows) {
      const set = m.get(r.brand) ?? new Set<string>();
      set.add(r.productCode ?? r.productUrl.split(/[?#]/)[0]!);
      m.set(r.brand, set);
    }
    return new Map([...m].map(([b, s]) => [b, s.size]));
  };
  const was = count(before);
  const now = count(after);
  const out: BrandDrop[] = [];
  for (const [brand, n] of was) {
    const m = now.get(brand) ?? 0;
    if (n >= 3 && m * 2 < n) out.push({ brand, before: n, after: m });
  }
  return out.sort((a, b) => a.after / a.before - b.after / b.before);
}

/**
 * **품절이 한 건도 없는 브랜드**를 짚는다.
 *
 * 실측 2026-09-04: 캐나다구스 435행·폴로 439행이 전부 in_stock 으로 들어왔다.
 * 공식몰에서 품절인 사이즈까지 재고 있음으로 기록된 것이다 — 원인은 캐나다구스가
 * 품절을 `data-orderable="false"` 하나로만 말하는데 그걸 안 보고 있었던 것.
 *
 * 이런 고장은 **오류를 내지 않는다.** 수치가 멀쩡해 보이고, 없는 재고를 파는 쪽이라
 * 품절 오판보다 나쁘다. 사이즈를 여럿 가진 브랜드가 품절 0건이면 대개 판정이 깨진 것이다.
 */
export function allInStockBrands(
  rows: { brand: string; availability: string | null }[],
  minRows = 20,
): { brand: string; rows: number }[] {
  const tally = new Map<string, { rows: number; out: number }>();
  for (const r of rows) {
    const t = tally.get(r.brand) ?? { rows: 0, out: 0 };
    t.rows += 1;
    if (r.availability === 'out_of_stock' || r.availability === 'low_stock') t.out += 1;
    tally.set(r.brand, t);
  }
  return [...tally.entries()]
    .filter(([, t]) => t.rows >= minRows && t.out === 0)
    .map(([brand, t]) => ({ brand, rows: t.rows }))
    .sort((a, b) => b.rows - a.rows);
}

/**
 * 리포트 시각은 알버타 시간으로 적는다 (운영자 결정 2026-12-20).
 * UTC 로 적었더니 관리자 화면(한국 시간)과 9시간 어긋나 두 컴퓨터의 수집이 섞인 것으로 읽혔다.
 * 여름·겨울 시간이 바뀌므로 MST/MDT 를 붙인다. `2026-12-20 10:52 MST`.
 */
export function albertaStamp(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  /*
   * 시간대 데이터(ICU)에 기대지 않고 규칙으로 계산한다. 실측 2026-12-21: 노트북 Docker 의
   * Node 가 12월을 MDT(UTC-6)로 찍어 PC 리포트(MST)와 1시간 어긋났다.
   * 캐나다 서머타임: 3월 둘째 일요일 02:00 MST(09:00 UTC) ~ 11월 첫째 일요일 02:00 MDT(08:00 UTC).
   */
  const y = d.getUTCFullYear();
  const nthSunday = (month: number, n: number) => {
    const first = new Date(Date.UTC(y, month, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + (n - 1) * 7;
  };
  const dstStart = Date.UTC(y, 2, nthSunday(2, 2), 9);
  const dstEnd = Date.UTC(y, 10, nthSunday(10, 1), 8);
  const dst = d.getTime() >= dstStart && d.getTime() < dstEnd;
  const local = new Date(d.getTime() + (dst ? -6 : -7) * 3_600_000);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return (
    `${local.getUTCFullYear()}-${p2(local.getUTCMonth() + 1)}-${p2(local.getUTCDate())} ` +
    `${p2(local.getUTCHours())}:${p2(local.getUTCMinutes())} ${dst ? 'MDT' : 'MST'}`
  );
}
