'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { sectionView, THREE_ROWS_MAX, viewKey, type SortKey as ViewSortKey } from '@/lib/product-section-view';
import { ProductCard, type ProductCardProps } from './product-card';
import { cn } from '@/lib/utils/cn';
import { EmptyResult } from '@/components/ui/states';
import {
  ProductFilterBar,
  type CategoryTab,
  type SortKey,
} from './product-filter-bar';

/**
 * 필터·정렬이 붙은 상품 그리드.
 *
 * 지금은 넘겨받은 배열을 지역 상태로 거른다. 실제 목록 페이지에서는 같은 UI가
 * URL 검색 파라미터를 갱신하고 서버에서 걸러야 한다 (docs/IA.md §4) —
 * 그래야 공유·뒤로가기·SEO가 산다.
 */

export type SectionProduct = ProductCardProps & {
  id: string;
  category: string;
  /** 신상품순 정렬용 */
  arrivedAt?: string;
};

/**
 * 3줄까지만 노출할 때 그리드에 얹는 규칙.
 *
 * 열 수가 뷰포트마다 다르므로(2/3/4/5/6) "3줄"은 **고정된 개수가 아니다** —
 * 6·9·12·15·18개가 각각 3줄이다. 그래서 JS로 자르지 않고 CSS로 넘치는 것만 감춘다.
 *
 * 구간이 서로 겹치지 않게 `md:max-lg:` 처럼 **양끝을 다 묶었다.** `md:` 로만 쓰면
 * 좁은 구간에서 숨긴 것을 넓은 구간에서 다시 꺼내야 하는데, 같은 `display` 속성을
 * 같은 특이도로 두 번 거는 셈이라 어느 쪽이 이길지는 Tailwind 의 정렬 순서에 달린다.
 * 한 뷰포트가 정확히 한 규칙에만 걸리게 두면 그 문제가 사라진다.
 */
const THREE_ROWS = [
  'max-md:[&>*:nth-child(n+7)]:hidden',      // 2열 × 3줄 = 6
  'md:max-lg:[&>*:nth-child(n+10)]:hidden',  // 3열 × 3줄 = 9
  'lg:max-xl:[&>*:nth-child(n+13)]:hidden',  // 4열 × 3줄 = 12
  'xl:max-2xl:[&>*:nth-child(n+16)]:hidden', // 5열 × 3줄 = 15
  // 2xl 은 6열이라 18개가 그대로 3줄이다 — 감출 것이 없다
].join(' ');

export function ProductSection({
  products,
  tabs,
  views: initialViews,
  loadView,
  previewRows,
}: {
  products: SectionProduct[];
  /**
   * 서버에서 미리 자른 탭 · 정렬 조합별 id 목록 (`precomputeViews`).
   * 주면 `products` 는 그 id 들이 가리키는 상품만 담고 있으면 된다 — 홈이 전체 카탈로그를
   * 클라이언트로 넘기지 않으려고 쓴다. 없으면 `products` 전체를 여기서 거른다.
   */
  views?: Record<string, string[]>;
  /** `views` 에 없는 조합을 골랐을 때 그 목록을 받아 오는 서버 함수 */
  loadView?: (tab: string | null, sort: ViewSortKey) => Promise<SectionProduct[]>;
  tabs: CategoryTab[];
  /**
   * 3줄까지만 보여준다. 홈처럼 `더 보기` 로 전체 목록에 넘기는 자리에 쓴다.
   * 리터럴 `3` 만 받는다 — 다른 값은 위 CSS가 지원하지 않으므로 타입에서 막는다.
   */
  previewRows?: 3;
}) {
  const [tab, setTab] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>('recommended');

  const [pool, setPool] = useState(() => new Map(products.map((p) => [p.id, p])));
  const [views, setViews] = useState(initialViews);
  const requested = useRef(new Set<string>());

  const key = viewKey(tab, sort);
  const ids = views?.[key];

  useEffect(() => {
    if (!views || ids || !loadView || requested.current.has(key)) return;
    requested.current.add(key);
    loadView(tab, sort)
      .then((list) => {
        setPool((prev) => {
          const next = new Map(prev);
          // 이미 가진 카드는 그대로 둔다 — 대표 컷이 무작위라 바꿔 끼우면 사진이 바뀐다
          for (const p of list) if (!next.has(p.id)) next.set(p.id, p);
          return next;
        });
        setViews((prev) => ({ ...prev, [key]: list.map((p) => p.id) }));
      })
      .catch(() => requested.current.delete(key)); // 다시 고르면 다시 시도한다
  }, [views, ids, loadView, key, tab, sort]);

  // 받아 오는 동안에는 직전 목록을 그대로 둔다 — 비었다가 채워지면 지면이 출렁인다
  const [shownKey, setShownKey] = useState(key);
  if (ids && shownKey !== key) setShownKey(key);
  const shownIds = ids ?? views?.[shownKey];

  const visible = useMemo(() => {
    if (!views) return sectionView(products, tab, sort);
    return (shownIds ?? []).flatMap((id) => pool.get(id) ?? []);
  }, [products, views, shownIds, pool, tab, sort]);

  return (
    <>
      <ProductFilterBar
        tabs={tabs}
        activeTab={tab}
        onTabChange={setTab}
        sort={sort}
        onSortChange={setSort}
        className="mb-10"
      />

      {visible.length === 0 ? (
        <EmptyResult />
      ) : (
        <div
          className={cn(
            'grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6',
            previewRows === 3 && THREE_ROWS,
          )}
        >
          {(previewRows === 3 ? visible.slice(0, THREE_ROWS_MAX) : visible).map((product) => (
            <ProductCard key={product.id} {...product} />
          ))}
        </div>
      )}
    </>
  );
}
