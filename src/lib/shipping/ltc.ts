/**
 * LTC럭키운송 실제 운임 — 우리가 내는 돈이다. 고객이 내는 배송비(competitorShippingKrw)와 다르다.
 *
 * 출처: LTC 항공택배팀 메일 (2026-12-24 운영자 전달), 드랍박스 계약.
 *   첫 500g $9.99, 추가 500g마다 $3.75. 일반통관(USD 150 초과)이면 통관비 $3.
 *   무게는 실무게와 부피무게(cm³ ÷ 6000) 중 큰 값.
 * 원가 정보다 — 고객 화면에 쓰지 않는다 (CLAUDE.md 규칙 1).
 */
import { chargeableWeightG, type Dimensions } from '@/lib/shipping';

export const LTC_DROPBOX = {
  volumetricDivisor: 6000,
  stepG: 500,
  firstStepCadCents: 999,
  nextStepCadCents: 375,
  formalClearanceCadCents: 300,
} as const;

/** 한 상자의 LTC 청구액 (CAD 센트) */
export function ltcFreightCadCents(input: { actualWeightG: number; dims?: Dimensions; formalClearance: boolean }): number {
  const r = LTC_DROPBOX;
  const weight = chargeableWeightG(input.actualWeightG, input.dims, r.volumetricDivisor);
  if (!(weight > 0)) throw new Error('weight must be > 0');
  const steps = Math.ceil(weight / r.stepG);
  return r.firstStepCadCents + (steps - 1) * r.nextStepCadCents + (input.formalClearance ? r.formalClearanceCadCents : 0);
}
