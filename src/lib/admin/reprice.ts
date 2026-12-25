import 'server-only';

import type { createClient } from '@/lib/supabase/server';
import { priceAnchorsFor } from '@/lib/admin/price-anchors';
import { liveVariants } from '@/lib/admin/product-row';
import { computeStorePrice } from '@/lib/pricing';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** `prices` 는 목록에 보일 값 — 단종이 아닌 옵션의 판매가다 */
export type RepriceResult =
  | { ok: true; changed: number; prices: number[]; skipped?: 'manual' }
  | { ok: false; message: string };

/**
 * 한 상품의 판매가를 공식(computeStorePrice)으로 다시 낸다 — 원가를 아는 판매 중 옵션만.
 * 배송비도 공식 값으로 맞춘다(판매가와 한 쌍이다 — 배송비 포함 마진). 옵션마다 다르면 가장 많은 값.
 *
 * - `force`: 직접 정한 판매가(price_manual)도 공식으로 되돌리고 표시를 끈다. 관리자가 판매가 칸을 비울 때.
 */
export async function repriceProduct(
  supabase: Supabase,
  id: string,
  opts: { force?: boolean } = {},
): Promise<RepriceResult> {
  const { data, error } = await supabase
    .from('products')
    .select('slug, category, kr_retail_krw, price_manual, brands(slug), product_variants(id, active, price_krw, cost_cad_cents, supplier_listings(active, availability))')
    .eq('id', id)
    .single();
  if (error || !data) return { ok: false, message: '상품을 불러오지 못했습니다.' };
  const row = data as unknown as {
    slug: string;
    category: string;
    kr_retail_krw: number | null;
    price_manual: boolean;
    brands: { slug: string } | { slug: string }[] | null;
    product_variants: {
      id: string;
      active: boolean;
      price_krw: number | null;
      cost_cad_cents: number | null;
      supplier_listings?: { active: boolean; availability: string | null }[];
    }[];
  };
  const brandSlug = (Array.isArray(row.brands) ? row.brands[0]?.slug : row.brands?.slug) ?? '';
  if (row.price_manual && !opts.force) return { ok: true, changed: 0, prices: [], skipped: 'manual' };

  const known = row.product_variants.filter((v) => v.active && v.cost_cad_cents != null);
  if (known.length === 0) return { ok: false, message: '원가가 없어 공식 판매가를 낼 수 없습니다.' };
  const anchors = { ...(await priceAnchorsFor(supabase, id, row.kr_retail_krw)), productSlug: row.slug };
  const formula = known.map((v) => ({ id: v.id, old: v.price_krw, ...computeStorePrice(v.cost_cad_cents!, row.category, brandSlug, anchors) }));

  // 같은 값으로 가는 옵션은 한 번에 쓴다. 옵션마다 따로 쓰면 룰루레몬 한 상품에 요청이 200번 나가서
  // 「시세」 반영이 서버 제한 시간에 끊겼다(2026-12-24, 89개 상품 · 옵션 2,669개).
  let changed = 0;
  const byPrice = new Map<number, string[]>();
  for (const f of formula) {
    if (f.old !== f.priceKrw) byPrice.set(f.priceKrw, [...(byPrice.get(f.priceKrw) ?? []), f.id]);
  }
  for (const [priceKrw, ids] of byPrice) {
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { error: e } = await supabase.from('product_variants').update({ price_krw: priceKrw }).in('id', chunk);
      if (e) return { ok: false, message: '저장하지 못했습니다.' };
      changed += chunk.length;
    }
  }
  const votes = new Map<number, number>();
  for (const f of formula) votes.set(f.shippingKrw, (votes.get(f.shippingKrw) ?? 0) + 1);
  const shipping = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
  const { error: pe } = await supabase
    .from('products')
    .update(opts.force ? { price_manual: false, shipping_krw: shipping } : { shipping_krw: shipping })
    .eq('id', id);
  if (pe) return { ok: false, message: '판매가는 저장했지만 배송비를 맞추지 못했습니다.' };
  const live = new Set(liveVariants(known).map((v) => v.id));
  return { ok: true, changed, prices: [...new Set(formula.filter((f) => live.has(f.id)).map((f) => f.priceKrw))] };
}

/** 여러 상품을 다시 낸다 — 몇 개씩 동시에. 한 상품이 실패해도 나머지는 계속한다. 결과 순서는 ids 와 같다. */
export async function repriceProducts(supabase: Supabase, ids: string[], concurrency = 10): Promise<RepriceResult[]> {
  const out: RepriceResult[] = new Array(ids.length);
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const i = next++;
      out[i] = await repriceProduct(supabase, ids[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
  return out;
}
