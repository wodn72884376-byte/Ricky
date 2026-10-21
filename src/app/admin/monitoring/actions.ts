'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/guard';
import { createClient } from '@/lib/supabase/server';

/**
 * 변동 이벤트를 확인 처리한다. 지우지 않는다 — 언제 누가 봤는지가 남아야 한다.
 * 가격 변동처럼 판매가 재산정이 필요한 건은 상품 화면에서 따로 손댄다. 여기서는 "봤다"만 기록한다.
 */
export async function resolveEvent(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  if (!user) return;

  const id = Number(formData.get('id'));
  if (!Number.isSafeInteger(id) || id <= 0) return;

  const supabase = await createClient();
  await supabase
    .from('listing_events')
    .update({ resolved_at: new Date().toISOString(), resolved_by: user.id })
    .eq('id', id)
    .is('resolved_at', null);

  revalidatePath('/admin/monitoring');
  revalidatePath('/admin/monitoring/events');
}
