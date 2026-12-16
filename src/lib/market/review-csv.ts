/**
 * 시세 검토표(CSV). 사장님이 엑셀로 열어 `반영` 칸을 고치고, 같은 파일로 DB 에 쓴다.
 *
 * - 쓸 때는 UTF-8 + BOM (엑셀이 한글을 깨뜨리지 않게).
 * - 읽을 때는 UTF-8 이 아니면 CP949 로 다시 읽는다 — 엑셀의 기본 "CSV(쉼표로 분리)" 저장이 CP949 다.
 */
import type { CompetitorRow, RetailRow } from './match.ts';

export const COLUMNS = ['종류', '반영', '상품', '근거', '판매처', '판매처 상품명', '판매가', '배송비', '합계', '현재 정발가', '관부가세', '링크', '수집일'] as const;
type Col = (typeof COLUMNS)[number];
export type ReviewRow = Record<Col, string>;

const cell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function reviewRows(retail: RetailRow[], competitors: CompetitorRow[]): ReviewRow[] {
  const day = (iso: string) => iso.slice(0, 10);
  const r: ReviewRow[] = retail.map((x) => ({
    종류: '정발가',
    반영: x.confident && x.proposedKrw !== x.product.krRetailKrw ? 'Y' : '',
    상품: x.product.slug,
    근거: `국내 ${x.sellers}곳 중 ${x.agree}곳 일치`,
    판매처: x.malls.join(' / '),
    '판매처 상품명': x.product.name,
    판매가: String(x.proposedKrw),
    배송비: '',
    합계: '',
    '현재 정발가': x.product.krRetailKrw === null ? '' : String(x.product.krRetailKrw),
    관부가세: '',
    링크: '',
    수집일: day(x.capturedAt),
  }));
  for (const c of competitors) {
    r.push({
      종류: '경쟁가',
      반영: c.confident ? 'Y' : '',
      상품: c.product.slug,
      근거: c.how,
      판매처: c.offer.mall ?? '',
      '판매처 상품명': c.offer.title,
      판매가: String(c.offer.priceKrw),
      배송비: c.offer.shippingKrw === null ? '' : String(c.offer.shippingKrw),
      합계: c.totalKrw === null ? '' : String(c.totalKrw),
      '현재 정발가': c.product.krRetailKrw === null ? '' : String(c.product.krRetailKrw),
      관부가세: c.offer.taxIncluded ? '포함' : '별도',
      링크: c.offer.url,
      수집일: day(c.offer.capturedAt),
    });
  }
  return r;
}

export function toCsv(rows: ReviewRow[]): string {
  const lines = [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(','))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('euc-kr').decode(bytes);
  }
}

/** RFC 4180 — 따옴표 안의 쉼표·줄바꿈을 지킨다. */
export function parseCsv(text: string): ReviewRow[] {
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    records.push(row);
  }
  const [header, ...body] = records.filter((r) => r.some((c) => c.trim()));
  if (!header) return [];
  const at = header.map((h) => h.trim());
  for (const c of ['종류', '반영', '상품', '판매가'] as const) {
    if (!at.includes(c)) throw new Error(`검토표에 "${c}" 열이 없습니다. 시세 가져오기로 만든 파일인지 확인해 주십시오.`);
  }
  return body.map((r) => Object.fromEntries(COLUMNS.map((c) => [c, (r[at.indexOf(c)] ?? '').trim()])) as ReviewRow);
}

const num = (s: string) => {
  const n = Number(s.replace(/[,\s원₩]/g, ''));
  return Number.isInteger(n) && n > 0 ? n : null;
};

export type RetailWrite = { slug: string; krRetailKrw: number };
export type CompetitorWrite = {
  slug: string;
  mall: string;
  title: string;
  url: string;
  priceKrw: number;
  shippingKrw: number;
  taxIncluded: boolean;
  checkedAt: string;
};

/** `반영` 이 Y 인 줄만 쓴다. 쓸 수 없는 줄은 이유와 함께 돌려준다. */
export function writesFromReview(rows: ReviewRow[]): { retail: RetailWrite[]; competitors: CompetitorWrite[]; skipped: string[] } {
  const retail: RetailWrite[] = [];
  const competitors: CompetitorWrite[] = [];
  const skipped: string[] = [];
  rows.forEach((r, i) => {
    if (!/^(y|yes|o|ㅇ|예|반영)$/i.test(r.반영)) return;
    const line = `${i + 2}행 ${r.상품 || '(상품 없음)'}`;
    const price = num(r.판매가);
    if (!r.상품) return void skipped.push(`${line}: 상품 칸이 비어 있습니다`);
    if (!price) return void skipped.push(`${line}: 판매가가 숫자가 아닙니다`);
    if (r.종류 === '정발가') return void retail.push({ slug: r.상품, krRetailKrw: price });
    if (r.종류 !== '경쟁가') return void skipped.push(`${line}: 종류가 "${r.종류}"입니다`);
    if (!r.판매처) return void skipped.push(`${line}: 판매처가 비어 있습니다`);
    const ship = r.배송비 === '' ? null : r.배송비.replace(/[,\s원₩]/g, '') === '0' ? 0 : num(r.배송비);
    if (ship === null) return void skipped.push(`${line}: 배송비를 모릅니다 — 합계를 비교할 수 없습니다`);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(r.수집일) ? r.수집일 : new Date().toISOString().slice(0, 10);
    competitors.push({
      slug: r.상품,
      mall: r.판매처,
      title: r['판매처 상품명'] || r.상품,
      url: r.링크,
      priceKrw: price,
      shippingKrw: ship,
      taxIncluded: r.관부가세 === '포함',
      checkedAt: `${day}T12:00:00Z`,
    });
  });
  return { retail, competitors, skipped };
}
