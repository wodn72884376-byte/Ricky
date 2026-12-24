'use client';

import { useEffect, useState } from 'react';

/**
 * 뒤로 가기로 돌아왔을 때만 되살아나는 상태 — 펼친 개수, 고른 탭과 정렬.
 *
 * 목록에서 상품을 보고 돌아오면 화면이 새로 만들어져 처음 상태로 돌아간다. 그러면 페이지가 짧아져
 * 브라우저가 되돌리려던 스크롤 위치도 사라진다. 메뉴로 새로 들어온 방문과 새로고침은 기본값이다.
 *
 * 주소에 두지 않는 이유: 홈은 정적 렌더를 유지해야 하고, 펼친 개수는 공유할 만한 상태가 아니다.
 */
const memory = new Map<string, unknown>();

/** 방금 뒤로(앞으로) 가서 도착한 경로. 메뉴·링크로 들어왔으면 null */
let poppedTo: string | null = null;

if (typeof window !== 'undefined') {
  // capture — 라우터가 같은 이벤트에서 화면을 그리기 전에 알아야 한다
  window.addEventListener('popstate', () => (poppedTo = window.location.pathname), { capture: true });
}

/** 뒤로 가서 막 도착한 화면이면 남겨 둔 값. 서버와 첫 화면에서는 항상 undefined 다 */
export function recall<T>(key: string): T | undefined {
  if (typeof window === 'undefined' || poppedTo !== window.location.pathname) return undefined;
  return memory.get(key) as T | undefined;
}

/** 화면이 자리 잡으면 값을 남기고, 다음 방문이 뒤로 가기로 오인되지 않게 표시를 지운다 */
export function useRemember(key: string, value: unknown) {
  useEffect(() => {
    memory.set(key, value);
    poppedTo = null;
  }, [key, value]);
}

export function useBackState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => recall<T>(key) ?? initial);
  useRemember(key, value);
  return [value, setValue] as const;
}
