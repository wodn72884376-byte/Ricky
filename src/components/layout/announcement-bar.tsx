/**
 * 지면 최상단 고지 바. 높이 36px, 사진 받침색(`plate`) 위 검은 글자 한 줄.
 *
 * 헤더 **위**에 있고 스티키가 아니다 — 스크롤하면 흘러간다.
 * 느낌표도, 카운트다운도, 이모지도 없다 (§10). **지킬 수 있는 사실만 쓴다** (§12-8) —
 * 출고 주기와 소요 기간은 배송 안내(`/policy/shipping`)와 같은 숫자다.
 */
export function AnnouncementBar() {
  return (
    <aside className="flex h-9 w-full items-center justify-center bg-plate px-[var(--gutter-mobile)] text-ink">
      <p className="text-meta">주 3회 캘거리 출고, 영업일 7~14일</p>
    </aside>
  );
}
