'use server';

import { revalidatePath } from 'next/cache';
import { getSessionUser } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import type { WishState } from '@/lib/wishlist';

/**
 * 찜 담기·빼기.
 *
 * **옵션 id 를 화면에서 받지 않는다.** 스토어는 아직 카탈로그 파일로 그려져서 화면에는
 * uuid 가 없고, 무엇보다 클라이언트가 준 id 를 그대로 넣으면 남의 옵션도 넣을 수 있다.
 * 대신 (slug · 색상 · 사이즈)로 서버가 다시 찾는다 — 시드가 옵션의 정체로 삼는 조합과 같다.
 *
 * 찾는 곳은 `store_variants` 뷰다. `product_variants` 는 원가 컬럼 때문에 고객 롤에
 * 닫혀 있고(20260830000011), 뷰는 게시된(active) 상품만 내보낸다 —
 * **살 수 없는 것은 찜할 수도 없다.** 그 게이트가 여기서 공짜로 따라온다.
 */
async function findVariantId(slug: string, color: string, size: string) {
  const supabase = await createClient();

  const { data: product } = await supabase
    .from('products')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();
  if (!product) return null;

  const { data: variant } = await supabase
    .from('store_variants')
    .select('variant_id')
    .eq('product_id', product.id)
    .eq('color', color)
    .eq('size', size)
    .maybeSingle();
  return variant?.variant_id ?? null;
}

/** 있으면 빼고 없으면 담는다. 무엇이 일어났는지 돌려줘야 화면이 라벨을 바꿀 수 있다. */
export async function toggleWish(_prev: WishState, formData: FormData): Promise<WishState> {
  const user = await getSessionUser();
  // 로그인 화면으로 밀지 않는다. 고른 색상·사이즈가 날아간다 — 버튼 옆에 안내만 띄운다.
  if (!user) return { status: 'signin' };

  const slug = String(formData.get('slug') ?? '');
  const color = String(formData.get('color') ?? '');
  const size = String(formData.get('size') ?? '');
  if (!slug || !color || !size) {
    return { status: 'error', message: '색상과 사이즈를 먼저 선택해 주시기 바랍니다.' };
  }

  const variantId = await findVariantId(slug, color, size);
  if (!variantId) {
    // 게시 전이거나 없는 조합이다. 없는 것을 담았다고 하지 않는다 (DESIGN.md §12-8).
    return { status: 'error', message: '지금은 찜할 수 없는 옵션입니다.' };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from('wishlists')
    .select('variant_id')
    .eq('customer_id', user.id)
    .eq('variant_id', variantId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('wishlists')
      .delete()
      .eq('customer_id', user.id)
      .eq('variant_id', variantId);
    if (error) return { status: 'error', message: '잠시 후 다시 시도해 주시기 바랍니다.' };
    revalidatePath('/account/wishlist');
    return { status: 'removed' };
  }

  /*
    `customer_id` 는 세션에서 채운다. 폼에 두지 않는다 — 클라이언트가 보낸 값을 쓰면
    남의 이름으로 찜이 들어간다. RLS(`wishlists_self_all`)가 최종 방어선이지만
    그건 정책이고 이건 라우트다.
  */
  const { error } = await supabase
    .from('wishlists')
    .insert({ customer_id: user.id, variant_id: variantId });
  if (error) return { status: 'error', message: '잠시 후 다시 시도해 주십시오.' };

  revalidatePath('/account/wishlist');
  return { status: 'saved' };
}

/** 찜 목록에서 한 줄 빼기. 여기서는 옵션 id 를 그대로 쓴다 — RLS 가 본인 것만 지운다. */
export async function removeWish(formData: FormData): Promise<void> {
  const user = await getSessionUser();
  if (!user) return;

  const variantId = String(formData.get('variantId') ?? '');
  if (!variantId) return;

  const supabase = await createClient();
  await supabase
    .from('wishlists')
    .delete()
    .eq('customer_id', user.id)
    .eq('variant_id', variantId);

  revalidatePath('/account/wishlist');
}
