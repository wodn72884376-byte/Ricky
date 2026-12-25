'use client';

import { useActionState, useState } from 'react';
import { ADMIN_BUTTON, ADMIN_BUTTON_INVERTED, ADMIN_CONTROL, Field, FormMessage } from '@/components/admin/admin-ui';
import { formatKrw } from '@/lib/money';
import { parseKrw } from '@/lib/stripe-settlement';
import { requestRefund } from './refund-actions';
import { ORDER_ACTION_INITIAL } from './state';

/**
 * Stripe 환불. 돈이 나가고 되돌릴 수 없어서 **금액 적기 → 확인 → 실행** 두 단계다.
 * 확인 단계를 열 때마다 요청 번호를 새로 만든다 — 같은 확인 화면에서 두 번 눌러도 한 번만 환불된다.
 */
export function RefundControl({ orderId, orderNo, remainingKrw, defaultNote = '' }: { orderId: string; orderNo: string; remainingKrw: number; defaultNote?: string }) {
  const [state, action, pending] = useActionState(requestRefund, ORDER_ACTION_INITIAL);
  const [amount, setAmount] = useState(remainingKrw.toLocaleString('ko-KR'));
  const [note, setNote] = useState(defaultNote);
  const [problem, setProblem] = useState('');
  const [requestId, setRequestId] = useState<string | null>(null);

  if (state.status === 'ok') return <div className="mt-6"><FormMessage state={state} /></div>;

  const won = parseKrw(amount);

  if (requestId === null || won === null) {
    return (
      <form
        className="mt-6 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (won === null) return setProblem('환불 금액을 원 단위 숫자로 적어 주십시오.');
          if (won > remainingKrw) return setProblem(`환불할 수 있는 금액은 ${formatKrw(remainingKrw)}입니다.`);
          if (!note.trim()) return setProblem('환불 사유를 적어 주십시오.');
          setProblem('');
          setRequestId(crypto.randomUUID());
        }}
      >
        <Field label="환불 금액 (원)" hint={`최대 ${formatKrw(remainingKrw)}`}>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" className={`${ADMIN_CONTROL} w-40 tabular-nums`} />
        </Field>
        <Field label="환불 사유" hint="Stripe 에 남습니다. 고객 이름·연락처는 적지 마십시오.">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="공식몰 품절" className={`${ADMIN_CONTROL} w-72 max-w-full`} />
        </Field>
        <button type="submit" className={ADMIN_BUTTON}>환불 내용 확인</button>
        {problem && <div className="basis-full"><FormMessage state={{ status: 'error', message: problem }} /></div>}
      </form>
    );
  }

  return (
    <form action={action} className="mt-6 border border-ink p-5">
      <input type="hidden" name="id" value={orderId} />
      <input type="hidden" name="amount" value={won} />
      <input type="hidden" name="note" value={note} />
      <input type="hidden" name="request_id" value={requestId} />
      <p className="text-body font-semibold text-ink">
        주문 <span data-numeric>{orderNo}</span>에서 <span data-numeric>{formatKrw(won)}</span>을 환불합니다.
      </p>
      <p className="mt-2 text-meta text-muted-text">
        {won === remainingKrw ? '남은 결제 금액 전부입니다.' : `환불하면 ${formatKrw(remainingKrw - won)}이 남습니다.`} 고객 카드로 돈이
        돌아가며 취소할 수 없습니다. 결제 수수료는 돌려받지 못합니다.
      </p>
      <p className="mt-2 text-meta text-muted-text">사유: {note}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="submit" disabled={pending} className={ADMIN_BUTTON_INVERTED}>
          {pending ? '요청하는 중' : `${formatKrw(won)} 환불하기`}
        </button>
        <button type="button" disabled={pending} onClick={() => setRequestId(null)} className={ADMIN_BUTTON}>돌아가기</button>
      </div>
      <div className="mt-3"><FormMessage state={state} /></div>
    </form>
  );
}
