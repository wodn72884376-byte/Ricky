'use server';

import { revalidatePath } from 'next/cache';
import { refreshStore } from '@/lib/admin/refresh-store';
import { requireAdmin } from '@/lib/admin/guard';
import { liveVariants } from '@/lib/admin/product-row';
import { repriceProduct } from '@/lib/admin/reprice';
import { createClient } from '@/lib/supabase/server';

/**
 * 관리자 상품 목록에서 칸 하나를 바로 고친다 (운영자 요청 2026-11-16).
 *
 * - 상품명:  products.name
 * - 판매가:  판매 중인 옵션 전부의 price_krw. **고치면 price_manual 이 켜진다** — 재고 적재가
 *            판매가를 공식으로 되돌리지 않게. 비우면 공식 판매가로 돌아가고 표시도 끈다.
 * - 원가:    판매 중인 옵션 전부의 cost_cad_cents (CAD 로 받는다). 공식몰 가격이 수집되면 그 값으로 바뀐다.
 * - 배송비:  products.shipping_krw. 비우면 null(무게 기준).
 *
 * 값이 하나인지는 목록과 같이 **단종이 아닌 옵션**으로 본다(`liveVariants`). 판매가는 단종 옵션에도 같이 쓴다 —
 * price_manual 이 켜지면 재고 적재가 판매가를 다시 내지 않아, 빼 두면 재입고될 때 옛 값으로 팔린다.
 * 원가는 단종 옵션을 두고 간다 — 재입고되면 공식몰가로 채워진다.
 *
 * 색상마다 값이 다른 상품은 한 칸으로 고치지 않는다 — 세일 색상 가격까지 한 값으로 덮인다.
 * 화면도 그런 상품에는 입력칸을 주지 않는다. 금액은 정수다 (CLAUDE.md 규칙 2).
 */
export type InlineField = 'name' | 'price' | 'cost' | 'shipping';
export type InlineResult = { ok: true; value: string } | { ok: false; message: string };

const digits = (raw: string) => raw.replace(/[,\s원₩]/g, '');

export async function updateProductInline(
  id: string,
  field: InlineField,
  raw: string,
  /** 주면 그 색상의 옵션만 고친다 (수정 화면의 색상별 가격 표). 상품명·배송비에는 쓰지 않는다 */
  colour?: string,
): Promise<InlineResult> {
  if (!(await requireAdmin())) return { ok: false, message: '권한이 없습니다.' };
  const supabase = await createClient();
  const text = raw.trim();

  if (field === 'name') {
    if (!text) return { ok: false, message: '상품명을 비울 수 없습니다.' };
    if (text.length > 200) return { ok: false, message: '상품명은 200자까지입니다.' };
    const { error } = await supabase.from('products').update({ name: text }).eq('id', id);
    if (error) return { ok: false, message: '저장하지 못했습니다.' };
    revalidatePath('/admin/products');
    refreshStore();
    return { ok: true, value: text };
  }

  if (field === 'shipping') {
    const v = digits(text);
    if (v !== '' && !/^\d{1,7}$/.test(v)) return { ok: false, message: '배송비는 원 단위 정수입니다.' };
    const shipping = v === '' ? null : Number(v);
    const { error } = await supabase.from('products').update({ shipping_krw: shipping }).eq('id', id);
    if (error) return { ok: false, message: '저장하지 못했습니다.' };
    revalidatePath('/admin/products');
    refreshStore();
    return { ok: true, value: shipping === null ? '' : String(shipping) };
  }

  // 판매가·원가는 옵션 단위다
  const { data: product, error: pErr } = await supabase
    .from('products')
    .select('category, kr_retail_krw, brands(slug), product_variants(id, color, active, price_krw, cost_cad_cents, supplier_listings(active, availability))')
    .eq('id', id)
    .single();
  if (pErr || !product) return { ok: false, message: '상품을 불러오지 못했습니다.' };
  const row = product as unknown as {
    category: string;
    kr_retail_krw: number | null;
    brands: { slug: string } | { slug: string }[] | null;
    product_variants: {
      id: string;
      color: string;
      active: boolean;
      price_krw: number | null;
      cost_cad_cents: number | null;
      supplier_listings: { active: boolean; availability: string | null }[];
    }[];
  };
  const variants = row.product_variants.filter((v) => v.active && (colour === undefined || v.color === colour));
  if (variants.length === 0) return { ok: false, message: '판매 중인 옵션이 없습니다.' };
  const live = liveVariants(variants);

  if (field === 'cost') {
    if (new Set(live.map((v) => v.cost_cad_cents)).size > 1) {
      return { ok: false, message: '사이즈·색상마다 원가가 다릅니다. 수정 화면의 색상별 가격에서 고쳐 주십시오.' };
    }
    const v = digits(text).replace(/^CA\$|CAD$/i, '');
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(v)) return { ok: false, message: '원가는 CAD 금액입니다. 예: 448 또는 448.50' };
    const cents = Math.round(Number(v) * 100);
    const { error } = await supabase.from('product_variants').update({ cost_cad_cents: cents }).in('id', live.map((x) => x.id));
    if (error) return { ok: false, message: '저장하지 못했습니다.' };
    revalidatePath('/admin/products');
    refreshStore();
    return { ok: true, value: String(cents / 100) };
  }

  // field === 'price'
  if (new Set(live.map((v) => v.price_krw)).size > 1 && text !== '') {
    return { ok: false, message: '사이즈·색상마다 판매가가 다릅니다. 수정 화면의 색상별 가격에서 고쳐 주십시오.' };
  }
  const v = digits(text);
  if (v === '') {
    // 비우면 공식으로 되돌린다 — 원가를 아는 옵션만. 배송비도 공식 값으로(판매가와 한 쌍이다)
    const r = await repriceProduct(supabase, id, { force: true });
    if (!r.ok) return { ok: false, message: r.message };
    revalidatePath('/admin/products');
    refreshStore();
    return { ok: true, value: r.prices.length === 1 ? String(r.prices[0]) : '' };
  }
  if (!/^\d{1,9}$/.test(v)) return { ok: false, message: '판매가는 원 단위 정수입니다.' };
  const price = Number(v);
  if (price <= 0) return { ok: false, message: '판매가는 0보다 커야 합니다.' };
  const { error } = await supabase.from('product_variants').update({ price_krw: price }).in('id', variants.map((x) => x.id));
  if (error) return { ok: false, message: '저장하지 못했습니다.' };
  const { error: mErr } = await supabase.from('products').update({ price_manual: true }).eq('id', id);
  if (mErr) return { ok: false, message: '판매가는 저장했지만 직접 정함 표시를 못 남겼습니다. 다음 재고 적재 때 공식 값으로 돌아갈 수 있습니다.' };
  revalidatePath('/admin/products');
  refreshStore();
  return { ok: true, value: String(price) };
}
