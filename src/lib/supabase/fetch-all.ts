/**
 * PostgREST 는 한 번에 **최대 1,000행**만 돌려준다(Supabase 기본 `max_rows`).
 * `.limit(5000)` 을 걸어도 그 위로는 안 올라간다 — 오류 없이 조용히 잘린다.
 *
 * 실측(2026-11-16): 관리자 재고 화면이 활성 옵션 2,362개 중 SKU 순 앞 1,000개만 보여서
 * `5079MB-…`(캐나다구스) 뒤의 아크테릭스·코치·룰루레몬이 화면에 한 줄도 없었다.
 * 감시 현황(공식몰 연결 2,004개)과 옵션 내보내기도 같은 자리에서 잘리고 있었다.
 *
 * 그래서 1,000행씩 `range` 로 끝까지 받는다. 쪽을 나눠도 순서가 흔들리지 않게
 * 부르는 쪽이 **유일한 열로 정렬**해야 한다(`order('id')` 를 마지막에 더한다).
 */
export const PAGE_ROWS = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function fetchAll<T>(
  page: (from: number, to: number) => Page<T>,
  max = 50_000,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  for (let from = 0; from < max; from += PAGE_ROWS) {
    const { data, error } = await page(from, from + PAGE_ROWS - 1);
    if (error) return { data: out, error };
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE_ROWS) break;
  }
  return { data: out, error: null };
}
