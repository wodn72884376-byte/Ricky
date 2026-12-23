'use client';

import { cn } from '@/lib/utils/cn';

/**
 * 우하단 맨 위로.
 *
 * 이 자리에는 원래 1:1 문의가 있었다. 상시 문의는 헤더 계정 메뉴·푸터·고객센터에 있으므로
 * 화면에 상시로 떠 있을 필요가 없고, 목록이 길어지는 이 스토어에서는
 * 되돌아갈 방법이 더 자주 필요하다 (2026-08-28 운영자 요청).
 *
 * 지면을 300px 넘게 내려갔을 때만 나타난다. 맨 위에서는 할 일이 없는 버튼이다.
 *
 * 반전 블랙이다. 흰 배경에 회색 보더로는 사진 위에서 사라졌다.
 * §4가 반전 블랙을 "화면당 하나"로 제한하지만 그건 **구매 CTA 경쟁**에 대한 규칙이고,
 * 이건 지면 밖에 떠 있는 유틸리티다 — 상품 상세에서도 구매 CTA와 겹쳐 읽히지 않는다.
 *
 * **위치는 여기서 정하지 않는다.** 카카오톡 문의와 세로로 쌓이므로 고정 좌표는
 * `floating-controls.tsx` 가 한 곳에서 잡는다 — 둘이 각자 좌표를 들면 하나를 옮길 때
 * 다른 하나가 따라오지 않는다.
 */
import { useEffect, useState } from 'react';

export function ScrollTop() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShow(window.scrollY > 300);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <button
      type="button"
      onClick={() =>
        window.scrollTo({
          top: 0,
          // 모션을 줄이도록 설정한 사용자에게는 즉시 이동한다 (§15-6)
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        })
      }
      className={cn(
        'flex size-11 items-center justify-center',
        'rounded-inverted bg-ink text-paper',
        // 흰 테두리 — 흰 지면에서는 보이지 않고, 반전 푸터(검정) 위에 올 때만 버튼 경계가 된다
        'border border-paper',
        'hover:bg-[#2a2a2a]',
        // 안 보일 때는 자리도 비운다 — 위의 카카오톡 버튼이 빈칸 위에 떠서 첫 화면 버튼을 가렸다
        !show && 'hidden',
      )}
    >
      <span className="sr-only">맨 위로</span>
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
      </svg>
    </button>
  );
}
