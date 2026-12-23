'use client';

import { useEffect, useState } from 'react';

/**
 * 내리면 숨고 올리면 돌아오는 헤더 (DESIGN.md §4 Navigation).
 *
 * 맨 위 `SHOW_ABOVE` 안에서는 항상 보인다. 그 아래에서는 방향만 본다 — `STEP` 보다 작은
 * 움직임은 무시해서 손떨림에 깜빡이지 않는다. 메뉴 패널이 열려 있으면(`isBusy`) 숨기지 않는다.
 *
 * scroll은 외부 시스템이므로 effect에서 **구독**하고 콜백에서 setState하는 것이 정당한 용도다.
 */
const SHOW_ABOVE = 220;
const STEP = 6;

export function useHiddenHeader(isBusy: () => boolean): [boolean, (hidden: boolean) => void] {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y <= SHOW_ABOVE) {
        setHidden(false);
        last = y;
        return;
      }
      if (Math.abs(y - last) < STEP) return;
      setHidden(y > last && !isBusy());
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isBusy]);

  return [hidden, setHidden];
}
