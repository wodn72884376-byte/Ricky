'use client';

import { useActionState, useRef, useEffect } from 'react';
import { ADMIN_BUTTON_INVERTED, ADMIN_CONTROL, Field, FormMessage } from '@/components/admin/admin-ui';
import { PURCHASE_SOURCE_KO } from '@/lib/admin/labels';
import { addPurchase } from './actions';
import { IDLE } from './state';

export function PurchaseForm({ today, defaultHandling, gstPercent }: { today: string; defaultHandling: string; gstPercent: string }) {
  const [state, action, pending] = useActionState(addPurchase, IDLE);
  const ref = useRef<HTMLFormElement>(null);

  // 저장되면 다음 영수증을 바로 칠 수 있게 비운다. 실패하면 입력을 지키기 위해 그대로 둔다.
  useEffect(() => {
    if (state.status === 'ok') ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={action} className="mt-5 flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2 xl:grid-cols-4">
        <Field label="SKU">
          <input name="sku" required placeholder="X000010932-GRAPHITE-BLACK-M" className={`${ADMIN_CONTROL} font-mono`} />
        </Field>
        <Field label="수량">
          <input name="qty" required defaultValue="1" inputMode="numeric" className={`${ADMIN_CONTROL} tabular-nums`} />
        </Field>
        <Field label="단가 (CAD, GST 제외)" hint={`GST ${gstPercent}%는 자동으로 붙습니다.`}>
          <input name="unit_cost" required inputMode="decimal" placeholder="459.99" className={`${ADMIN_CONTROL} tabular-nums`} />
        </Field>
        <Field label="배대지 수수료 (CAD)">
          <input name="handling_fee" defaultValue={defaultHandling} inputMode="decimal" className={`${ADMIN_CONTROL} tabular-nums`} />
        </Field>
        <Field label="매입처">
          <select name="source" defaultValue="official_store" className={ADMIN_CONTROL}>
            {Object.entries(PURCHASE_SOURCE_KO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="매입일">
          <input type="date" name="purchased_at" defaultValue={today} required className={ADMIN_CONTROL} />
        </Field>
        <Field label="주문번호" hint="DB에 있는 주문만 연결됩니다. 스마트스토어 주문은 메모에 적어 주십시오.">
          <input name="order_no" placeholder="R260831-7F3K9Q" className={`${ADMIN_CONTROL} font-mono`} />
        </Field>
        <Field label="메모">
          <input name="note" placeholder="스마트스토어 주문 2026100912345, 영수증 #1234" className={ADMIN_CONTROL} />
        </Field>
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={ADMIN_BUTTON_INVERTED}>
          {pending ? '기록 중' : '매입 기록'}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
