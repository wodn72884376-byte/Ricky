'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ADMIN_BUTTON } from '@/components/admin/admin-ui';
import { buyRequest, parseBuyReply, purchaseHref, type BuyItem, type BuyReply, type BuyStatus } from '@/lib/admin/buy-assist';
import { formatCad } from '@/lib/money';
import { startSourcing } from './actions';
import type { OrderActionState } from './state';

/** 확장이 설치돼 있으면 바로 'opened' 를 돌려준다. 쉬던 확장이 깨어나는 시간만큼 여유를 둔다 */
const ACK_MS = 3000;
/** 확장의 단계별 제한을 다 더하면 2분이 넘고, 재고 수집이 읽던 페이지를 기다리기도 한다. 탭을 닫으면 답이 오지 않는다 */
const RESULT_MS = 180_000;

const TITLE: Record<BuyStatus, string> = {
  opened: '공식몰에서 재고와 가격을 확인하고 있습니다.',
  in_cart: '장바구니에 담았습니다. 공식몰 화면에서 확인하고 결제해 주십시오.',
  sold_out: '공식몰 품절입니다. 담지 않았습니다.',
  price_up: '공식몰 가격이 주문 때보다 올랐습니다. 담지 않았습니다.',
  needs_manual: '자동으로 담지 않았습니다. 공식몰 화면에서 직접 골라 주십시오.',
  error: '담지 못했습니다. 공식몰 화면을 확인해 주십시오.',
};

type State = { kind: 'idle' | 'checking' | 'waiting' | 'no_extension' | 'no_result' } | { kind: 'blocked'; message: string } | { kind: 'reply'; reply: BuyReply };

/** `orderId` 가 null 이면 상태를 옮기지 않는다 — 주문이 없는 개발 미리보기 전용이다 */
export function BuyControl({ item, orderId, orderNo }: { item: BuyItem; orderId: string | null; orderNo: string }) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  async function buy() {
    stopRef.current?.();
    // 사기 전에 주문을 현지 구매로 옮긴다. 고객이 그 사이 취소했으면 여기서 멈춘다
    setState({ kind: 'checking' });
    const started: OrderActionState | null = orderId === null ? { status: 'ok' } : await startSourcing(orderId).catch(() => null);
    if (started?.status !== 'ok') {
      return setState({ kind: 'blocked', message: started?.message ?? '주문 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주십시오.' });
    }
    const requestId = crypto.randomUUID();
    let timer = window.setTimeout(() => finish({ kind: 'no_extension' }), ACK_MS);

    function finish(next: State) {
      stopRef.current?.();
      setState(next);
    }
    function onMessage(e: MessageEvent) {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const reply = parseBuyReply(e.data, requestId);
      if (!reply) return;
      if (reply.status !== 'opened') return finish({ kind: 'reply', reply });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => finish({ kind: 'no_result' }), RESULT_MS);
      setState({ kind: 'reply', reply });
    }
    window.addEventListener('message', onMessage);
    stopRef.current = () => {
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      stopRef.current = null;
    };
    setState({ kind: 'waiting' });
    window.postMessage(buyRequest(requestId, item), window.location.origin);
  }

  const reply = state.kind === 'reply' ? state.reply : null;
  const busy = state.kind === 'checking' || state.kind === 'waiting' || reply?.status === 'opened';
  // 담은 뒤 다시 누르면 두 벌이 담긴다. 다시 해야 하면 화면을 새로고침한다
  const carted = reply?.status === 'in_cart';
  const stopped = reply && reply.status !== 'opened' && reply.status !== 'in_cart';
  const price = reply?.unitCadCents ?? null;

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={buy} disabled={busy || carted} className={ADMIN_BUTTON}>
          {busy ? '확인 중' : carted ? '담음' : '구매하기'}
        </button>
        <a href={item.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center text-meta text-ink underline underline-offset-4">
          공식몰 열기
        </a>
        <Link
          href={purchaseHref({ sku: item.sku, qty: item.qty, orderNo, unitCadCents: price ?? item.expectedUnitCadCents })}
          className="flex min-h-11 items-center text-meta text-ink underline underline-offset-4"
        >
          매입 기록
        </Link>
      </div>
      <div aria-live="polite" className="text-meta">
        {state.kind === 'blocked' && <p className="mt-2 text-error">{state.message}</p>}
        {state.kind === 'no_extension' && (
          <p className="mt-2 text-error">크롬 확장이 응답하지 않습니다. 이 화면을 새로고침한 뒤 다시 눌러 주십시오. 그래도 같으면 PC 크롬의 확장 프로그램 화면에서 RICKY 재고수집을 새로고침해 주십시오.</p>
        )}
        {state.kind === 'no_result' && (
          <p className="mt-2 text-error">결과를 받지 못했습니다. 이미 담겼을 수 있으니 공식몰 장바구니부터 확인해 주십시오.</p>
        )}
        {reply && (
          <>
            <p className={stopped ? 'mt-2 text-error' : 'mt-2 text-ink'}>{TITLE[reply.status]}</p>
            {reply.message && <p className="mt-1 text-muted-text">{reply.message}</p>}
            {price !== null && (
              <p data-numeric className="mt-1 text-muted-text">
                공식몰 현재가 {formatCad(price)}
                {item.expectedUnitCadCents !== null && ` · 주문 때 원가 ${formatCad(item.expectedUnitCadCents)}`}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
