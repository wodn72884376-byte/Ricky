'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ProductCard, type ProductCardProps } from './product-card';

/** 한 번에 보여 주는 카드 수 (운영자 요청 2026-12-15). 6열 × 3줄, 4열이면 4줄 반이다. */
export const PAGE_SIZE = 18;

/**
 * 목록 그리드. 18개를 먼저 그리고 `상품 더 보기` 로 18개씩 편다.
 *
 * 무한 스크롤을 쓰지 않는다 — 푸터(사업자·정책 고지)에 닿을 수 없게 되고,
 * §4의 고스트 `더보기` 가 이 시스템의 목록 확장 어포던스다.
 * 필터·정렬이 바뀌면 부모가 `key` 를 바꿔 처음 18개로 돌아온다.
 */
export function PagedProductGrid({
  products,
}: {
  products: (ProductCardProps & { id: string })[];
}) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const rest = products.length - shown;

  return (
    <>
      <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {products.slice(0, shown).map((product, i) => (
          <ProductCard key={product.id} {...product} priority={i < 6} />
        ))}
      </div>

      {rest > 0 && (
        <div className="mt-14 flex justify-center">
          <Button chevron onClick={() => setShown((n) => n + PAGE_SIZE)}>
            상품 더 보기
            <span data-numeric className="font-normal text-muted-text">
              {shown}/{products.length}
            </span>
          </Button>
        </div>
      )}
    </>
  );
}
