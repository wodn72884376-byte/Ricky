'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Help } from '@/components/ui/icons';

/**
 * 라벨 옆 `?` 도움말. 마우스를 올리거나, 키보드로 가거나, 누르면(휴대폰) 열린다.
 *
 * 열린 안내 위로 마우스를 옮겨도 닫히지 않고 Esc 로 닫힌다 (WCAG SC 1.4.13).
 * 안내는 가장 가까운 `relative` 조상의 왼쪽 아래에 놓인다 — 버튼을 기준으로 잡으면 휴대폰에서 화면 밖으로 나간다.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = useId();

  useEffect(() => () => clearTimeout(closing.current), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  return (
    <span
      ref={root}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(closing.current);
        setOpen(true);
      }}
      onPointerLeave={(e) => {
        // `?` 에서 안내로 비스듬히 옮겨 가는 동안 닫히지 않게 잠깐 기다린다 (헤더 메뉴와 같은 200ms)
        if (e.pointerType === 'mouse') closing.current = setTimeout(() => setOpen(false), 200);
      }}
    >
      {/* 누르는 영역은 44px, 음수 여백으로 라벨 줄 높이는 그대로 둔다 */}
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        className="-my-3 flex size-11 items-center justify-center text-muted-text hover:text-ink focus-visible:text-ink"
      >
        <Help size={18} />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute left-0 top-full z-[var(--z-tooltip)] mt-2 block w-full max-w-[360px] rounded-ghost border border-ink bg-paper p-4 text-meta leading-relaxed text-ink"
        >
          {children}
        </span>
      )}
    </span>
  );
}
