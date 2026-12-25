'use server';

import { revalidatePath } from 'next/cache';
import { hasSupabaseEnv } from '@/lib/env';
import { getSessionUser } from '@/lib/supabase/auth';
import { originNoteFor } from '@/lib/disclosure';
import { createClient } from '@/lib/supabase/server';
import { computeStorePrice } from '@/lib/pricing';
import type { ProductCategory, ProductGender, StockType } from '@/lib/supabase/types';
import {
  CreateSchema,
  collectFieldErrors,
  missingForPublish,
  skuPart,
  splitList,
} from '../schema';
import type { FormState } from '../state';

/**
 * 상품 등록 서버 액션.
 *
 * **판매가는 서버에서 다시 계산한다.** 화면의 미리보기는 참고값이고,
 * 저장되는 값은 여기서 원가·환율·마진율로 산출한 결과다 —
 * 클라이언트가 보낸 가격을 그대로 믿으면 가격이 폼 조작 대상이 된다.
 *
 * 원가(CAD)·환율·마진율은 관리자 전용이므로 어떤 응답에도 싣지 않는다 (PROJECT.md §3.1).
 */
export async function createProduct(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = CreateSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      status: 'error',
      message: '입력을 확인해 주십시오.',
      fieldErrors: collectFieldErrors(parsed.error.issues),
    };
  }

  const input = parsed.data;
  const publish = input.publish === 'active';

  // 고시 항목은 게시할 때만 필수다. 등록 도중에는 막지 않는다 —
  // DB 제약과 같은 규칙을 화면에서 먼저 설명해 주는 것뿐이다.
  if (publish) {
    const missing = missingForPublish(input);
    if (Object.keys(missing).length > 0) {
      return {
        status: 'error',
        message: '게시에 필요한 항목이 비어 있습니다. 임시저장은 지금도 할 수 있습니다.',
        fieldErrors: missing,
      };
    }
  }

  if (!hasSupabaseEnv()) {
    return {
      status: 'error',
      message: '데이터베이스에 연결되지 않았습니다. `.env.local`의 Supabase 키를 채워 주십시오.',
    };
  }

  // 라우트 레벨(admin/layout)에서 이미 막지만 액션은 직접 호출될 수 있다.
  const user = await getSessionUser();
  if (!user?.isAdmin) return { status: 'error', message: '권한이 없습니다.' };

  const sizes = splitList(input.sizes);
  const colors = splitList(input.colors);

  // 판매가는 여기서 산출한다. 화면이 보낸 값을 쓰지 않는다.
  // 재고 적재(price-sync)와 같은 공식이다 — 다르면 다음 적재 때 판매가가 조용히 바뀐다.
  const unitCostCadCents = Math.round(input.unitCostCad * 100);
  // 새 상품은 경쟁가가 아직 없다 — 정발가만 시세로 넘긴다 (아크테릭스)
  const formula = computeStorePrice(unitCostCadCents, input.category, input.brandSlug, {
    krRetailKrw: input.krRetailKrw ? Number(input.krRetailKrw) : null,
    productSlug: input.slug,
  });
  const { priceKrw } = formula;

  const supabase = await createClient();

  const { data: brand, error: brandError } = await supabase
    .from('brands')
    .select('id')
    .eq('slug', input.brandSlug)
    .single();

  if (brandError || !brand) {
    return {
      status: 'error',
      message: '브랜드를 찾지 못했습니다.',
      fieldErrors: { brandSlug: '등록되지 않은 브랜드입니다.' },
    };
  }

  const { data: product, error: productError } = await supabase
    .from('products')
    .insert({
      brand_id: brand.id,
      name: input.name,
      name_en: input.nameEn || null,
      slug: input.slug,
      category: input.category as ProductCategory,
      gender: input.gender as ProductGender,
      featured_rank: input.featuredRank === '' || input.featuredRank === undefined
        ? null
        : Number(input.featuredRank),
      hs_code: input.hsCode || null,
      origin_country: input.originCountry || null,
      origin_note: originNoteFor(input.brandSlug, input.originCountry || null),
      description: input.description || null,
      material: input.material || null,
      care: input.care || null,
      manufacturer: input.manufacturer || null,
      as_contact: input.asContact || null,
      kr_retail_krw: input.krRetailKrw ? Number(input.krRetailKrw) : null,
      // `=== ''`로 판단한다. `!input.shippingKrw`면 0(무료배송)이 null로 새어 계산값으로 덮인다.
      // 비어 있으면 공식의 배송비를 저장한다 — 캐나다구스·코치는 판매가와 배송비가 한 쌍이다.
      shipping_krw: input.shippingKrw === '' || input.shippingKrw === undefined
        ? formula.shippingKrw
        : Number(input.shippingKrw),
      smartstore_url: input.smartstoreUrl || null,
      official_url: input.officialUrl || null,
      status: publish ? 'active' : 'draft',
    })
    .select('id, slug, name')
    .single();

  if (productError || !product) {
    const duplicate = productError?.code === '23505';
    return {
      status: 'error',
      message: duplicate ? '같은 URL 주소가 이미 있습니다.' : '저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.',
      fieldErrors: duplicate ? { slug: '이미 쓰이고 있는 주소입니다.' } : undefined,
    };
  }

  const rows = sizes.flatMap((size) =>
    colors.map((color) => ({
      product_id: product.id,
      sku: `${skuPart(input.brandSlug)}-${skuPart(input.slug)}-${skuPart(size)}-${skuPart(color)}`,
      size,
      color,
      /*
       * 공식몰가 그대로(세전·핸들링 전). 카탈로그 시드와 같은 뜻이어야 한다 — 수집기가 보는
       * 공식몰가와 이 값을 비교해 판매가를 옮기므로(price-sync), GST·핸들링을 더해 두면
       * 첫 회차에 가격이 "내렸다"고 오판한다.
       */
      cost_cad_cents: unitCostCadCents,
      price_krw: priceKrw,
      weight_g: input.weightG || null,
      length_mm: input.lengthMm || null,
      width_mm: input.widthMm || null,
      height_mm: input.heightMm || null,
      stock_type: input.stockType as StockType,
    })),
  );

  const { error: variantError } = await supabase.from('product_variants').insert(rows);

  if (variantError) {
    // 옵션이 없는 상품은 팔 수 없다. 상품만 남기지 않고 되돌린다.
    await supabase.from('products').delete().eq('id', product.id);
    return {
      status: 'error',
      message: '옵션을 저장하지 못해 등록을 취소했습니다. 사이즈·색상에 중복이 없는지 확인해 주십시오.',
    };
  }

  revalidatePath('/admin/products');

  return {
    status: 'ok',
    saved: {
      slug: product.slug,
      name: product.name,
      variants: rows.length,
      status: publish ? 'active' : 'draft',
    },
  };
}
