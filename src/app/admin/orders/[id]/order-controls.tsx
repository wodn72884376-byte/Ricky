'use client';

import { startTransition, useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Field, SelectField } from '@/components/ui/field';
import { CUSTOMS_KO } from '@/lib/admin/labels';
import { ORDER_STATUS_KO } from '@/lib/orders';
import type { CustomsStatus, OrderStatus } from '@/lib/supabase/types';
import { declineCancel, saveFreight, saveShippingProgress, saveTracking, setOrderStatus } from './actions';
import { ORDER_ACTION_INITIAL } from './state';

const STATUS_OPTIONS = (Object.keys(ORDER_STATUS_KO) as OrderStatus[]).map((value) => ({
  value,
  label: ORDER_STATUS_KO[value],
}));

/**
 * 상태 전이.
 *
 * 다음 단계 버튼만 두지 않고 **전체 목록에서 고르게** 한다 — 운영자는 되돌리기도 하고,
 * 취소·환불처럼 흐름 밖으로도 나가야 한다. 잘못 눌러도 다시 바꿀 수 있는 조작이라
 * 확인 대화상자를 두지 않는다.
 */
export function StatusControl({ orderId, current, isCard }: { orderId: string; current: OrderStatus; isCard: boolean }) {
  // 카드 주문의 환불 완료는 Stripe 환불이 정한다 — 손으로 고르면 돈은 안 나갔는데 환불로 보인다
  const options = isCard && current !== 'refunded' ? STATUS_OPTIONS.filter((o) => o.value !== 'refunded') : STATUS_OPTIONS;
  const [state, action] = useActionState(setOrderStatus, ORDER_ACTION_INITIAL);

  return (
    <form action={action} className="mt-4 flex flex-wrap items-end gap-3">
      <input type="hidden" name="id" value={orderId} />
      {/* 구매하기·취소가 상태를 바꾸면 칸도 새 값으로 다시 그린다 */}
      <SelectField key={current} label="주문 상태" name="status" defaultValue={current} options={options} />
      <Submit idle="상태 바꾸기" busy="바꾸는 중…" />
      <Feedback state={state} />
    </form>
  );
}

/** 취소하지 않고 배송을 계속한다. 고객 화면에 그대로 보이므로 한 번 더 묻는다 */
export function DeclineCancelControl({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(declineCancel, ORDER_ACTION_INITIAL);
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <Button type="button" size="md" onClick={() => setAsking(true)}>
        취소하지 않고 배송 계속
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="id" value={orderId} />
      <p className="basis-full text-body text-ink">
        고객 화면에 「취소하지 않고 배송을 계속 진행합니다」로 보이고, 고객은 다시 취소를 누를 수 없습니다.
      </p>
      <Button type="submit" size="md" disabled={pending}>{pending ? '저장하는 중' : '배송 계속하기'}</Button>
      <Button type="button" size="md" disabled={pending} onClick={() => setAsking(false)}>돌아가기</Button>
      <Feedback state={state} />
    </form>
  );
}

/** 송장. 배송 행이 없으면 서버가 만든다 */
export function TrackingControl({
  orderId,
  carrier,
  trackingNo,
}: {
  orderId: string;
  carrier: string | null;
  trackingNo: string | null;
}) {
  const [state, action] = useActionState(saveTracking, ORDER_ACTION_INITIAL);

  return (
    <form action={action} className="mt-4 flex flex-wrap items-end gap-3">
      <input type="hidden" name="id" value={orderId} />
      <Field label="배송사" name="carrier" defaultValue={carrier ?? 'LTC'} />
      <Field
        label="송장번호"
        name="trackingNo"
        defaultValue={trackingNo ?? ''}
        placeholder="1234567890"
      />
      <Submit idle="송장 저장" busy="저장하는 중…" />
      <Feedback state={state} />
    </form>
  );
}

const CUSTOMS_OPTIONS = Object.entries(CUSTOMS_KO).map(([value, label]) => ({ value, label }));

/** 출고일 · 통관 · 도착일. 앞선 기록이면 서버가 주문 상태도 옮긴다 */
export function ProgressControl({
  orderId,
  shippedOn,
  customs,
  deliveredOn,
}: {
  orderId: string;
  shippedOn: string;
  customs: CustomsStatus;
  deliveredOn: string;
}) {
  const [state, action, pending] = useActionState(saveShippingProgress, ORDER_ACTION_INITIAL);

  return (
    // 저장된 값이 바뀌면 칸을 새 값으로 다시 그린다
    <form
      key={`${shippedOn}|${customs}|${deliveredOn}`}
      // `action` 으로 보내면 React 가 끝난 뒤 칸을 비운다. 날짜 하나를 잘못 적었다고 셋을 다시 적게 하지 않는다
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="mt-4 flex flex-wrap items-end gap-3"
    >
      <input type="hidden" name="id" value={orderId} />
      <Field label="출고일" name="shippedOn" type="date" defaultValue={shippedOn} />
      <SelectField label="통관 상태" name="customs" defaultValue={customs} options={CUSTOMS_OPTIONS} />
      <Field label="도착일" name="deliveredOn" type="date" defaultValue={deliveredOn} />
      <Button type="submit" variant="ghost" size="md" disabled={pending}>
        {pending ? '저장하는 중…' : '배송 단계 저장'}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

/** 실제로 낸 국제 운임. 비우면 기록을 지운다 — 리포트가 다시 추정값을 쓴다 */
export function FreightControl({ orderId, value }: { orderId: string; value: string }) {
  const [state, action] = useActionState(saveFreight, ORDER_ACTION_INITIAL);

  return (
    <form action={action} className="mt-4 flex flex-wrap items-end gap-3">
      <input type="hidden" name="id" value={orderId} />
      <Field label="실제 운임 (CAD)" name="freight" defaultValue={value} placeholder="18.50" inputMode="decimal" />
      <Submit idle="운임 저장" busy="저장하는 중…" />
      <Feedback state={state} />
    </form>
  );
}

function Submit({ idle, busy }: { idle: string; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="ghost" size="md" disabled={pending}>
      {pending ? busy : idle}
    </Button>
  );
}

function Feedback({ state }: { state: { status: string; message?: string } }) {
  if (state.status === 'idle' || !state.message) return null;
  return (
    <span
      role="status"
      className={state.status === 'error' ? 'text-meta text-error' : 'text-meta text-muted-text'}
    >
      {state.message}
    </span>
  );
}
