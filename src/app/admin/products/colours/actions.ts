'use server';

import { revalidatePath } from 'next/cache';
import { colourIntakeUrl, listPriceMatches } from '@/lib/admin/colour-url';
import { requireAdmin } from '@/lib/admin/guard';
import { createClient } from '@/lib/supabase/server';

const PATH = '/admin/products/colours';

/**
 * 새 색상 후보를 등록 대기열에 넣는다. 그 뒤는 공식몰 URL 등록과 같은 길이다 —
 * 감시 서비스가 확장 수집 때 그 색상을 고른 페이지를 열어 사진을 받고, 기존 상품 폴더에 색상으로 더하고,
 * 카탈로그·DB(`--new-only`)에 반영한다. 정가가 다른 색상은 넣지 않는다(별도 카탈로그 원칙).
 */
export async function requestColour(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  if (!user) return;
  const id = String(formData.get('id') ?? '');
  if (!id) return;
  const supabase = await createClient();

  const { data: c } = await supabase
    .from('colour_candidates')
    .select('id, product_id, colour, url, status, list_cad_cents')
    .eq('id', id)
    .maybeSingle();
  if (!c || c.status !== 'new') return;
  const { data: p } = await supabase.from('products').select('id, gender, brands(slug)').eq('id', c.product_id).maybeSingle();
  const brand = (p?.brands as unknown as { slug: string } | null)?.slug ?? '';
  const url = colourIntakeUrl(brand, c.url, c.colour);
  if (!p || !url) return;

  // 정가가 다르면 같은 상품의 색상이 아니라 별도 카탈로그다 (운영자 결정 — 색상마다 정가가 다르면 카탈로그를 따로 둔다)
  const { data: vs } = await supabase.from('product_variants').select('active, cost_cad_cents').eq('product_id', c.product_id);
  if (!listPriceMatches(vs ?? [], c.list_cad_cents).same) return;

  const { data: req, error } = await supabase
    .from('intake_requests')
    .insert({ url, brand_slug: brand, gender: p.gender as 'men' | 'women' | 'unisex' | 'kids' | null, requested_by: user.id, message: `새 색상 후보 — ${c.colour}` })
    .select('id')
    .single();
  // 같은 주소가 이미 대기 중이면(23505) 그 요청에 맡긴다
  if (error && error.code !== '23505') return;
  await supabase.from('colour_candidates').update({ status: 'requested', intake_request_id: req?.id ?? null }).eq('id', id);
  revalidatePath(PATH);
}

/** 넣지 않기로 한다. 다시 보여도 후보로 올라오지 않는다 */
export async function ignoreColour(formData: FormData): Promise<void> {
  if (!(await requireAdmin())) return;
  const ids = formData.getAll('id').map(String).filter(Boolean);
  if (ids.length === 0) return;
  const supabase = await createClient();
  await supabase.from('colour_candidates').update({ status: 'ignored' }).in('id', ids).eq('status', 'new');
  revalidatePath(PATH);
}

/** 무시한 후보를 되돌린다 */
export async function restoreColour(formData: FormData): Promise<void> {
  if (!(await requireAdmin())) return;
  const id = String(formData.get('id') ?? '');
  if (!id) return;
  const supabase = await createClient();
  await supabase.from('colour_candidates').update({ status: 'new' }).eq('id', id).eq('status', 'ignored');
  revalidatePath(PATH);
}
