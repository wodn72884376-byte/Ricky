import added from '../../scripts/new-products.json';

/**
 * 새로 등록한 상품 — 상품 카드의 NEW 표시와 '신상품순' 정렬.
 *
 * 카탈로그에는 입고일이 없다(모든 상품이 같은 날짜로 묶여 있었다). 그래서 등록일을
 * `scripts/new-products.json` 에 따로 둔다. 공식몰 URL 등록이 끝나면 감시 서비스가
 * 자동으로 적는다(scripts/intake-queue.mjs).
 *
 * NEW 는 **등록일로부터 30일**만 붙는다. 영원히 NEW 인 상품은 NEW 가 아니다 —
 * 목록이 쌓여도 사람이 지울 필요가 없게 날짜로 끈다.
 */
export const NEW_DAYS = 30;

const ADDED: Record<string, string> = Object.fromEntries(
  Object.entries(added as Record<string, unknown>).filter(
    (e): e is [string, string] => !e[0].startsWith('_') && typeof e[1] === 'string',
  ),
);

/** 등록일(`YYYY-MM-DD`). 목록에 없으면 null */
export function addedAtOf(slug: string): string | null {
  return ADDED[slug] ?? null;
}

/**
 * 등록일로부터 `days` 일 안인가. 날짜 문자열끼리 비교한다(KST 날짜 기준).
 * 미래 날짜(잘못 적은 값)는 NEW 로 보지 않는다.
 */
export function isNewSince(addedAt: string | null, today: string, days = NEW_DAYS): boolean {
  if (!addedAt || !/^\d{4}-\d{2}-\d{2}$/.test(addedAt)) return false;
  const diff = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${addedAt}T00:00:00Z`)) / 86_400_000;
  return diff >= 0 && diff < days;
}

/** KST 오늘 (`YYYY-MM-DD`). 서버는 UTC 로 돈다 */
export function kstToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
}

export function isNewProduct(slug: string, today: string = kstToday()): boolean {
  return isNewSince(addedAtOf(slug), today);
}
