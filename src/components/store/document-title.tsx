'use client';

import { useEffect } from 'react';

/**
 * 브라우저 탭 제목을 화면과 맞춘다. **`?gender=` 처럼 검색 조건으로 제목이 갈리는 화면에만** 쓴다.
 *
 * Next 16.3 은 링크를 미리 받을 때 제목을 검색 조건과 상관없이 한 칸에 저장한다. 그래서 Women's · Men's ·
 * Kids 가운데 마지막에 도착한 제목이 셋 모두에 나왔다 (2026-12-25 발견, 최소 예제로 재현. 16.3.8 까지
 * 그대로이고 16.5.3 에서 고쳐졌다). Next 를 16.5 이상으로 올리면 이 파일을 지운다.
 *
 * 서버가 보내는 제목은 처음부터 맞다 — 검색엔진과 공유 카드에는 영향이 없다.
 */
export function DocumentTitle({ title }: { title: string }) {
  // 의존성을 두지 않는다. 필터만 바꾸면 제목은 그대로인데 Next 가 탭에는 엉뚱한 제목을 다시 쓴다
  useEffect(() => {
    document.title = title;
  });
  return null;
}
