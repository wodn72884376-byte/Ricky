'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ChevronDown, Lock, PersonOutline } from '@/components/ui/icons';
import { ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/utils/cn';

/**
 * 헤더 우측 계정 영역.
 *
 * 비로그인: `로그인` 고스트 버튼 하나
 * 로그인:   프로필 아이콘 → 드롭다운 (내 정보 / 주문 내역 / 찜한 상품 / 1:1 문의 / 로그아웃)
 *
 * 세션은 클라이언트에서 구독한다. 레이아웃에서 서버로 읽으면 홈이 정적 렌더를 잃는다.
 * `onAuthStateChange`는 외부 시스템 구독이므로 effect의 정당한 용도다.
 */

const MENU = [
  { label: '내 정보', href: '/account' },
  { label: '주문 내역', href: '/account/orders' },
  /* 2026-08-28에 뺐다가 2026-09-02에 되살렸다. DESIGN.md §4 계정 드롭다운 규격에 원래 있다 */
  { label: '찜한 상품', href: '/account/wishlist' },
  { label: '1:1 문의', href: '/support' },
];

/**
 * 로그인 라이브러리(압축 뒤 약 128KB, 첫 방문 자바스크립트의 40%)는 **로그인 흔적이 있을 때만** 받는다.
 * 헤더는 모든 화면에 있어서 그냥 import 하면 구경만 하는 손님도 전부 받는다 (2026-12-23).
 * 세션은 `@supabase/ssr` 이 `sb-…-auth-token` 쿠키에 둔다. 로그인은 다른 사이트에 다녀오는 것이라
 * 돌아올 때 화면이 새로 뜨고, 그때 여기서 다시 본다.
 */
const hasSessionCookie = () => /(?:^|;\s*)sb-[^=]*-auth-token/.test(document.cookie);
const loadClient = async () => (await import('@/lib/supabase/client')).createClientIfConfigured();

export function AccountMenu({ iconsOnly = false }: { iconsOnly?: boolean } = {}) {
  /*
    로그인 여부는 **세션의 유무**로 판단한다. 이메일로 판단하면 안 된다 —
    네이버·카카오는 이메일을 주지 않을 수 있어서(20260829000008_members_only.sql B)
    로그인한 회원이 로그아웃 상태로 보인다. 이메일은 있으면 보여주는 부가 정보다.
  */
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const firstItemRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    let alive = true;
    let stop: (() => void) | undefined;

    const apply = (session: Session | null) => {
      if (!alive) return;
      setSignedIn(session !== null);
      setEmail(session?.user.email ?? null);
      // 이메일이 없을 때 드롭다운에 "무엇으로 로그인했는지"라도 밝히기 위해 들고 있는다.
      setProvider((session?.user.app_metadata.provider as string | undefined) ?? null);
      setReady(true);
    };

    // Supabase 미설정이거나 라이브러리를 못 받으면 비로그인으로 보인다. 여기서 던지면 헤더가 모든
    // 페이지에 있으므로 사이트 전체 하이드레이션이 죽는다 — 실제로 그렇게 배포가 깨졌다.
    const start = async () => {
      const supabase = hasSessionCookie() ? await loadClient() : null;
      if (!supabase) return apply(null);
      if (!alive) return;
      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => apply(session));
      stop = () => sub.subscription.unsubscribe();
      const { data } = await supabase.auth.getSession();
      apply(data.session);
    };
    start().catch(() => apply(null));

    return () => {
      alive = false;
      stop?.();
    };
  }, []);

  // 바깥 클릭 · Esc로 닫는다. 열려 있을 때만 구독한다.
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

  async function signOut() {
    await (await loadClient())?.auth.signOut();
    setOpen(false);
  }

  // 세션 확인 전에는 자리만 잡아둔다. 로그인/로그아웃 상태가 깜빡이지 않게.
  if (!ready) return <div aria-hidden="true" className={iconsOnly ? 'size-11' : 'h-11 w-24'} />;
  if (!signedIn) return <SignedOutActions iconsOnly={iconsOnly} />;

  return (
    <AccountDropdown
      email={email}
      provider={provider}
      open={open}
      onToggle={() => setOpen((v) => !v)}
      onClose={() => setOpen(false)}
      onSignOut={signOut}
      wrapRef={wrapRef}
      firstItemRef={firstItemRef}
      menuId={menuId}
    />
  );
}

