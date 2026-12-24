import { centsToCadInput, parseCadToCents } from '@/lib/admin/ops';
import type { PurchaseSource } from '@/lib/supabase/types';

/** 매입 폼의 입력 규칙. 화면(주소로 채우기)과 서버 액션(저장)이 같은 규칙을 쓴다. */

export const PURCHASE_SOURCES: readonly PurchaseSource[] = ['official_online', 'official_store', 'outlet', 'other'];

const SKU = /^[A-Za-z0-9._-]{1,150}$/;
const QTY = /^[1-9]\d{0,3}$/;
const ORDER_NO = /^R\d{6}-[A-Z0-9]{6}$/;
const OFFICIAL_ORDER_NO = /^[A-Za-z0-9-]{3,40}$/;

export const isQty = (s: string) => QTY.test(s);
export const isOfficialOrderNo = (s: string) => OFFICIAL_ORDER_NO.test(s);

export type PurchasePrefill = {
  sku?: string;
  qty?: string;
  unit_cost?: string;
  source?: PurchaseSource;
  order_no?: string;
};

type Query = Record<string, string | string[] | undefined>;

const READ: { [K in keyof Required<PurchasePrefill>]: { label: string; read: (s: string) => PurchasePrefill[K] } } = {
  sku: { label: 'SKU', read: (s) => (SKU.test(s) ? s : undefined) },
  qty: { label: '수량', read: (s) => (QTY.test(s) ? s : undefined) },
  unit_cost: {
    label: '단가',
    read: (s) => {
      const cents = parseCadToCents(s);
      return cents ? centsToCadInput(cents) : undefined;
    },
  },
  source: { label: '매입처', read: (s) => PURCHASE_SOURCES.find((v) => v === s) },
  order_no: { label: '주문번호', read: (s) => (ORDER_NO.test(s.toUpperCase()) ? s.toUpperCase() : undefined) },
};

/**
 * `/admin/purchases?sku=…&qty=1&order_no=R…&unit_cost=459.99&source=official_online` 을 읽는다.
 *
 * `source` 는 아래 목록의 거르기 조건과 이름이 같다. SKU 나 주문번호가 주소에 있을 때만 채우기로 보고,
 * 아니면 null 이다. 형식이 틀린 값은 버리고 이름만 `dropped` 로 알린다 — 틀린 값으로 채우지 않는다.
 */
export function readPrefill(query: Query): { values: PurchasePrefill; dropped: string[] } | null {
  if (!query.sku && !query.order_no) return null;
  const values: PurchasePrefill = {};
  const dropped: string[] = [];
  for (const key of Object.keys(READ) as (keyof PurchasePrefill)[]) {
    const raw = query[key];
    if (raw === undefined || raw === '') continue;
    const value = typeof raw === 'string' ? READ[key].read(raw.trim()) : undefined;
    if (value === undefined) dropped.push(READ[key].label);
    else Object.assign(values, { [key]: value });
  }
  return { values, dropped };
}

const OFFICIAL_PREFIX = '공식몰 주문 ';

/** 공식몰 주문번호는 전용 컬럼이 없어 메모 맨 앞에 정해진 모양으로 둔다: `공식몰 주문 AX123 · 메모` */
export function composeNote(officialOrderNo: string, memo: string): string | null {
  const head = officialOrderNo ? `${OFFICIAL_PREFIX}${officialOrderNo}` : '';
  return [head, memo].filter(Boolean).join(' · ').slice(0, 500) || null;
}

export function officialOrderNoOf(note: string | null): string | null {
  return /^공식몰 주문 ([A-Za-z0-9-]{3,40})(?: · |$)/.exec(note ?? '')?.[1] ?? null;
}

export type RecordedPurchase = { qty: number; order_id: string | null; note: string | null };

/**
 * 저장 전에 사람이 다시 볼 것. 막지는 않는다 — 두 번에 나눠 사거나 다른 옵션으로 바꿔 사는 일이 있다.
 *
 * @param recorded 같은 옵션으로 이미 기록한 매입
 * @param orderedQty 연결한 주문에 든 이 옵션의 수량. 주문을 연결하지 않았으면 null
 */
export function purchaseWarnings(
  recorded: RecordedPurchase[],
  next: { qty: number; orderId: string | null; officialOrderNo: string },
  orderedQty: number | null,
): string[] {
  const out: string[] = [];
  const sum = (rows: RecordedPurchase[]) => rows.reduce((s, r) => s + r.qty, 0);

  const sameOrder = next.orderId ? recorded.filter((r) => r.order_id === next.orderId) : [];
  if (sameOrder.length) out.push(`이 주문의 같은 옵션을 이미 ${sum(sameOrder)}개 기록했습니다.`);

  const official = next.officialOrderNo.toUpperCase();
  const sameOfficial = official
    ? recorded.filter((r) => !sameOrder.includes(r) && officialOrderNoOf(r.note)?.toUpperCase() === official)
    : [];
  if (sameOfficial.length) out.push(`공식몰 주문 ${next.officialOrderNo} 의 같은 옵션을 이미 ${sum(sameOfficial)}개 기록했습니다.`);

  if (orderedQty === 0) out.push('이 주문에는 이 SKU가 없습니다.');
  else if (orderedQty !== null && !sameOrder.length && next.qty > orderedQty) {
    out.push(`주문 수량은 ${orderedQty}개인데 ${next.qty}개를 적었습니다.`);
  }
  return out;
}

/** `2027-01` → `2026-12` */
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
