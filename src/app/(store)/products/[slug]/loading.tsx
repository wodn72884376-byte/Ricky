import { Container } from '@/components/layout/container';

/**
 * 상품 상세를 그리는 동안의 자리 (DESIGN.md §14 Skeleton, 2026-12-19).
 *
 * 상품 페이지는 요청마다 그려진다(색상 `?color=`, 로그인 상태). 이 파일이 없으면 상품을
 * 누른 뒤 서버가 끝날 때까지 이전 화면이 그대로 멈춰 있어서 늦게 넘어가는 것처럼 보였다.
 * 최종 화면과 같은 지오메트리 — 브레드크럼, 갤러리 3열, 오른쪽 구매 패널. 가격 자리는
 * 블록으로 두지 않는다(§14: 가격에는 스켈레톤을 쓰지 않는다).
 */
export default function Loading() {
  return (
    <Container as="section" className="py-6 lg:py-8">
      <div role="status" aria-live="polite">
        <span className="sr-only">불러오는 중</span>
        <div aria-hidden="true" className="animate-skeleton">
          <div className="h-5 w-64 bg-skeleton" />
          <div className="mt-6 grid gap-10 lg:grid-cols-[7fr_5fr] lg:gap-12">
            <ul className="grid grid-cols-2 gap-2 md:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="aspect-[4/5] bg-skeleton" />
              ))}
            </ul>
            <div>
              <div className="h-8 w-3/4 bg-skeleton" />
              <div className="mt-3 h-5 w-32 bg-skeleton" />
              <div className="mt-10 h-13 w-full bg-skeleton" />
              <div className="mt-3 h-13 w-full bg-skeleton" />
            </div>
          </div>
        </div>
      </div>
    </Container>
  );
}
