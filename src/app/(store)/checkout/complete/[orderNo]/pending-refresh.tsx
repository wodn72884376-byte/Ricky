'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * 결제 확인 중일 때 몇 초마다 서버 컴포넌트를 다시 그린다 (2026-12-21, 사장님 요청).
 * 웹훅이 주문을 paid 로 올리면 다음 새로고침에서 화면이 "결제가 완료되었습니다" 로 바뀐다.
 *
 * 무한히 묻지 않는다 — 결제창을 닫은 경우엔 30분 뒤에야 취소되므로, 2분 동안만 확인하고 멈춘다.
 * 그 뒤에는 화면의 안내대로 주문 상세에서 확인하면 된다. 탭이 숨어 있으면 묻지 않는다.
 */
const INTERVAL_MS = 3000;
const MAX_TRIES = 40;

export function PendingRefresh() {
  const router = useRouter();
  useEffect(() => {
    let tries = 0;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      tries += 1;
      if (tries > MAX_TRIES) {
        window.clearInterval(id);
        return;
      }
      router.refresh();
    }, INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [router]);
  return null;
}