/**
 * 비로그인 상태의 어포던스. **하나다** (2026-08-28 운영자 요청).
 *
 * 로그인이 소셜뿐이라 가입과 로그인이 같은 동작이다 — 버튼 두 개는 같은 곳으로 가는
 * 두 개의 문이었고, 고르게 만들 이유가 없었다. 반전 블랙을 쓰지 않는다: 그건 구매 CTA의 몫이다.
 */
export function SignedOutActions({ iconsOnly = false }: { iconsOnly?: boolean }) {
  if (iconsOnly) {
    /* 자물쇠가 아니라 사람 아이콘이다 — 우측 줄은 로그인 여부와 무관하게 "계정" 자리다 */
    return (
      <Link href="/login" className="flex size-11 items-center justify-center text-ink">
        <PersonOutline />
        <span className="sr-only">로그인 · 회원가입</span>
      </Link>
    );
  }

  return (
    <ButtonLink href="/login" variant="ghost" size="md" className="gap-1.5">
      <Lock />
      로그인
    </ButtonLink>
  );
}

/**
 * 표현 전용. 세션을 모르므로 프리뷰에서 열린 상태로 그대로 렌더할 수 있다.
 */
/** 이메일이 없는 계정에 무엇으로 로그인했는지라도 밝힌다. */
const PROVIDER_KO: Record<string, string> = {
  google: '구글 계정',
  kakao: '카카오 계정',
  'custom:naver': '네이버 계정',
};

export function AccountDropdown({
  email,
  provider = null,
  open,
  onToggle,
  onClose,
  onSignOut,
  wrapRef,
  firstItemRef,
  menuId,
}: {
  email: string | null;
  /** 이메일이 없을 때만 쓰인다 (네이버·카카오) */
  provider?: string | null;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSignOut: () => void;
  wrapRef?: React.RefObject<HTMLDivElement | null>;
  firstItemRef?: React.RefObject<HTMLAnchorElement | null>;
  menuId: string;
}) {
  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) onToggle();
            requestAnimationFrame(() => firstItemRef?.current?.focus());
          }
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        className="flex size-11 items-center justify-center gap-1 text-ink"
      >
        <span className="sr-only">계정 메뉴{email ? ` (${email})` : ''}</span>
        <PersonOutline />
        <ChevronDown
          size={12}
          className={cn(
            'transition-transform duration-[var(--motion-quick)]',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="계정 메뉴"
          // z-dropdown(100). 스티키 헤더(200)보다 낮지만 헤더 안에 있으므로 쌓임 맥락이 같다.
          className={cn(
            'absolute right-0 top-full z-[var(--z-dropdown)] mt-1 min-w-[200px]',
            'border border-outline bg-paper py-2',
          )}
        >
          {/*
            누구로 로그인했는지 먼저 밝힌다. 이메일이 없는 계정(네이버·카카오)에서는
            제공자 이름으로 대신한다 — 빈 줄을 남기면 여백이 어긋나고, 무엇보다
            "내가 누구로 들어와 있는지"를 알 수 없다.
          */}
          <p className="truncate px-4 pb-2 text-meta text-muted-text">
            {email ?? (provider ? `${PROVIDER_KO[provider] ?? provider}으로 로그인` : '로그인됨')}
          </p>

          {MENU.map((item, i) => (
            <Link
              key={item.href}
              ref={i === 0 ? firstItemRef : undefined}
              href={item.href}
              role="menuitem"
              onClick={onClose}
              className="flex min-h-11 items-center px-4 text-body text-ink hover:bg-skeleton"
            >
              {item.label}
            </Link>
          ))}

          <hr className="my-2 border-outline" />

          <button
            type="button"
            role="menuitem"
            onClick={onSignOut}
            className="flex min-h-11 w-full items-center px-4 text-left text-body text-muted-text hover:bg-skeleton"
          >
            로그아웃
          </button>
        </div>
      )}
    </div>
  );
}
