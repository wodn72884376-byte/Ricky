'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { CUSTOMS_RATE_TAG } from '@/lib/customs-rate.server';
import { applySettingInput } from '@/lib/admin/ops';
import { requireAdmin } from '@/lib/admin/guard';
import { createClient } from '@/lib/supabase/server';
import type { FormState } from './state';

/**
 * 설정 한 묶음(키 하나)을 저장한다.
 *
 * 폼에서 온 값을 그대로 jsonb 에 넣지 않는다. 지금 저장된 값을 다시 읽어 **그 모양과 타입에
 * 맞춰서만** 바꾼다(`applySettingInput`) — 숫자 칸에 글자를 넣거나 새 키를 심을 수 없다.
 */
export async function saveSetting(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await requireAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const key = String(formData.get('__key') ?? '');
  if (!key) return { status: 'error', message: '설정을 찾을 수 없습니다.' };

  const input: Record<string, string> = {};
  for (const [name, value] of formData.entries()) {
    if (!name.startsWith('__') && typeof value === 'string') input[name] = value;
  }

  const supabase = await createClient();
  const { data: row } = await supabase.from('settings').select('value').eq('key', key).maybeSingle();
  if (!row) return { status: 'error', message: '설정을 찾을 수 없습니다.' };

  const next = applySettingInput(row.value, input);
  if (!next.ok) return { status: 'error', message: `숫자로 적어 주십시오: ${next.path}` };

  const { error } = await supabase.from('settings').update({ value: next.value as never }).eq('key', key);
  if (error) return { status: 'error', message: '저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  revalidatePath('/admin', 'layout');
  return { status: 'ok', message: '저장했습니다.' };
}

/** 통화쌍마다 출처가 하나다 — 원가용은 시장환율, 관세 안내용은 관세청 고시 */
const FX_SOURCE: Record<string, string> = { 'CAD/KRW': 'market', 'USD/KRW': 'customs_notice' };

/**
 * 환율 한 건 기록. 덮어쓰지 않고 쌓는다 — 주문은 그 시점 값을 스냅샷으로 가진다(규칙 7).
 * 원가용(market)과 관세 안내용(customs_notice)을 분리해 저장한다.
 */
export async function addFxRate(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await requireAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const pair = String(formData.get('pair') ?? '');
  const source = Object.hasOwn(FX_SOURCE, pair) ? FX_SOURCE[pair] : undefined;
  const rateRaw = String(formData.get('rate') ?? '').trim().replace(/,/g, '');
  const date = String(formData.get('effective_date') ?? '');

  if (!source) return { status: 'error', message: '환율 종류를 골라 주십시오.' };
  if (!/^\d+(\.\d{1,6})?$/.test(rateRaw) || Number(rateRaw) <= 0) {
    return { status: 'error', message: '환율은 0보다 큰 숫자로, 소수 여섯째 자리까지 적어 주십시오.' };
  }
  if (pair === 'USD/KRW' && (Number(rateRaw) < 800 || Number(rateRaw) > 2500)) {
    return { status: 'error', message: 'USD/KRW 환율이 맞는지 확인해 주십시오. 예: 1319.44' };
  }
  // 달러 환율을 캐나다 달러 칸에 적으면 순이익이 30% 넘게 어긋난다
  if (pair === 'CAD/KRW' && (Number(rateRaw) < 600 || Number(rateRaw) > 1250)) {
    return { status: 'error', message: 'CAD/KRW 환율이 맞는지 확인해 주십시오. 예: 960.50' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { status: 'error', message: '적용일을 골라 주십시오.' };

  const supabase = await createClient();
  const { error } = await supabase
    .from('fx_rates')
    .insert({ pair, source, rate: Number(rateRaw), effective_date: date });
  if (error) {
    // (pair, source, effective_date) 유니크 — 같은 날 같은 출처는 한 번만
    if (error.code === '23505') return { status: 'error', message: '그 날짜·출처의 환율이 이미 있습니다.' };
    return { status: 'error', message: '저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };
  }

  updateTag(CUSTOMS_RATE_TAG); // 고객 화면의 예상 세액이 바로 새 값을 쓰게
  revalidatePath('/admin/settings');
  return { status: 'ok', message: `${pair} ${rateRaw} 기록했습니다.` };
}
