'use server';

import { revalidatePath } from 'next/cache';
import { publishBlockers, type AdminProductRow } from '@/lib/admin/product-row';
import { requireAdmin } from '@/lib/admin/guard';
import { createClient } from '@/lib/supabase/server';
import type { ProductStatus } from '@/lib/supabase/types';
import { STATUS_LABEL } from './state';
import type { BulkState } from './bulk-state';

const STATUSES: ProductStatus[] = ['active', 'draft', 'paused', 'archived'];

/**
 * 고른 상품들의 판매 상태를 한 번에 바꾼다.
 *
 * **판매 중(active)은 고시 항목이 다 찬 상품만 바뀐다.** DB 제약(products_disclosure_complete)이
 * 어차피 막지만, 한 건이 걸리면 한 번에 보낸 묶음 전체가 실패한다. 그래서 먼저 걸러서
 * 되는 것만 바꾸고, 안 되는 것은 이름과 빠진 항목을 돌려준다 — 목록 표의 '게시 조건' 열과 같은 판단이다.
 */
export async function bulkSetStatus(_prev: BulkState, formData: FormData): Promise<BulkState> {
  if (!(await requireAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const ids = [...new Set(formData.getAll('ids').map(String).filter(Boolean))];
  const next = String(formData.get('status') ?? '') as ProductStatus;
  if (ids.length === 0) return { status: 'error', message: '바꿀 상품을 하나 이상 골라 주십시오.' };
  if (ids.length > 200) return { status: 'error', message: '한 번에 200개까지 바꿀 수 있습니다.' };
  if (!STATUSES.includes(next)) return { status: 'error', message: '바꿀 상태를 골라 주십시오.' };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .select('id, name, slug, category, gender, status, featured_rank, shipping_krw, smartstore_url, official_url, origin_country, origin_note, material, care, manufacturer, as_contact')
    .in('id', ids);
  if (error || !data) return { status: 'error', message: '상품을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  const skipped: string[] = [];
  const ok: string[] = [];
  for (const row of data as unknown as AdminProductRow[]) {
    if (row.status === next) continue; // 이미 그 상태다
    if (next === 'active') {
      const missing = publishBlockers(row);
      if (missing.length) {
        skipped.push(`${row.name} — ${missing.join(' · ')} 없음`);
        continue;
      }
    }
    ok.push(row.id);
  }

  if (ok.length > 0) {
    const { error: upErr } = await supabase.from('products').update({ status: next }).in('id', ok);
    if (upErr) return { status: 'error', message: `${STATUS_LABEL[next]}(으)로 바꾸지 못했습니다. 잠시 후 다시 시도해 주십시오.` };
  }

  revalidatePath('/admin/products');
  return { status: 'ok', changed: ok.length, skipped };
}
