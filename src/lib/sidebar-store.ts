/**
 * 관리자 사이드바 접힘 상태.
 *
 * localStorage는 React 바깥의 외부 스토어이므로 `useSyncExternalStore`로 읽는다.
 * 새로고침해도 접힘 상태가 유지돼야 한다 — 운영자는 하루에 수십 번 이 화면을 연다.
 */

const KEY = 'ricky.admin.sidebar';
const listeners = new Set<() => void>();

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) for (const l of listeners) l();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * 기본은 펼침 — 처음 오는 운영자에게 라벨이 보여야 한다.
 * 휴대폰·태블릿은 접힘이다. 펼친 폭(240px)이 화면을 다 차지해 본문이 100px 남는다.
 */
export function isOpen(): boolean | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved ? saved !== 'closed' : window.matchMedia('(min-width: 1024px)').matches;
  } catch {
    return true;
  }
}

/** 서버는 화면 폭을 모른다. `null` 이면 사이드바가 CSS 로 폭을 정한다 — 휴대폰에서 펼쳐졌다 접히지 않게 */
export function isOpenOnServer(): boolean | null {
  return null;
}

export function toggle(): void {
  try {
    localStorage.setItem(KEY, isOpen() ? 'closed' : 'open');
  } catch {
    /* 저장 실패해도 이번 세션은 동작한다 */
  }
  for (const l of listeners) l();
}
