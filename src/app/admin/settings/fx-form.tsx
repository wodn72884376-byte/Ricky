'use client';

import { useActionState } from 'react';
import { ADMIN_BUTTON, ADMIN_CONTROL, Field, FormMessage } from '@/components/admin/admin-ui';
import { addFxRate } from './actions';
import { IDLE } from './state';

export function FxForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(addFxRate, IDLE);

  return (
    <form action={action} className="mt-5 flex flex-wrap items-end gap-3">
      <Field label="통화쌍">
        <select name="pair" defaultValue="CAD/KRW" className={ADMIN_CONTROL}>
          <option value="CAD/KRW">CAD/KRW</option>
          <option value="USD/KRW">USD/KRW</option>
        </select>
      </Field>
      <Field label="출처">
        <select name="source" defaultValue="market" className={ADMIN_CONTROL}>
          <option value="market">시장환율 — 원가 계산용</option>
          <option value="customs_notice">관세청 고시 — 관세 안내용</option>
        </select>
      </Field>
      <Field label="환율">
        <input name="rate" inputMode="decimal" placeholder="1012.35" required className={`${ADMIN_CONTROL} w-36 tabular-nums`} />
      </Field>
      <Field label="적용일">
        <input type="date" name="effective_date" defaultValue={today} required className={ADMIN_CONTROL} />
      </Field>
      <button type="submit" disabled={pending} className={ADMIN_BUTTON}>
        {pending ? '기록 중' : '기록'}
      </button>
      <div className="basis-full">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
