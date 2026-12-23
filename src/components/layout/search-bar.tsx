import { Search } from '@/components/ui/icons';

/**
 * 헤더 검색. 박스가 아니라 **하단 룰 입력**이다 (DESIGN.md §4 Inputs) — 헤더는 폼이 아니라
 * 지면이므로 보더 상자를 얹으면 그 자리만 UI가 된다. 룰은 3:1을 넘기는 `outline-strong`을 쓴다.
 *
 * 서버 컴포넌트다. `GET /search?q=`라 자바스크립트 없이도 동작한다.
 */
export function SearchBar({ className }: { className?: string }) {
  return (
    <form action="/search" method="get" role="search" className={className}>
      <label
        className="flex h-11 w-[180px] items-center gap-2.5 border-b border-outline-strong
                   transition-colors duration-[var(--motion-quick)] focus-within:border-ink xl:w-[220px]"
      >
        <span className="sr-only">상품 검색</span>
        <Search className="shrink-0" />
        <input
          type="search"
          name="q"
          placeholder="브랜드, 상품명"
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-product text-ink outline-none placeholder:text-muted-text"
        />
      </label>
    </form>
  );
}
