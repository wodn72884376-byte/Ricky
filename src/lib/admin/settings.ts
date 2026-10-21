import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';

/**
 * 운영 화면이 읽는 설정값. 원본은 `settings` 테이블(20260825000002_seed.sql)이고,
 * 행이 없거나 모양이 다르면 시드와 같은 기본값으로 떨어진다 — 화면이 죽지 않게.
 */
export type OpsSettings = {
  /** 공급처 재고 신선도 임계(시간). 규칙 6 */
  freshnessHours: number;
  /** 이 횟수 이상 연속 실패하면 경보 */
  maxFail: number;
  /** 알버타 GST */
  gstRate: number;
  /** 배대지 검수·재포장 건당 수수료(cent) */
  handlingFeeCents: number;
};

export const DEFAULT_OPS_SETTINGS: OpsSettings = {
  freshnessHours: 6,
  maxFail: 3,
  gstRate: 0.05,
  handlingFeeCents: 600,
};

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export async function loadOpsSettings(supabase: SupabaseClient<Database>): Promise<OpsSettings> {
  const { data } = await supabase.from('settings').select('key, value').in('key', ['stock_freshness', 'monitor', 'pricing']);
  const byKey = Object.fromEntries((data ?? []).map((r) => [r.key, obj(r.value)]));
  const d = DEFAULT_OPS_SETTINGS;
  return {
    freshnessHours: num(byKey.stock_freshness?.hours, d.freshnessHours),
    maxFail: num(byKey.monitor?.max_fail_before_alert, d.maxFail),
    gstRate: num(byKey.pricing?.gst_rate, d.gstRate),
    handlingFeeCents: num(byKey.pricing?.handling_fee_cad_cents, d.handlingFeeCents),
  };
}
