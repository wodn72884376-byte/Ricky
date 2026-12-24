'use client';

import { startTransition, useActionState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ADMIN_BUTTON_INVERTED, ADMIN_CONTROL, Field, FormMessage } from '@/components/admin/admin-ui';
import { PURCHASE_SOURCE_KO } from '@/lib/admin/labels';
import { addPurchase } from './actions';
import type { PurchasePrefill } from './purchase-input';
import { IDLE } from './state';

export function PurchaseForm({
  today,
  defaultHandling,
  gstPercent,
  prefill,
}: {
  today: string;
  defaultHandling: string;
  gstPercent: string;
  prefill: { values: PurchasePrefill; dropped: string[] } | null;
}) {
  const [state, action, pending] = useActionState(addPurchase, IDLE);
  const ref = useRef<HTMLFormElement>(null);
  const values = prefill?.values ?? {};

  // 저장되면 다음 영수증을 바로 칠 수 있게 비운다.
  useEffect(() => {
    if (state.status === 'ok') ref.current?.reset();
  }, [state]);

  // 주소로 채운 폼은 비워도 같은 값이 다시 찬다. 폼을 치워 두 번 누르지 않게 한다.
  if (prefill && state.status === 'ok') {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
        <FormMessage state={state} />
        <Link href="/admin/purchases" className="flex h-11 items-center text-meta text-ink underline underline-offset-4">
          새 매입 적기
        </Link>
      </div>
    );
  }

  return (
    <form
      ref={ref}
      action={action}
      // React 는 action 이 끝나면 실패해도 입력을 비운다. 직접 보내서 고칠 값을 남겨 둔다.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="mt-5 flex flex-col gap-5"
    >
      {prefill && (
        <p className="text-meta text-muted-text">
          주문에서 가져온 값입니다. 단가와 수량이 영수증과 맞는지 확인하고 기록해 주십시오.
          {prefill.dropped.length > 0 && ` 읽지 못해 비워 둔 칸: ${prefill.dropped.join(', ')}`}
        </p>
      )}
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
        <Field label="SKU">
          <input name="sku" required defaultValue={values.sku} placeholder="X000010932-GRAPHITE-BLACK-M" className={`${ADMIN_CONTROL} font-mono`} />
        </Field>
        <Field label="수량">
          <input name="qty" required defaultValue={values.qty ?? '1'} inputMode="numeric" className={`${ADMIN_CONTROL} tabular-nums`} />
        </Field>
        <Field label="단가 (CAD, GST 제외)" hint={`GST ${gstPercent}%는 자동으로 붙습니다.`}>
          <input name="unit_cost" required defaultValue={values.unit_cost} inputMode="decimal" placeholder="459.99" className={`${ADMIN_CONTROL} tabular-nums`} />
        </Field>
        <Field label="매입처">
          <select name="source" defaultValue={values.source ?? 'official_online'} className={ADMIN_CONTROL}>
            {Object.entries(PURCHASE_SOURCE_KO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="공식몰 주문번호" hint="메모 앞에 함께 저장됩니다.">
          <input name="official_order_no" autoComplete="off" className={`${ADMIN_CONTROL} font-mono`} />
        </Field>
        <Field label="매입일 (캘거리 날짜)">
          <input type="date" name="purchased_at" defaultValue={today} required className={ADMIN_CONTROL} />
        </Field>
        <Field label="RICKY 주문번호" hint="카드 결제 주문만 연결됩니다. 스마트스토어 주문은 메모에 적어 주십시오.">
          <input name="order_no" defaultValue={values.order_no} placeholder="R260831-7F3K9Q" className={`${ADMIN_CONTROL} font-mono`} />
        </Field>
        <Field label="배대지 수수료 (CAD)">
          <input name="handling_fee" defaultValue={defaultHandling} inputMode="decimal" className={`${ADMIN_CONTROL} tabular-nums`} />
        </Field>
        <Field label="메모">
          <input name="note" maxLength={400} placeholder="스마트스토어 주문 2026100912345" className={ADMIN_CONTROL} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="submit" disabled={pending} className={ADMIN_BUTTON_INVERTED}>
          {pending ? '기록 중' : '매입 기록'}
        </button>
        <FormMessage state={state} />
        {state.confirmKey && (
          <label key={state.confirmKey} className="flex min-h-11 items-center gap-2 text-meta text-ink">
            <input type="checkbox" name="confirm" value={state.confirmKey} className="size-4 accent-ink" />
            맞습니다. 그대로 기록합니다
          </label>
        )}
      </div>
    </form>
  );
}
