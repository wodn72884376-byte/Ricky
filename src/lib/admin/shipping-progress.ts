/**
 * 주문 상세의 배송 진행 입력 — 출고일 · 통관 상태 · 도착일 (순수 함수).
 *
 * 날짜는 시각 없이 하루 단위다. UTC 정오로 저장하면 캘거리(새벽 5~6시)와 한국(밤 9시)에서
 * 같은 날짜로 읽힌다 — 고객 화면은 한국 시간, 운영자는 캘거리 시간이다.
 */
import type { CustomsStatus, OrderStatus } from '@/lib/supabase/types';

export type ShippingProgress = {
  shipped_at: string | null;
  customs_state: CustomsStatus;
  delivered_at: string | null;
};

const CUSTOMS: readonly CustomsStatus[] = ['not_started', 'list_clearance', 'formal_clearance', 'held', 'cleared'];
const DAY_MS = 86_400_000;

/** `2026-12-24` → 그날 UTC 정오. 빈칸은 null, 없는 날짜는 undefined */
function parseDay(raw: string): string | null | undefined {
  if (raw === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const iso = `${raw}T12:00:00.000Z`;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.toISOString() === iso ? iso : undefined;
}

/** date 입력칸에 넣을 값 */
export function dayInput(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

export function parseShippingProgress(
  input: { shippedOn: string; customs: string; deliveredOn: string },
  placedAt: string,
  now: Date = new Date(),
): { ok: true; value: ShippingProgress } | { ok: false; message: string } {
  const fail = (message: string) => ({ ok: false as const, message });
  const shipped = parseDay(input.shippedOn.trim());
  const delivered = parseDay(input.deliveredOn.trim());
  if (shipped === undefined || delivered === undefined) return fail('날짜를 다시 골라 주십시오.');

  const customs = input.customs as CustomsStatus;
  if (!CUSTOMS.includes(customs)) return fail('통관 상태를 다시 골라 주십시오.');

  // 한국이 캘거리보다 최대 하루 앞선다. 한국 날짜로 적은 오늘까지 받는다
  const latest = now.getTime() + DAY_MS;
  if ((shipped && Date.parse(shipped) > latest) || (delivered && Date.parse(delivered) > latest)) {
    return fail('아직 오지 않은 날짜입니다.');
  }
  if (shipped && Date.parse(shipped) < Date.parse(placedAt) - DAY_MS) return fail('출고일이 주문일보다 빠릅니다.');
  if (!shipped && (delivered || customs !== 'not_started')) return fail('출고일부터 적어 주십시오.');
  if (shipped && delivered && delivered < shipped) return fail('도착일이 출고일보다 빠릅니다.');
  if (delivered && customs === 'held') return fail('통관 보류 상태로는 도착일을 적을 수 없습니다.');

  return { ok: true, value: { shipped_at: shipped, customs_state: customs, delivered_at: delivered } };
}

const FLOW: readonly OrderStatus[] = ['paid', 'sourcing', 'at_forwarder', 'shipped', 'in_customs', 'delivered'];

/**
 * 배송 기록에 맞는 주문 상태. 바꿀 것이 없으면 null.
 *
 * 앞으로만 옮긴다 — 날짜를 지우거나 고쳤다고 고객에게 보이는 단계가 뒤로 가면 안 된다.
 * 되돌리는 것은 「주문 상태」에서 직접 한다. 결제 전·취소·환불 주문은 건드리지 않는다.
 */
export function orderStatusFor(current: OrderStatus, p: ShippingProgress): OrderStatus | null {
  const next: OrderStatus | null = p.delivered_at
    ? 'delivered'
    : p.customs_state !== 'not_started'
      ? 'in_customs'
      : p.shipped_at
        ? 'shipped'
        : null;
  const from = FLOW.indexOf(current);
  return next && from >= 0 && FLOW.indexOf(next) > from ? next : null;
}
