'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Globe } from '@/components/ui/icons';
import { cn } from '@/lib/utils/cn';

/**
 * 언어 선택 — 헤더 우측 상단, 지구본 아이콘 드롭다운 (2026-11-10 운영자 요청).
 *
 * 일본어는 사이트 전체 번역이 아니라 `/ja` 소개 페이지 한 장이다. 일본 판매는 Qoo10 에서 하므로
 * 상품·가격·재고를 이 사이트에서 두 언어로 관리하지 않는다. 그래서 한국어 어느 화면에서 골라도
 * `/ja` 로, 일본어 화면에서 고르면 홈(`/`)으로 간다 — 같은 화면의 번역본이 없다.
 *
 * 각 언어 이름은 **그 언어로** 쓴다(`日本語`, `한국어`). 읽을 줄 아는 사람이 찾는 표기다.
 * 열고 닫는 규칙은 계정 메뉴와 같다 — 바깥 클릭·Esc 로 닫히고 ArrowDown 으로 첫 항목에 간다
 * (DESIGN.md §4 계정 영역). 보더 1px · 반경 0 · 그림자 없음.
 */
const LANGUAGES = [
  { code: 'ko', label: '한국어', href: '/' },
  { code: 'ja', label: '日本語', href: '/ja' },
] as const;

export type SiteLanguage = (typeof LANGUAGES)[number]['code'];

/** 트리거의 스크린리더 이름. 지금 화면의 언어로 읽힌다 */
const TRIGGER_LABEL: Record<SiteLanguage, string> = { ko: '언어 선택', ja: '言語を選択' };

export function LanguageSwitch({ current }: { current: SiteLanguage }) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const firstItemRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => firstItemRef.current?.focus());
          }
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        className="flex h-11 items-center justify-center gap-1 px-1.5 text-ink"
      >
        <span className="sr-only">{TRIGGER_LABEL[current]}</span>
        <Globe />
        <ChevronDown
          size={12}
          className={cn('transition-transform duration-[var(--motion-quick)]', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={TRIGGER_LABEL[current]}
          className="absolute right-0 top-full z-[var(--z-dropdown)] mt-1 min-w-[160px] border border-outline bg-paper py-2"
        >
          {LANGUAGES.map((l, i) =>
            l.code === current ? (
              // 지금 언어는 링크가 아니다 — 눌러도 갈 곳이 없다. 굵기로 표시한다.
              <span
                key={l.code}
                ref={i === 0 ? (el) => { firstItemRef.current = el; } : undefined}
                role="menuitem"
                aria-current="true"
                aria-disabled="true"
                tabIndex={-1}
                lang={l.code}
                className="flex min-h-11 items-center px-4 text-body font-semibold text-ink"
              >
                {l.label}
              </span>
            ) : (
              <Link
                key={l.code}
                ref={i === 0 ? (el) => { firstItemRef.current = el; } : undefined}
                href={l.href}
                role="menuitem"
                lang={l.code}
                hrefLang={l.code}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center px-4 text-body text-ink hover:bg-skeleton"
              >
                {l.label}
              </Link>
            ),
          )}
        </div>
      )}
    </div>
  );
}
