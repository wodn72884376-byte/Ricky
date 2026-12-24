'use client';

import { startTransition, useActionState } from 'react';
import { ADMIN_BUTTON, ADMIN_CONTROL, Field, FormMessage } from '@/components/admin/admin-ui';
import { addFxRate } from './actions';
import { IDLE } from './state';

export function FxForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(addFxRate, IDLE);

  return (
    <form
      action={action}
      // React 는 action 이 끝나면 실패해도 입력을 되돌린다. 직접 보내서 고칠 값을 남겨 둔다.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="mt-5 flex flex-wrap items-end gap-3"
    >
      {/* 읽는 쪽이 쓰는 짝은 둘뿐이다. 통화쌍과 출처를 따로 고르면 아무 데도 안 쓰이는 기록이 생긴다 */}
      <Field label="환율 종류">
        <select name="pair" defaultValue="USD/KRW" className={`${ADMIN_CONTROL} max-w-full`}>
          <option value="USD/KRW">USD/KRW 관세청 고시 — 관세 안내용</option>
          <option value="CAD/KRW">CAD/KRW 시장환율 — 순이익 계산용</option>
        </select>
      </Field>
      <Field label="환율">
        <input name="rate" inputMode="decimal" placeholder="1319.44" required className={`${ADMIN_CONTROL} w-36 tabular-nums`} />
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
