import { Container, NarrowShell } from '@/components/layout/container';

/**
 * 계정 화면을 그리는 동안의 자리 (DESIGN.md §14 Skeleton).
 *
 * `내 정보` 를 눌러도 서버가 로그인을 확인하는 동안 이전 화면이 그대로 멈춰 있어서
 * 늦게 넘어가는 것처럼 보였다 (2026-12-19). 누르는 즉시 이 자리가 그려진다.
 * 최종 화면(제목 + 정의 목록)과 같은 지오메트리의 평평한 `#f5f5f5` 블록이다 — 시머 없음.
 */
export function AccountSkeleton() {
  return (
    <Container as="section" className="py-12 lg:py-16">
      <NarrowShell width="prose">
        <div role="status" aria-live="polite">
          <span className="sr-only">불러오는 중</span>
          <div aria-hidden="true" className="animate-skeleton">
            <div className="h-10 w-40 bg-skeleton lg:h-12" />
            <div className="mt-10 border-t border-outline">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex flex-col gap-2 border-b border-outline py-5 md:flex-row md:gap-6">
                  <div className="h-5 w-20 bg-skeleton" />
                  <div className="h-5 w-56 bg-skeleton" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </NarrowShell>
    </Container>
  );
}
