'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { bulkSetStatus } from '@/app/admin/products/bulk-actions';
import { BULK_FORM_ID, BULK_IDLE, type BulkState } from '@/app/admin/products/bulk-state';
import { STATUS_LABEL } from '@/app/admin/products/state';

const boxes = () =>
  Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${BULK_FORM_ID}"][name="ids"]`));

/**
 * 판매 상태 일괄 변경 줄. 표 위에 놓는다.
 * 고른 개수를 보여주고, 판매 중으로 바꿀 때 못 바꾼 상품은 이유와 함께 아래에 적는다.
 */
export function BulkStatusBar({ total }: { total: number }) {
  const [selected, setSelected] = useState(0);
  const allRef = useRef<HTMLInputElement>(null);

  // 바꾼 뒤에는 선택을 푼다 — 같은 묶음을 실수로 두 번 바꾸지 않게
  const [state, action, pending] = useActionState(async (prev: BulkState, fd: FormData) => {
    const result = await bulkSetStatus(prev, fd);
    if (result.status === 'ok') {
      for (const b of boxes()) b.checked = false;
      setSelected(0);
      if (allRef.current) {
        allRef.current.checked = false;
        allRef.current.indeterminate = false;
      }
    }
    return result;
  }, BULK_IDLE);

  useEffect(() => {
    const sync = () => {
      const all = boxes();
      const n = all.filter((b) => b.checked).length;
      setSelected(n);
      if (allRef.current) {
        allRef.current.checked = n > 0 && n === all.length;
        allRef.current.indeterminate = n > 0 && n < all.length;
      }
    };
    document.addEventListener('change', sync);
    sync();
    return () => document.removeEventListener('change', sync);
  }, []);


  function toggleAll(checked: boolean) {
    for (const b of boxes()) b.checked = checked;
    setSelected(checked ? boxes().length : 0);
  }

  return (
    <div className="flex flex-col gap-3 border-y border-outline py-3">
      <form id={BULK_FORM_ID} action={action} className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 text-meta text-ink">
          <input
            ref={allRef}
            type="checkbox"
            onChange={(e) => toggleAll(e.target.checked)}
            className="size-4 accent-ink"
            aria-label="보이는 상품 전체 선택"
          />
          전체 선택
        </label>
        <span data-numeric className="text-meta text-muted-text">
          {selected}/{total}개 선택
        </span>
        <select
          name="status"
          defaultValue=""
          required
          aria-label="바꿀 판매 상태"
          className="h-11 rounded-ghost border border-outline-strong bg-paper px-3 text-meta text-ink"
        >
          <option value="" disabled>상태 고르기</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={pending || selected === 0}
          className="h-11 rounded-ghost border border-outline bg-paper px-4 text-cta font-bold text-ink hover:border-ink disabled:opacity-40"
        >
          {pending ? '바꾸는 중' : '선택한 상품 상태 바꾸기'}
        </button>
        {state.status === 'ok' && (
          <span role="status" className="text-meta text-ink">
            {state.changed}개를 바꿨습니다{state.skipped.length > 0 && ` · ${state.skipped.length}개는 바꾸지 못했습니다`}.
          </span>
        )}
        {state.status === 'error' && (
          <span role="alert" className="text-meta text-error">{state.message}</span>
        )}
      </form>
      {state.status === 'ok' && state.skipped.length > 0 && (
        <ul className="flex flex-col gap-1 text-meta text-muted-text">
          <li className="font-bold text-ink">판매 중으로 바꾸려면 고시 항목을 채워야 합니다:</li>
          {state.skipped.map((s) => <li key={s}>{s}</li>)}
        </ul>
      )}
    </div>
  );
}
