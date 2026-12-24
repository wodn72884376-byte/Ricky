'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { resolveCart } from '@/app/(store)/cart/resolve-action';
import { getLines, getLinesOnServer, subscribe, type CartLine } from './cart-store';
import type { CheckoutLine } from './checkout';

const keyOf = (l: Pick<CartLine, 'id' | 'size' | 'color'>) => JSON.stringify([l.id, l.size, l.color ?? null]);

export type CheckoutLinesState =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; lines: CheckoutLine[] };

/**
 * 담긴 항목을 현재 가격으로 푼 줄. 수량은 브라우저 값을 바로 쓰므로 바꿔도 다시 묻지 않는다.
 * 카탈로그에서 사라진 항목은 서버가 빼고 돌려준다.
 */
export function useCheckoutLines(): CheckoutLinesState {
  const stored = useSyncExternalStore(subscribe, getLines, getLinesOnServer);
  const [got, setGot] = useState<{ asked: Set<string>; lines: Map<string, CheckoutLine> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const items = JSON.stringify(stored.map((l) => ({ id: l.id, size: l.size, color: l.color ?? null, qty: 1 })));

  useEffect(() => {
    const lines = JSON.parse(items) as CartLine[];
    if (lines.length === 0) return;
    let alive = true;
    resolveCart(lines)
      .then((found) => {
        if (!alive) return;
        setFailed(false);
        setGot({ asked: new Set(lines.map(keyOf)), lines: new Map(found.map((l) => [keyOf(l), l])) });
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [items, attempt]);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  // 삭제하면 다시 묻는 동안에도 아는 줄은 그대로 그린다
  if (stored.every((l) => got?.asked.has(keyOf(l)))) {
    return {
      status: 'ready',
      lines: stored.flatMap((l) => {
        const line = got?.lines.get(keyOf(l));
        return line ? [{ ...line, qty: l.qty }] : [];
      }),
    };
  }
  return failed ? { status: 'error', retry } : { status: 'loading' };
}
