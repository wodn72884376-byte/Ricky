/**
 * 상품 상세를 그리는 동안의 자리 (DESIGN.md §14 Skeleton, 2026-12-19).
 *
 * 상품 페이지는 요청마다 그려진다(색상 `?color=`, 로그인 상태). 이 파일이 없으면 상품을
 * 누른 뒤 서버가 끝날 때까지 이전 화면이 그대로 멈춰 있어서 늦게 넘어가는 것처럼 보였다.
 * 최종 화면과 같은 지오메트리다. 가격 자리는 블록으로 두지 않는다(§14).
 */
export default function Loading() {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">불러오는 중</span>
      <div
        aria-hidden="true"
        className="animate-skeleton lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12 lg:pr-[var(--gutter-desktop)]"
      >
        <div className="grid lg:grid-cols-2 lg:gap-1 min-[1800px]:grid-cols-3">
          <div className="aspect-[4/5] bg-skeleton lg:aspect-[3/4]" />
          <div className="hidden aspect-[3/4] bg-skeleton lg:block" />
          <div className="hidden aspect-[3/4] bg-skeleton min-[1800px]:block" />
        </div>
        <div className="px-[var(--gutter-mobile)] pt-5 lg:px-1 lg:pt-9">
          <div className="h-4 w-32 bg-skeleton" />
          <div className="mt-3 h-8 w-3/4 bg-skeleton" />
          <div className="mt-28 h-24 w-full bg-skeleton" />
          <div className="mt-8 h-13 w-full bg-skeleton" />
        </div>
      </div>
    </div>
  );
}
