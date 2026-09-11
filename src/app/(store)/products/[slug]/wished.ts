import { getSessionUser } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { wishKey } from '@/lib/wishlist';

/**
 * 이 상품에서 **이미 찜한** 색상·사이즈 조합.
 *
 * 옵션 id 를 화면으로 내리지 않는다. 스토어는 카탈로그 파일로 그려져서 화면에는 색상
 * 이름과 사이즈만 있고, uuid 를 내려 봐야 쓸 곳이 없다.
 *
 * 비로그인이거나 조회에 실패하면 **빈 배열**이다. 찜 버튼이 "찜하기"로 보일 뿐이고,
 * 눌러도 서버가 다시 판단하므로 중복이 생기지 않는다 (`toggleWish` 가 존재를 먼저 본다).
 */
export async function loadWishedKeys(slug: string): Promise<string[]> {
  try {
    const user = await getSessionUser();
    if (!user) return [];

    const supabase = await createClient();

    const { data: product } = await supabase
      .from('products')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();
    if (!product) return [];

    // 이 상품의 게시된 옵션만 본다. 뷰가 원가 컬럼과 draft 상품을 함께 막아 준다.
    const { data: variants } = await supabase
      .from('store_variants')
      .select('variant_id, color, size')
      .eq('product_id', product.id);
    if (!variants || variants.length === 0) return [];

    const { data: wished } = await supabase
      .from('wishlists')
      .select('variant_id')
      .in('variant_id', variants.map((v) => v.variant_id));
    if (!wished || wished.length === 0) return [];

    const picked = new Set(wished.map((w) => w.variant_id));
    return variants
      .filter((v) => picked.has(v.variant_id) && v.color && v.size)
      .map((v) => wishKey(v.color!, v.size!));
  } catch {
    return [];
  }
}
