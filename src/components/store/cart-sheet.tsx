'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Sheet } from '@/components/ui/sheet';
import { Button, ButtonLink } from '@/components/ui/button';
import { resolveCart } from '@/app/(store)/cart/resolve-action';
import { getLines, getLinesOnServer, remove, subscribe, type CartLine } from '@/lib/cart-store';
import {
  closeCart,
  getCartSheet,
  getCartSheetOnServer,
  subscribeCartSheet,
  type CartSheetLine,
} from '@/lib/cart-sheet-store';
import { formatKrw } from '@/lib/money';

/**
 * 장바구니 시트. 담으면 열려서 무엇이 담겼는지 보여 준다 (DESIGN.md §15).
 *
 * 담기 뒤에 바뀌는 것이 헤더 숫자 하나뿐이면 담겼는지 알 수 없었다. 여기서는 확인까지만 한다 —
 * 배송비·예상 세액·구매 버튼은 장바구니 화면(`/cart`)에 있다.
 */
const same = (a: CartLine, b: CartLine) =>
  a.id === b.id && a.size === b.size && (a.color ?? null) === (b.color ?? null);

export function CartSheet() {
  const { open, preview } = useSyncExternalStore(subscribeCartSheet, getCartSheet, getCartSheetOnServer);
  const stored = useSyncExternalStore(subscribe, getLines, getLinesOnServer);
  const [resolved, setResolved] = useState<CartSheetLine[] | null>(null);

  useEffect(() => {
    if (!open || stored.length === 0) return;
    let alive = true;
    resolveCart(stored)
      .then((lines) => alive && setResolved(lines))
      .catch(() => {}); // 못 읽으면 아는 것만 보여 준다. 다시 열면 다시 시도한다
    return () => {
      alive = false;
    };
  }, [open, stored]);

  const lines = stored.map((line) => ({
    line,
    info: resolved?.find((r) => same(r, line)) ?? (preview && same(preview, line) ? preview : null),
  }));
  const complete = lines.every((l) => l.info);
  const total = lines.reduce((s, l) => s + (l.info?.unitPriceKrw ?? 0) * l.line.qty, 0);
  const count = stored.reduce((s, l) => s + l.qty, 0);

  return (
    <Sheet open={open} onClose={closeCart} title={count > 0 ? `장바구니 ${count}` : '장바구니'}>
      {stored.length === 0 ? (
        <div className="flex flex-col items-start gap-6">
          <p className="text-product text-ink">장바구니가 비어 있습니다.</p>
          <ButtonLink href="/shop" chevron onClick={closeCart}>
            상품 둘러보기
          </ButtonLink>
        </div>
      ) : (
        <>
          <ul className="flex-1 overflow-y-auto">
            {lines.map(({ line, info }) => (
              <li
                key={`${line.id}-${line.size}-${line.color ?? ''}`}
                className="grid grid-cols-[88px_minmax(0,1fr)] gap-4 border-t border-outline py-4"
              >
                <div className="relative aspect-[4/5] bg-plate">
                  {info && <Image src={info.imageUrl} alt="" fill sizes="88px" className="object-cover" />}
                </div>
                <div className="flex flex-col">
                  {info ? (
                    <>
                      <span className="text-meta text-muted-text">{info.brand}</span>
                      <Link
                        href={`/products/${info.slug}`}
                        onClick={closeCart}
                        className="text-product text-ink hover:underline"
                      >
                        {info.name}
                      </Link>
                      <span className="text-meta text-muted-text">
                        {[line.size, `수량 ${line.qty}`].filter(Boolean).join(', ')}
                      </span>
                      <span data-numeric className="mt-2 text-product font-semibold text-ink">
                        {formatKrw(info.unitPriceKrw * line.qty)}
                      </span>
                    </>
                  ) : resolved ? (
                    <span className="text-product text-muted-text">지금은 확인할 수 없는 상품입니다.</span>
                  ) : (
                    <span className="text-product text-muted-text">--</span>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(line.id, line.size, line.color ?? null)}
                    className="mt-auto min-h-11 self-start text-meta text-muted-text underline underline-offset-4 hover:text-ink"
                  >
                    삭제
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-2 border-t border-outline pt-4">
            <p className="mb-2 flex justify-between text-product text-ink">
              상품 합계
              <span data-numeric className="font-semibold">{complete ? formatKrw(total) : '--'}</span>
            </p>
            <ButtonLink href="/cart" variant="inverted" onClick={closeCart}>
              장바구니 보기
            </ButtonLink>
            <Button onClick={closeCart}>쇼핑 계속하기</Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
