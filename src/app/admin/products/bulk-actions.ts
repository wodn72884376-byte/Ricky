'use server';

import { revalidatePath } from 'next/cache';
import { refreshStore } from '@/lib/admin/refresh-store';
import { publishBlockers, type AdminProductRow } from '@/lib/admin/product-row';
import { requireAdmin } from '@/lib/admin/guard';
import { createClient } from '@/lib/supabase/server';
import type { ProductStatus } from '@/lib/supabase/types';
import { STATUS_LABEL } from './state';
import { PRODUCT_LIST_MAX, type BulkState } from './bulk-state';

/** id 목록은 요청 주소에 실린다. 전체를 한 번에 보내면 주소가 너무 길어 거절당한다 */
const CHUNK = 100;
const chunks = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) => ids.slice(i * CHUNK, (i + 1) * CHUNK));

const STATUSES: ProductStatus[] = ['active', 'draft', 'paused', 'archived'];

/**
 * 고른 상품들의 판매 상태를 한 번에 바꾼다.
 *
 * **판매 중(active)은 고시 항목이 다 찬 상품만 바뀐다.** DB 제약(products_disclosure_complete)이
 * 어차피 막지만, 한 건이 걸리면 한 번에 보낸 묶음 전체가 실패한다. 그래서 먼저 걸러서
 * 되는 것만 바꾸고, 안 되는 것은 이름과 빠진 항목을 돌려준다 — 목록 표의 '게시 조건' 열과 같은 판단이다.
 *
 * 보관한 상품은 일괄로 판매 중이 되지 않는다. 일부러 내린 상품이 '전체 선택' 에 섞여 되살아난다.
 */
export async function bulkSetStatus(_prev: BulkState, formData: FormData): Promise<BulkState> {
  if (!(await requireAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const ids = [...new Set(formData.getAll('ids').map(String).filter(Boolean))];
  const next = String(formData.get('status') ?? '') as ProductStatus;
  if (ids.length === 0) return { status: 'error', message: '바꿀 상품을 하나 이상 골라 주십시오.' };
  if (ids.length > PRODUCT_LIST_MAX) return { status: 'error', message: `한 번에 ${PRODUCT_LIST_MAX}개까지 바꿀 수 있습니다.` };
  if (!STATUSES.includes(next)) return { status: 'error', message: '바꿀 상태를 골라 주십시오.' };

  const supabase = await createClient();
  const pages = await Promise.all(
    chunks(ids).map((part) =>
      supabase
        .from('products')
        .select('id, name, slug, category, gender, status, featured_rank, shipping_krw, smartstore_url, official_url, origin_country, origin_note, material, care, manufacturer, as_contact')
        .in('id', part),
    ),
  );
  if (pages.some((r) => r.error)) return { status: 'error', message: '상품을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  const skipped: string[] = [];
  const ok: string[] = [];
  for (const row of pages.flatMap((r) => r.data ?? []) as unknown as AdminProductRow[]) {
    if (row.status === next) continue; // 이미 그 상태다
    if (next === 'active') {
      if (row.status === 'archived') {
        skipped.push(`${row.name} — 보관한 상품입니다. 수정 화면에서 바꿔 주십시오`);
        continue;
      }
      const missing = publishBlockers(row);
      if (missing.length) {
        skipped.push(`${row.name} — ${missing.join(' · ')} 없음`);
        continue;
      }
    }
    ok.push(row.id);
  }

  let changed = 0;
  for (const part of chunks(ok)) {
    const { error } = await supabase.from('products').update({ status: next }).in('id', part);
    if (error) {
      revalidatePath('/admin/products');
      refreshStore();
      return { status: 'error', message: `${ok.length}개 중 ${changed}개만 ${STATUS_LABEL[next]}(으)로 바꿨습니다. 나머지는 잠시 후 다시 시도해 주십시오.` };
    }
    changed += part.length;
  }

  revalidatePath('/admin/products');
  refreshStore();
  return { status: 'ok', changed, skipped };
}
