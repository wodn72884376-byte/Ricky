'use client';

import { useActionState } from 'react';
import { ADMIN_BUTTON, FormMessage } from '@/components/admin/admin-ui';
import { linkPaymentIssue, resolvePaymentIssue, type ResolveState } from './actions';

const IDLE: ResolveState = { status: 'idle' };

/** 결제를 주문에 잇고 결제 완료로 되살린다. 확인은 서버가 Stripe 에서 다시 한다 */
export function LinkIssue({ id }: { id: string }) {
  const [state, action, pending] = useActionState(linkPaymentIssue, IDLE);
  return (
    <form action={action} className="flex shrink-0 flex-col items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className={ADMIN_BUTTON}>{pending ? '연결하는 중' : '주문에 연결'}</button>
      <FormMessage state={state} />
    </form>
  );
}

export function ResolveIssue({ id }: { id: string }) {
  const [state, action, pending] = useActionState(resolvePaymentIssue, IDLE);
  return (
    <form action={action} className="flex shrink-0 flex-col items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className={ADMIN_BUTTON}>처리함</button>
      <FormMessage state={state} />
    </form>
  );
}
