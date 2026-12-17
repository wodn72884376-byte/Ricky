import 'server-only';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { hasSupabaseEnv, publicEnv } from '@/lib/env';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { buildStockIndex, type StockIndex, type StockStatusRow } from './stock-visibility';

/**
 * 목록 화면이 쓰는 공식몰 재고 색인. `store_stock_status` 뷰를 anon 키로 읽는다 —
 * 가격·원가가 없는 뷰라 고객 롤로 읽어도 된다 (CLAUDE.md 규칙 1).
 *
 * 쿠키를 쓰지 않는다. 고객마다 다른 값이 아니므로 5분 캐시를 모든 요청이 나눠 쓴다.
 * 수집은 2시간 간격이라 5분 늦는 것은 문제가 아니다.
 *
 * 못 읽으면 `null` — 화면은 아무것도 거르지 않는다 (`stock-visibility.ts`).
 */
const loadRows = unstable_cache(
  async (): Promise<StockStatusRow[] | null> => {
    const env = publicEnv();
    const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    const { data, error } = await fetchAll<StockStatusRow>((from, to) =>
      db
        .from('store_stock_status')
        .select('slug, product_status, color, sellable, checked')
        .order('slug')
        .order('color')
        .range(from, to),
    );
    // 실패를 캐시하지 않으려고 던진다 — unstable_cache 는 예외를 저장하지 않는다
    if (error) throw new Error(error.message);
    return data;
  },
  ['store-stock-status'],
  { revalidate: 300, tags: ['store-stock-status'] },
);

export async function stockIndex(): Promise<StockIndex | null> {
  if (!hasSupabaseEnv()) return null;
  try {
    const rows = await loadRows();
    return rows ? buildStockIndex(rows) : null;
  } catch {
    return null;
  }
}
