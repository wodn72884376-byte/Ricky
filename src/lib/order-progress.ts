import { formatKoDate } from '@/lib/date';
import type { CustomsStatus, OrderStatus } from '@/lib/supabase/types';

/**
 * 고객 주문 화면의 배송 추적 (운영자 결정 2026-12-24, 순수 함수).
 */

export type StepDates = Partial<Record<OrderStatus, string>>;

/**
 * 단계별 날짜. 출고와 배송 완료는 운영자가 적은 날짜가 이긴다 —
 * 어제 나간 상품을 오늘 적으면 상태가 바뀐 날은 오늘이지만 출고일은 어제다.
 * 모르는 단계는 넣지 않는다.
 */
export function stepDates(
  events: { status: OrderStatus; entered_at: string }[],
  shipment: { shipped_at: string | null; delivered_at: string | null } | null,
): StepDates {
  const at: StepDates = {};
  for (const e of events) at[e.status] = e.entered_at;
  if (shipment?.shipped_at) at.shipped = shipment.shipped_at;
  if (shipment?.delivered_at) at.delivered = shipment.delivered_at;
  return Object.fromEntries(Object.entries(at).map(([k, v]) => [k, formatKoDate(v)]));
}

/** 지금 세관에 묶여 있는가. 주문이 다음 단계로 갔으면 옛 기록은 보지 않는다 */
export function isCustomsHeld(status: OrderStatus, customs: CustomsStatus | null | undefined): boolean {
  return status === 'in_customs' && customs === 'held';
}

export const CUSTOMS_HELD =
  '세관에서 통관이 보류되어 확인하고 있습니다. 받는 분의 이름과 연락처가 개인통관고유부호 발급 정보와 다르면 보류될 수 있습니다. 등록 정보가 다르다면 1:1 문의로 알려 주시기 바랍니다.';

/** 배송사 조회 화면. 아는 배송사가 아니면 null — 엉뚱한 화면으로 보내지 않는다 */
export function trackingPage(carrier: string | null): string | null {
  return carrier && /ltc|럭키/i.test(carrier) ? 'https://www.luckytransportcanada.com/air-tracking' : null;
}
