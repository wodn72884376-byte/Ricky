'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { recall, useRemember } from '@/lib/back-memory';
import { HOME_GRID_MAX, sectionView, viewKey, type SortKey as ViewSortKey } from '@/lib/product-section-view';
import type { ProductCardProps } from './product-card';
import { ProductGrid } from './product-grid';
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
 * 홈 미리보기 그리드. 첫 상품이 2×2 라 네 칸을 차지한다. 줄이 꽉 차도록 자르는 개수가
 * 열 수마다 다르다 — 2열 7개(4줄), 3열 9개(4줄), 4열 9개(3줄), 5열 12개(3줄).
 * JS 로 자르지 않고 CSS 로 넘치는 것만 감춘다. 구간이 겹치지 않게 묶어 어느 규칙이 이길지
 * 정렬 순서에 기대지 않는다.
 */
const PREVIEW = 'max-md:[&>*:nth-child(n+8)]:hidden md:max-2xl:[&>*:nth-child(n+10)]:hidden';
/** 상품을 보고 뒤로 왔을 때 되살리는 것. 받아 온 정렬 목록도 함께 둔다 — 없으면 다시 받는 동안 그리드가 빈다 */
type Saved = {
  tab: string | null;
  sort: SortKey;
  pool: Map<string, SectionProduct>;
  views?: Record<string, string[]>;
};
const MEMORY_KEY = 'product-section';

/** 이보다 적으면 큰 칸을 두지 않는다 — 옆이 비어 보인다 */
const LEAD_MIN = 9;

export function ProductSection({
  products,
  tabs,
  views: initialViews,
  loadView,
  preview = false,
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
  /** 앞부분만 보여준다. 홈처럼 전체 목록으로 넘기는 자리에 쓴다 */
  preview?: boolean;
}) {
  const [saved] = useState(() => recall<Saved>(MEMORY_KEY));
  const [tab, setTab] = useState(saved?.tab ?? null);
  const [sort, setSort] = useState<SortKey>(saved?.sort ?? 'recommended');

  // 방금 서버가 준 값이 남겨 둔 값을 이긴다 — 그사이 가격이 바뀌었을 수 있다
  const [pool, setPool] = useState(() => new Map([...(saved?.pool ?? []), ...products.map((p) => [p.id, p] as const)]));
  const [views, setViews] = useState(initialViews && { ...saved?.views, ...initialViews });
  useRemember(MEMORY_KEY, useMemo<Saved>(() => ({ tab, sort, pool, views }), [tab, sort, pool, views]));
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
  const [shownKey, setShownKey] = useState(ids ? key : viewKey(null, 'recommended'));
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
        className="mb-6"
      />

      {visible.length === 0 ? (
        <EmptyResult />
      ) : (
        <ProductGrid
          products={preview ? visible.slice(0, HOME_GRID_MAX) : visible}
          lead={preview && visible.length >= LEAD_MIN}
          className={preview && visible.length >= LEAD_MIN ? PREVIEW : undefined}
        />
      )}
    </>
  );
}
