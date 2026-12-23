/**
 * 관세 안내용 고시환율(USD/KRW) 고르기 — 순수 함수 (PROJECT.md §5, CLAUDE.md 규칙 7).
 *
 * 관세청 고시환율은 일주일 단위로 바뀐다. 관리자 「설정 > 환율」에 적은 값 중 **오늘까지 적용이 시작된
 * 가장 최근 값**을 쓴다. 적은 값이 없으면 예전 기준값으로 떨어지고, 그 사실을 관리자 화면이 알린다.
 */
import { CUSTOMS_USD_KRW } from '@/lib/checkout';

export type CustomsRate = {
  /** 1달러 = n원 */
  rate: number;
  /** 적용 시작일(YYYY-MM-DD). null 이면 기록이 없어 기준값을 쓰는 중이다 */
  effectiveDate: string | null;
};

export const FALLBACK_CUSTOMS_RATE: CustomsRate = { rate: CUSTOMS_USD_KRW, effectiveDate: null };

/** 고시 주기(7일)를 넘기면 새 값을 적어야 한다 */
export const CUSTOMS_RATE_MAX_AGE_DAYS = 7;

export function pickCustomsRate(rows: { rate: number | string; effective_date: string }[], today: string): CustomsRate {
  const usable = rows
    // numeric 은 PostgREST 에서 문자열로 올 수 있다
    .map((r) => ({ rate: Number(r.rate), effectiveDate: r.effective_date }))
    .filter((r) => Number.isFinite(r.rate) && r.rate > 0 && r.effectiveDate <= today)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  return usable[0] ?? FALLBACK_CUSTOMS_RATE;
}

/** 새 고시환율을 적어야 하는가 — 기록이 없거나 적용일에서 7일이 지났다 */
export function customsRateStale(r: CustomsRate, today: string): boolean {
  if (!r.effectiveDate) return true;
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${r.effectiveDate}T00:00:00Z`)) / 86_400_000;
  return !(days < CUSTOMS_RATE_MAX_AGE_DAYS);
}

/** KST 오늘 (`YYYY-MM-DD`). 고시환율의 적용일은 한국 날짜다 */
export function kstDate(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
}
