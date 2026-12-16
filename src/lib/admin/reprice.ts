import 'server-only';

import type { createClient } from '@/lib/supabase/server';
import { priceAnchorsFor } from '@/lib/admin/price-anchors';
import { STORE_PRICING, computeStorePrice } from '@/lib/pricing';

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type RepriceResult =
  | { ok: true; changed: number; prices: number[]; skipped?: 'manual' | 'not-anchored' }
  | { ok: false; message: string };

/**
 * 한 상품의 판매가를 공식(computeStorePrice)으로 다시 낸다 — 원가를 아는 판매 중 옵션만.
 * 배송비도 공식 값으로 맞춘다(판매가와 한 쌍이다 — 배송비 포함 마진). 옵션마다 다르면 가장 많은 값.
 *
 * - `force`: 직접 정한 판매가(price_manual)도 공식으로 되돌리고 표시를 끈다. 관리자가 판매가 칸을 비울 때.
 * - `onlyAnchored`: 시세를 따르는 브랜드(아크테릭스)만 다시 낸다. 시세 반영 뒤에 쓴다 —
 *   다른 브랜드는 정발가·경쟁가가 판매가에 들어가지 않으니 건드릴 이유가 없다.
 */
export async function repriceProduct(
  supabase: Supabase,
  id: string,
  opts: { force?: boolean; onlyAnchored?: boolean } = {},
): Promise<RepriceResult> {
  const { data, error } = await supabase
    .from('products')
    .select('category, kr_retail_krw, price_manual, brands(slug), product_variants(id, active, price_krw, cost_cad_cents)')
    .eq('id', id)
    .single();
  if (error || !data) return { ok: false, message: '상품을 불러오지 못했습니다.' };
  const row = data as unknown as {
    category: string;
    kr_retail_krw: number | null;
    price_manual: boolean;
    brands: { slug: string } | { slug: string }[] | null;
    product_variants: { id: string; active: boolean; price_krw: number | null; cost_cad_cents: number | null }[];
  };
  const brandSlug = (Array.isArray(row.brands) ? row.brands[0]?.slug : row.brands?.slug) ?? '';
  if (opts.onlyAnchored && !(brandSlug in STORE_PRICING.anchored)) return { ok: true, changed: 0, prices: [], skipped: 'not-anchored' };
  if (row.price_manual && !opts.force) return { ok: true, changed: 0, prices: [], skipped: 'manual' };

  const known = row.product_variants.filter((v) => v.active && v.cost_cad_cents != null);
  if (known.length === 0) return { ok: false, message: '원가가 없어 공식 판매가를 낼 수 없습니다.' };
  const anchors = await priceAnchorsFor(supabase, id, row.kr_retail_krw);
  const formula = known.map((v) => ({ id: v.id, old: v.price_krw, ...computeStorePrice(v.cost_cad_cents!, row.category, brandSlug, anchors) }));

  let changed = 0;
  for (const f of formula) {
    if (f.old === f.priceKrw) continue;
    const { error: e } = await supabase.from('product_variants').update({ price_krw: f.priceKrw }).eq('id', f.id);
    if (e) return { ok: false, message: '저장하지 못했습니다.' };
    changed++;
  }
  const votes = new Map<number, number>();
  for (const f of formula) votes.set(f.shippingKrw, (votes.get(f.shippingKrw) ?? 0) + 1);
  const shipping = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
  const { error: pe } = await supabase
    .from('products')
    .update(opts.force ? { price_manual: false, shipping_krw: shipping } : { shipping_krw: shipping })
    .eq('id', id);
  if (pe) return { ok: false, message: '판매가는 저장했지만 배송비를 맞추지 못했습니다.' };
  return { ok: true, changed, prices: [...new Set(formula.map((f) => f.priceKrw))] };
}
