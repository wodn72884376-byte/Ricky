'use client';

import Link from 'next/link';
import { startTransition, useActionState, useState } from 'react';
import { cancelOrder } from '@/app/(store)/orders/[orderNo]/actions';
import { CANCEL_INITIAL } from '@/app/(store)/orders/[orderNo]/state';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/field';
import { formatKrw } from '@/lib/money';
import { CANCEL_REASONS } from '@/lib/order-cancel';

const OPTIONS = [
  { value: '', label: '선택해 주십시오' },
  ...Object.entries(CANCEL_REASONS).map(([value, label]) => ({ value, label })),
];

/**
 * 주문 취소 버튼. 되돌릴 수 없어서 **열기 → 사유 고르고 확인** 두 단계다.
 * 접수되면 주문 화면이 새 상태로 다시 그려지면서 이 폼은 사라진다.
 */
export function OrderCancel({ orderNo, view, refundableKrw }: { orderNo: string; view: 'instant' | 'request'; refundableKrw: number }) {
  const [state, action, pending] = useActionState(cancelOrder, CANCEL_INITIAL);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const instant = view === 'instant';
  const label = instant ? '주문 취소' : '취소 요청';

  return (
    <section className="mt-12">
      <h2 className="text-editorial font-medium">주문 취소</h2>
      <p className="mt-3 max-w-[var(--measure-prose)] text-body text-ink">
        {instant
          ? '아직 현지 스토어에서 상품을 구매하기 전이라 바로 취소하실 수 있습니다. 결제하신 금액은 전액 환불됩니다.'
          : '현지 스토어에서 상품을 이미 구매했거나 구매하고 있습니다. 특송사에 넘기기 전이면 취소하고 전액 환불해 드립니다.'}
      </p>
      <p className="mt-2 max-w-[var(--measure-prose)] text-meta text-muted-text">
        접수된 주문의 받는 분 정보와 옵션은 고칠 수 없습니다. 바꾸시려면 취소하신 뒤 다시 주문해 주시기 바랍니다.
        다시 주문하실 때 가격과 재고는 달라질 수 있습니다.
      </p>

      {!open ? (
        <Button type="button" size="md" className="mt-5" onClick={() => setOpen(true)}>
          {label}
        </Button>
      ) : (
        <form
          // `action` 으로 보내면 React 가 끝난 뒤 칸을 비운다. 오류가 나도 고른 사유를 남긴다
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(() => action(data));
          }}
          className="mt-5 max-w-[var(--measure-form)] border border-outline p-5">
          <input type="hidden" name="orderNo" value={orderNo} />
          <input type="hidden" name="view" value={view} />
          <SelectField
            label="취소 사유"
            name="reason"
            required
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            options={OPTIONS}
          />
          <p className="mt-4 text-body text-ink">
            {instant ? (
              <>
                <span data-numeric className="font-semibold">{formatKrw(refundableKrw)}</span>을 결제하신 카드로 환불합니다. 취소한
                주문은 되돌릴 수 없습니다.
              </>
            ) : (
              '요청을 확인한 뒤 환불해 드립니다. 확인하는 사이 특송사에 이미 넘어갔다면 취소가 어려울 수 있습니다.'
            )}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button type="submit" size="md" disabled={pending}>
              {pending ? '접수하는 중' : instant ? '취소하고 환불받기' : '취소 요청하기'}
            </Button>
            <Button type="button" size="md" disabled={pending} onClick={() => setOpen(false)}>
              돌아가기
            </Button>
          </div>
          {state.status === 'error' && (
            <p role="alert" className="mt-4 text-label text-error">
              {state.message}
            </p>
          )}
        </form>
      )}

      <p className="mt-5 text-meta text-muted-text">
        <Link href="/policy/returns#cancel" className="text-ink underline underline-offset-4">취소 기준 보기</Link>
      </p>
    </section>
  );
}
