import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { findProduct } from '@/lib/catalog';
import { buildStockIndex, visibleVariants, type StockStatusRow } from '@/lib/stock-visibility';

/**
 * 한 상품의 실시간 재고.
 *
 * 상품 상세는 정적으로 생성된다 — 사진과 문구는 자주 바뀌지 않기 때문이다.
 * 재고는 다르다. 수집한 값이 DB 에 들어오면 마지막 확인 기준으로 판매 가능 여부가
 * 바뀌므로 재고만 요청 시점에 따로 읽는다.
 *
 * **`store_variants` 뷰로만 읽는다** (CLAUDE.md 규칙 1). 원가·마진·환율은 그 뷰에
 * 없으므로 이 응답에 섞일 수 없다.
 */
export const dynamic = 'force-dynamic';

export type StockCell = {
  color: string;
  size: string;
  purchasable: boolean;
  /** 공급처를 마지막으로 확인한 시각. 없으면 한 번도 못 받은 것이다. */
  checkedAt: string | null;
};

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const db = await createClient();

  /*
   * 보여 줄 색상 (운영자 요청 2026-12-16). 공식몰에서 단종·품절인 색상은 고르는 칸에서 뺀다.
   * 목록 화면과 같은 규칙이다 (`stock-visibility.ts`). 못 읽으면 null — 화면은 전부 보여 준다.
   */
  // 함께 읽는다 — 이 응답이 오기 전까지 고객은 사이즈를 고를 수 없다
  const [{ data, error }, { data: status }] = await Promise.all([
    db
      .from('store_variants')
      .select('color, size, purchasable, supplier_checked_at, products!inner(slug)')
      .eq('products.slug', slug),
    db
      .from('store_stock_status' as never)
      .select('slug, product_status, color, sellable, checked')
      .eq('slug', slug),
  ]);
  const product = findProduct(slug);
  const kept = status && product
    ? visibleVariants(slug, product.variants, buildStockIndex(status as unknown as StockStatusRow[]))
    : undefined;
  const visibleColors = kept === undefined ? null : (kept ?? []).map((v) => v.color);

  if (error) {
    /*
     * 재고를 모를 때 "있다"고 답하지 않는다 — 그 답으로 품절 상품이 팔린다.
     * 빈 목록은 화면에서 '재고를 확인하고 있어요'로 읽힌다.
     */
    return NextResponse.json(
      { cells: [], visibleColors, degraded: true },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
  }

  // 뷰 타입상 색상·사이즈가 nullable 이다. 어느 칸인지 모르는 값은 쓸 데가 없다.
  const cells: StockCell[] = (data ?? []).flatMap((r) =>
    r.color === null || r.size === null
      ? []
      : [{
          color: r.color,
          size: r.size,
          purchasable: r.purchasable === true,
          checkedAt: r.supplier_checked_at,
        }],
  );

  return NextResponse.json(
    { cells, visibleColors, degraded: false },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
}
