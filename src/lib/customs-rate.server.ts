import 'server-only';

import { unstable_cache } from 'next/cache';
import { hasSupabaseEnv } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { FALLBACK_CUSTOMS_RATE, kstDate, pickCustomsRate, type CustomsRate } from './customs-rate';

/** 새 환율을 적으면 바로 비운다 (`admin/settings/actions.ts`) */
export const CUSTOMS_RATE_TAG = 'customs-rate';

/**
 * `fx_rates` 는 고객 롤이 읽지 못한다(관리자 정책만 있다) — 원가용 시장환율이 같은 표에 있기 때문이다.
 * 그래서 서비스 롤로 읽되 **USD/KRW 고시환율만** 고른다. 이 값은 관세청이 공개하는 숫자라 고객에게 보여도 된다.
 */
const load = unstable_cache(
  async (today: string): Promise<CustomsRate> => {
    const { data, error } = await createAdminClient()
      .from('fx_rates')
      .select('rate, effective_date')
      .eq('pair', 'USD/KRW')
      .eq('source', 'customs_notice')
      .lte('effective_date', today)
      .order('effective_date', { ascending: false })
      .limit(1);
    // 실패를 캐시하지 않으려고 던진다
    if (error) throw new Error(error.message);
    return pickCustomsRate(data ?? [], today);
  },
  ['customs-rate'],
  { revalidate: 600, tags: [CUSTOMS_RATE_TAG] },
);

/** 지금 쓸 관세 안내용 환율. 못 읽으면 기준값 — 세액 안내가 화면을 죽이지 않는다. */
export async function loadCustomsRate(): Promise<CustomsRate> {
  if (!hasSupabaseEnv()) return FALLBACK_CUSTOMS_RATE;
  try {
    return await load(kstDate());
  } catch {
    return FALLBACK_CUSTOMS_RATE;
  }
}
