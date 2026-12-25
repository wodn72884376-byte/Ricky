import 'server-only';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { allProducts, findProduct, type CatalogProduct, type StoreProduct } from '@/lib/catalog';
import { hasSupabaseEnv, publicEnv } from '@/lib/env';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { buildLivePriceIndex, dropStalePrices, withLivePrice, type LivePriceIndex, type LivePriceRow } from './live-price';
import { soldOutLast } from './product-section-view';
import { visibleIndexes, withStock, type SoldOutMark } from './stock-visibility';
import { stockIndex } from './stock-visibility.server';

/**
 * 고객 화면이 쓰는 카탈로그 — 공식몰 재고로 거르고 DB 판매가를 입힌 것.
 *
 * `store_variants` 를 anon 키로 읽는다. 원가 칸이 없는 뷰다 (CLAUDE.md 규칙 1).
 * 5분 캐시를 모든 요청이 나눠 쓴다. 결제 주문서는 캐시 없이 다시 읽으므로, 그 사이 값이 바뀌어도
 * 청구액은 주문서에 보인 금액이다.
 *
 * 못 읽으면 `null` — 화면은 카탈로그 파일의 값으로 그린다. 장애 한 번에 스토어가 비면 안 된다.
 */
type Raw = Omit<LivePriceRow, 'slug'> & { products: { slug: string } | null };

const loadRows = unstable_cache(
  async (): Promise<LivePriceRow[]> => {
    const env = publicEnv();
    const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    const { data, error } = await fetchAll<Raw>((from, to) =>
      db
        .from('store_variants')
        .select('color, size, price_krw, shipping_krw, kr_retail_krw, purchasable, products!inner(slug)')
        .order('variant_id')
        .range(from, to)
        .returns<Raw[]>(),
    );
    // 실패를 캐시하지 않으려고 던진다 — unstable_cache 는 예외를 저장하지 않는다
    if (error) throw new Error(error.message);
    return data.flatMap(({ products, ...r }) => (products ? [{ ...r, slug: products.slug }] : []));
  },
  ['store-live-prices'],
  { revalidate: 300, tags: ['store-live-prices'] },
);

export async function livePrices(): Promise<LivePriceIndex | null> {
  if (!hasSupabaseEnv()) return null;
  try {
    return buildLivePriceIndex(await loadRows());
  } catch {
    return null;
  }
}

/** 목록 화면용. 재고로 먼저 거른다 — 카드 금액은 남은 첫 색상의 값이다. 전부 품절인 상품은 맨 뒤에 둔다 */
export async function storeProducts(pool: CatalogProduct[] = allProducts()): Promise<(CatalogProduct & SoldOutMark)[]> {
  const [stock, prices] = await Promise.all([stockIndex(), livePrices()]);
  return soldOutLast(withStock(pool, stock).map((p) => withLivePrice(p, prices)));
}

/** 재고로 거르지 않은 전체 — 상담 봇은 품절 상품도 답해야 한다. 금액만 살 수 있는 색상의 것이다 */
export async function pricedCatalog(): Promise<StoreProduct[]> {
  const [stock, prices] = await Promise.all([stockIndex(), livePrices()]);
  return allProducts().map((p) => dropStalePrices(withLivePrice(p, prices), visibleIndexes(p.slug, p.variants, stock)));
}

export async function storeProduct(slug: string): Promise<CatalogProduct | undefined> {
  const p = findProduct(slug);
  return p && withLivePrice(p, await livePrices());
}

/** 상세에서 보여 줄 색상 번호 — 첫 번째가 처음 열리는 색이다 (2026-12-24, 단종된 첫 색으로 열리던 문제) */
export async function visibleColours(product: CatalogProduct): Promise<number[]> {
  return visibleIndexes(product.slug, product.variants, await stockIndex());
}
