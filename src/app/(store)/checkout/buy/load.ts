import 'server-only';

import { findProduct, shippingKrwOf } from '@/lib/catalog';
import type { CatalogProduct, CatalogVariant } from '@/lib/catalog';
import { createClient } from '@/lib/supabase/server';

export type BuyTarget = {
  product: CatalogProduct;
  variant: CatalogVariant;
  colorIndex: number;
  size: string | null;
  variantId: string;
  priceKrw: number;
  shippingKrw: number;
};

export type BuyLoad =
  | { ok: true; target: BuyTarget }
  | { ok: false; reason: 'not_found' | 'pick_size' | 'unavailable' };

/**
 * 결제할 옵션 하나를 **서버에서** 다시 읽는다.
 *
 * 화면과 주문서 제출이 같은 함수를 쓴다. 가격·배송비·판매 가능 여부는 클라이언트가 보낸 값을
 * 믿지 않고 `store_variants` 뷰에서 읽는다 — 그 뷰가 게시 게이트와 공식몰 재고 판정
 * (규칙 6)을 이미 담고 있고, 원가 칸이 없다 (규칙 1).
 */
export async function loadBuyTarget(
  slug: string | undefined,
  colorParam: string | undefined,
  sizeParam: string | undefined,
): Promise<BuyLoad> {
  const product = slug ? findProduct(slug) : undefined;
  if (!product) return { ok: false, reason: 'not_found' };

  const colorIndex = Number.parseInt(colorParam ?? '0', 10);
  const variant = product.variants[colorIndex];
  if (!variant || !Number.isInteger(colorIndex)) return { ok: false, reason: 'not_found' };

  const size = product.sizes.length === 1 ? product.sizes[0]! : (sizeParam ?? null);
  if (product.sizes.length > 0 && (!size || !product.sizes.includes(size))) {
    return { ok: false, reason: 'pick_size' };
  }

  const db = await createClient();
  let q = db
    .from('store_variants')
    .select('variant_id, price_krw, shipping_krw, purchasable, products!inner(slug)')
    .eq('products.slug', product.slug)
    .eq('color', variant.color);
  q = size ? q.eq('size', size) : q.is('size', null);
  const { data, error } = await q.limit(2);

  // 못 읽었을 때 "살 수 있다"고 답하지 않는다 (§12-8)
  if (error || !data || data.length !== 1) return { ok: false, reason: 'unavailable' };
  const row = data[0]!;
  if (row.purchasable !== true || !row.variant_id || !row.price_krw || row.price_krw <= 0) {
    return { ok: false, reason: 'unavailable' };
  }

  return {
    ok: true,
    target: {
      product,
      variant,
      colorIndex,
      size,
      variantId: row.variant_id,
      priceKrw: row.price_krw,
      shippingKrw: row.shipping_krw ?? shippingKrwOf(product),
    },
  };
}
