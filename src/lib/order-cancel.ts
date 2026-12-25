import type { OrderStatus } from '@/lib/supabase/types';

/**
 * 주문 취소 규칙 (운영자 결정 2026-12-24, 순수 함수).
 *
 *   결제 완료(현지 구매 전)         → 고객이 누르면 바로 전액 환불
 *   현지 구매 · 검수·포장(인계 전)  → 요청만 접수, 운영자가 확인한 뒤 환불
 *   출고부터                        → 취소 없음, 받은 뒤 반품
 *
 * 주문은 고치지 않는다. 받는 분이나 옵션이 틀렸으면 취소하고 다시 주문한다.
 */

export type CancelFields = {
  status: OrderStatus;
  cancel_requested_at: string | null;
  cancel_declined_at: string | null;
};

const BEFORE_HANDOVER: readonly OrderStatus[] = ['paid', 'sourcing', 'at_forwarder'];
const AFTER_HANDOVER: readonly OrderStatus[] = ['shipped', 'in_customs', 'delivered'];

/** 취소 요청이 걸려 있을 수 있는 상태. 조회 필터가 `isCancelOpen` 과 같은 기준을 쓴다 */
export const CANCEL_OPEN_STATUSES: OrderStatus[] = [...BEFORE_HANDOVER];

/** 매입·출고 쪽으로 나아가는 상태. 취소 요청이 걸려 있으면 옮기지 못한다 */
export const FORWARD_STATUSES: readonly OrderStatus[] = ['sourcing', 'at_forwarder', ...AFTER_HANDOVER];

/** PostgREST `.or()` 조건 — 처리하지 않은 취소 요청이 없는 주문 */
export const NO_OPEN_CANCEL = 'cancel_requested_at.is.null,cancel_declined_at.not.is.null';

/** 처리하지 않은 취소 요청이 있는가. 이런 주문은 매입도 출고도 하지 않는다 */
export function isCancelOpen(o: CancelFields): boolean {
  return o.cancel_requested_at !== null && o.cancel_declined_at === null && BEFORE_HANDOVER.includes(o.status);
}

export type CancelView =
  /** 누르면 바로 취소·환불 */
  | 'instant'
  /** 누르면 요청 접수 */
  | 'request'
  /** 이미 눌렀고 처리 중 */
  | 'open'
  /** 운영자가 배송을 계속하기로 했다 */
  | 'declined'
  /** 특송사에 넘어갔다 */
  | 'too_late'
  /** 결제 전이거나 끝난 주문 */
  | 'none';

export function cancelView(o: CancelFields): CancelView {
  if (AFTER_HANDOVER.includes(o.status)) return 'too_late';
  if (!BEFORE_HANDOVER.includes(o.status)) return 'none';
  if (isCancelOpen(o)) return 'open';
  // 한 번 거절한 요청은 다시 받지 않는다. 남은 이야기는 1:1 문의로 한다
  if (o.cancel_declined_at !== null) return 'declined';
  return o.status === 'paid' ? 'instant' : 'request';
}

/** 사유는 고르게만 한다. 자유 입력을 받으면 이름·연락처·통관부호가 섞인다 */
export const CANCEL_REASONS = {
  changed_mind: '단순 변심',
  wrong_option: '사이즈나 색상을 잘못 고름',
  wrong_info: '받는 분 정보나 통관부호를 잘못 적음',
  other: '그 밖의 이유',
} as const;

export type CancelReason = keyof typeof CANCEL_REASONS;

export function isCancelReason(v: string): v is CancelReason {
  return Object.hasOwn(CANCEL_REASONS, v);
}

/** 운영자가 취소하지 않기로 했을 때 — 주문 화면과 메일이 같은 문장을 쓴다 */
export const CANCEL_DECLINED =
  '취소 요청을 확인했으며, 취소하지 않고 배송을 계속 진행합니다. 상품을 받으신 뒤 7일 이내에 반품으로 접수하실 수 있습니다. 궁금하신 점은 1:1 문의로 남겨 주시기 바랍니다.';

/** 고객 화면·약관·FAQ 가 같은 문장을 쓴다 */
export const CANCEL_TOO_LATE =
  '특송사에 인계된 뒤에는 배송을 멈출 수 없습니다. 상품을 받으신 뒤 7일 이내에 반품으로 접수해 주십시오. 단순 변심이면 왕복 국제 배송비는 고객님 부담입니다.';
