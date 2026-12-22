import { Suspense } from 'react';
import { Container } from '@/components/layout/container';
import { LinkedFilterBar } from '@/components/store/linked-filter-bar';
import { ProductCard } from '@/components/store/product-card';
import type { SortKey } from '@/components/store/product-filter-bar';
import { ButtonLink } from '@/components/ui/button';
import { EmptyResult } from '@/components/ui/states';
import { stockIndex } from '@/lib/stock-visibility.server';
import { withStock } from '@/lib/stock-visibility';
import { allProducts, bestSellers, categoryTabs, sortCards, toCardProps } from '@/lib/catalog';

export const metadata = {
  title: 'BEST',
  description: '국내 정발가 대비 가격 혜택이 큰 상품부터 모아 보여드립니다.',
};

/**
 * BEST 큐레이션 (docs/IA.md §1).
 *
 * 주문이 쌓이기 전이라 판매량을 알 수 없다. **인기 순위를 지어내지 않고**
 * 정발가와의 차이가 큰 순으로 둔다 (`bestSellers`). 그 사실을 화면에도 쓴다.
 */
const COUNT = 24;

export default async function BestPage({ searchParams }: PageProps<'/best'>) {
  const sp = await searchParams;
  const category = typeof sp.category === 'string' ? sp.category : null;
  const sort = (typeof sp.sort === 'string' ? sp.sort : 'recommended') as SortKey;

  // 공식몰에서 단종·품절인 색상과 상품은 뺀다 — 재입고가 수집되면 다시 나온다 (2026-12-16)
  const products = bestSellers(COUNT, withStock(allProducts(), await stockIndex()));
  const cards = products.map(toCardProps);
  const filtered = category ? cards.filter((p) => p.category === category) : cards;
  const visible = sortCards(filtered, sort);

  return (
    <Container as="section" className="py-10 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-headline font-bold">BEST</h1>
        <p data-numeric className="text-body text-muted-text">
          {visible.length}개
        </p>
      </div>

      <Suspense fallback={<div className="mb-10 h-12 border-y border-outline" />}>
        <LinkedFilterBar tabs={categoryTabs(products)} basePath="/best" />
      </Suspense>

      {visible.length === 0 ? (
        <div className="flex flex-col items-start gap-6">
          <EmptyResult message="이 조건에 맞는 상품이 없습니다." />
          <ButtonLink href="/best" chevron>
            전체 보기
          </ButtonLink>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {visible.map((product, i) => (
            <ProductCard key={product.id} {...product} priority={i < 6} />
          ))}
        </div>
      )}
    </Container>
  );
}
