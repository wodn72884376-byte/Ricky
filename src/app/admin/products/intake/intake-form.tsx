'use client';

import { useActionState, useEffect, useRef } from 'react';
import { ADMIN_BUTTON_INVERTED, ADMIN_CONTROL, Field } from '@/components/admin/admin-ui';
import { queueIntake } from './actions';
import { INTAKE_IDLE } from './state';

export function IntakeForm() {
  const [state, action, pending] = useActionState(queueIntake, INTAKE_IDLE);
  const ref = useRef<HTMLFormElement>(null);

  // 넣은 주소는 지운다. 건너뛴 줄은 아래 목록이 이유와 함께 보여준다
  useEffect(() => {
    if (state.status === 'ok' && state.added > 0) ref.current?.reset();
  }, [state]);

  const skipped = state.status === 'idle' ? [] : (state.skipped ?? []);

  return (
    <form ref={ref} action={action} className="mt-5 flex flex-col gap-5">
      <Field label="공식몰 상품 주소" hint="한 줄에 하나씩, 30개까지. 캐나다 공식몰 상품 페이지 주소를 그대로 붙여넣으십시오.">
        <textarea
          name="urls"
          required
          rows={6}
          placeholder={'https://outlet.arcteryx.com/ca/en/shop/mens/sabre-sv-jacket-9910\nhttps://www.canadagoose.com/ca/en/crofton-hoodie-2226M.html'}
          className={`${ADMIN_CONTROL} h-auto py-3 font-mono text-meta leading-relaxed`}
        />
      </Field>
      <Field label="성별" hint="주소와 상품명으로 알 수 없을 때만 고르십시오.">
        <select name="gender" defaultValue="" className={`${ADMIN_CONTROL} w-48`}>
          <option value="">자동</option>
          <option value="men">남성</option>
          <option value="women">여성</option>
          <option value="unisex">공용</option>
          <option value="kids">아동</option>
        </select>
      </Field>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={ADMIN_BUTTON_INVERTED}>
          {pending ? '넣는 중' : '대기열에 넣기'}
        </button>
        {state.status === 'ok' && (
          <p role="status" className="text-meta text-ink">{state.added}개를 대기열에 넣었습니다.</p>
        )}
        {state.status === 'error' && (
          <p role="alert" className="text-meta text-error">{state.message}</p>
        )}
      </div>
      {skipped.length > 0 && (
        <ul className="flex flex-col gap-1 border-t border-outline pt-4 text-meta text-muted-text">
          {skipped.map((s) => <li key={s} className="break-all">건너뜀 · {s}</li>)}
        </ul>
      )}
    </form>
  );
}
