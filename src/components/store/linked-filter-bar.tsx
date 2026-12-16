'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { FilterLabel, ProductFilterBar, type CategoryTab, type SortKey } from './product-filter-bar';
import type { Gender } from '@/lib/nav';
import { cn } from '@/lib/utils/cn';

/** 필터 줄의 성별 표기. 헤더 2행(`Men's`)과 달리 본문 크기의 컨트롤이라 한국어다. */
const GENDER_TAB_LABEL: Record<Gender, string> = { men: '남성', women: '여성', kids: '아동' };

/**
 * URL과 동기화되는 필터 바.
 *
 * 홈의 `ProductSection`은 지역 상태를 쓰지만 실제 목록 페이지는 URL이어야 한다 —
 * 그래야 필터 건 상태를 공유하고, 뒤로가기로 돌아오고, 검색엔진이 색인한다 (docs/IA.md §4).
 *
 * `replace`를 쓴다. 필터를 여러 번 바꿀 때마다 히스토리가 쌓이면
 * 뒤로가기를 열 번 눌러야 이전 페이지로 나간다.
 */
export function LinkedFilterBar({
  tabs,
  basePath,
  genders,
}: {
  tabs: CategoryTab[];
  basePath: string;
  /** 카테고리 탭 위의 성별 줄. 두 축 이상 있을 때만 넘긴다 (운영자 요청 2026-12-15). */
  genders?: Gender[];
}) {
  const router = useRouter();
  const params = useSearchParams();

  const category = params.get('category');
  const gender = params.get('gender');
  const sort = (params.get('sort') as SortKey | null) ?? 'recommended';

  function push(next: { category?: string | null; sort?: SortKey; gender?: string | null }) {
    const q = new URLSearchParams(params.toString());

    if ('gender' in next) {
      if (next.gender) q.set('gender', next.gender);
      else q.delete('gender');
      // 성별을 바꾸면 카테고리는 처음부터 — 남성에 있던 `악세서리` 가 아동에는 없을 수 있다
      q.delete('category');
    }

    if ('category' in next) {
      if (next.category) q.set('category', next.category);
      else q.delete('category');
    }
    if (next.sort) {
      // 기본값은 URL에 남기지 않는다 — 주소가 지저분해지고 정규 URL이 갈린다
      if (next.sort === 'recommended') q.delete('sort');
      else q.set('sort', next.sort);
    }

    const query = q.toString();
    router.replace(query ? `${basePath}?${query}` : basePath, { scroll: false });
  }

  const genderTabs: { value: string | null; label: string }[] =
    genders && genders.length > 1
      ? [{ value: null, label: '전체' }, ...genders.map((g) => ({ value: g, label: GENDER_TAB_LABEL[g] }))]
      : [];

  return (
    <div className="mb-10">
      {genderTabs.length > 0 && (
        // 카테고리 탭과 같은 규격(16px · 웨이트+밑줄)이다. 위아래 두 줄이 같은 문법이어야
        // 둘 다 필터로 읽힌다. 줄 사이 경계는 카테고리 바의 상단 룰이 맡는다.
        <div role="group" aria-label="성별" className="flex items-center gap-4">
          <FilterLabel>성별</FilterLabel>
          <div className="-mx-1 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {genderTabs.map((tab) => {
            const active = gender === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => push({ gender: tab.value })}
                aria-pressed={active}
                className={cn(
                  'flex h-12 shrink-0 items-center px-3 text-body whitespace-nowrap',
                  active
                    ? 'font-extrabold text-ink underline decoration-2 underline-offset-[14px]'
                    : 'font-normal text-muted-text hover:text-ink',
                )}
              >
                {tab.label}
              </button>
            );
          })}
          </div>
        </div>
      )}
      <ProductFilterBar
        tabs={tabs}
        activeTab={category}
        onTabChange={(value) => push({ category: value })}
        sort={sort}
        onSortChange={(value) => push({ sort: value })}
        label={genderTabs.length > 0 ? '카테고리' : undefined}
      />
    </div>
  );
}
