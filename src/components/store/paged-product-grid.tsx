'use client';

import { Button } from '@/components/ui/button';
import { useBackState } from '@/lib/back-memory';
import type { ProductCardProps } from './product-card';
import { ProductGrid } from './product-grid';

/**
 * 한 번에 보여 주는 카드 수. 2·4·5열에서 줄이 꽉 찬다.
 * (운영자 요청 2026-12-15 는 18 이었다 — 6열 기준이라, 5열로 바꾸면서 20 으로 맞췄다)
 */
export const PAGE_SIZE = 20;

/**
 * 목록 그리드. 20개를 먼저 그리고 `상품 더 보기` 로 20개씩 편다.
 *
 * 무한 스크롤을 쓰지 않는다 — 푸터(사업자·정책 고지)에 닿을 수 없게 되고,
 * §4의 고스트 `더보기` 가 이 시스템의 목록 확장 어포던스다.
 * 필터·정렬이 바뀌면 부모가 `key` 를 바꿔 처음 20개로 돌아온다. 상품을 보고 뒤로 왔을 때는 펼친 그대로다.
 */
export function PagedProductGrid({
  listKey,
  products,
}: {
  /** 이 목록의 이름 — 경로와 필터·정렬. 뒤로 왔을 때 편 개수를 되찾는 데 쓴다 */
  listKey: string;
  products: (ProductCardProps & { id: string })[];
}) {
  const [shown, setShown] = useBackState(listKey, PAGE_SIZE);
  const rest = products.length - shown;

  return (
    <>
      <ProductGrid products={products.slice(0, shown)} priorityCount={5} />

      {rest > 0 && (
        <div className="mt-14 flex justify-center">
          <Button chevron onClick={() => setShown(shown + PAGE_SIZE)}>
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
