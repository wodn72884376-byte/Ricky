/**
 * 관리자 화면에서 판매가를 공식으로 낼 때의 시세 — 재고 적재(load-stock)와 같은 기준이다.
 * 모든 브랜드가 쓴다 — 판매가가 이 값을 넘지 않게 내려간다 (computeStorePrice 시세 상한).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { competitorTotalKrw, type CompetitorPriceRow } from '@/lib/db/price-sync';
import type { PriceAnchors } from '@/lib/pricing';

export async function priceAnchorsFor(
  supabase: SupabaseClient,
  productId: string,
  krRetailKrw: number | null | undefined,
): Promise<PriceAnchors> {
  const { data } = await supabase
    .from('competitor_prices')
    .select('price_krw, shipping_krw, tax_included, confirmed, checked_at')
    .eq('product_id', productId)
    .eq('confirmed', true);
  return {
    krRetailKrw: krRetailKrw ?? null,
    competitorTotalKrw: competitorTotalKrw((data ?? []) as CompetitorPriceRow[]),
  };
}
