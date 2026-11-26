'use server';

import { revalidatePath } from 'next/cache';
import { findRegistered, parseIntakeLines, type RegisteredProduct } from '@/lib/admin/intake';
import { requireAdmin } from '@/lib/admin/guard';
import { createClient } from '@/lib/supabase/server';
import type { IntakeFormState } from './state';

const GENDERS = ['men', 'women', 'unisex', 'kids'] as const;

/**
 * 공식몰 URL 을 등록 대기열에 넣는다. 받아 오는 일은 수집 PC 의 감시 서비스가 한다.
 * 이미 대기 중인 주소는 다시 넣지 않는다(부분 유니크 인덱스) — 그 줄은 건너뛰었다고 알린다.
 */
export async function queueIntake(_prev: IntakeFormState, formData: FormData): Promise<IntakeFormState> {
  const user = await requireAdmin();
  if (!user) return { status: 'error', message: '권한이 없습니다.' };

  const lines = parseIntakeLines(String(formData.get('urls') ?? ''));
  const genderRaw = String(formData.get('gender') ?? '');
  const gender = (GENDERS as readonly string[]).includes(genderRaw) ? (genderRaw as (typeof GENDERS)[number]) : null;

  const skipped = lines.filter((l) => !l.ok).map((l) => (l.ok ? '' : `${l.input} — ${l.reason}`));
  const good = lines.flatMap((l) => (l.ok ? [l] : []));
  if (good.length === 0) {
    return { status: 'error', message: skipped.length ? '등록할 수 있는 주소가 없습니다.' : '공식몰 상품 주소를 한 줄에 하나씩 붙여넣어 주십시오.', skipped };
  }
  if (good.length > 30) return { status: 'error', message: '한 번에 30개까지 넣을 수 있습니다.' };

  const supabase = await createClient();

  // 이미 등록된 상품의 주소는 넣지 않는다. 같은 상품의 다른 주소는 감시 서비스가 코드로 다시 본다.
  const [{ data: rows }, { data: vrows }] = await Promise.all([
    supabase.from('products').select('id, slug, name, official_url'),
    supabase.from('product_variants').select('product_id, official_url').not('official_url', 'is', null),
  ]);
  const variantUrls = new Map<string, string[]>();
  for (const v of vrows ?? []) {
    if (v.official_url) variantUrls.set(v.product_id, [...(variantUrls.get(v.product_id) ?? []), v.official_url]);
  }
  const registered: RegisteredProduct[] = (rows ?? []).map((p) => ({
    slug: p.slug,
    name: p.name,
    urls: [p.official_url, ...(variantUrls.get(p.id) ?? [])].filter((u): u is string => !!u),
  }));

  let added = 0;
  for (const l of good) {
    const hit = findRegistered(l.url, registered);
    if (hit) {
      skipped.push(`${l.url} — 이미 등록된 상품입니다 (${hit.name}).`);
      continue;
    }
    const { error } = await supabase
      .from('intake_requests')
      .insert({ url: l.url, brand_slug: l.brand, gender, requested_by: user.id });
    if (!error) added += 1;
    else if (error.code === '23505') skipped.push(`${l.url} — 이미 대기열에 있습니다.`);
    else skipped.push(`${l.url} — 저장하지 못했습니다.`);
  }

  revalidatePath('/admin/products/intake');
  return { status: 'ok', added, skipped };
}

/** 실패한 요청을 다시 대기열에 넣는다. 감시 서비스가 5분 안에 다시 받는다 */
export async function retryIntake(formData: FormData): Promise<void> {
  if (!(await requireAdmin())) return;
  const id = String(formData.get('id') ?? '');
  if (!id) return;
  const supabase = await createClient();
  await supabase
    .from('intake_requests')
    .update({ status: 'queued', message: '다시 시도 — 대기 중', finished_at: null })
    .eq('id', id)
    .eq('status', 'failed');
  revalidatePath('/admin/products/intake');
}
