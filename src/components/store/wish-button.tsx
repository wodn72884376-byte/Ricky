'use client';

import { Suspense, use, useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import Link from 'next/link';
import { Heart } from '@/components/ui/icons';
import { toggleWish } from '@/app/(store)/account/wishlist/actions';
import { WISH_INITIAL, wishKey } from '@/lib/wishlist';
import { cn } from '@/lib/utils/cn';

/**
 * 찜 버튼.
 *
 * **사이즈를 고른 뒤에만 눌린다** — 찜은 옵션 단위이고, 사이즈가 없으면 무엇을 담을지
 * 정해지지 않는다 (src/lib/wishlist.ts). 고르기 전에는 눌리지 않고 그 이유를 옆에 적는다.
 *
 * 비로그인이어도 **폼을 감추지 않는다.** 눌러 보고 나서 안내가 뜬다 —
 * 고른 색상·사이즈를 들고 로그인 화면으로 밀면 돌아왔을 때 선택이 날아간다.
 *
 * 반전 블랙을 쓰지 않는다. 화면당 하나뿐인 반전 CTA 는 구매가 갖는다 (DESIGN.md §4).
 * 활성 표시는 색이 아니라 **채움**이다 — 하트 안이 검게 찬다.
 */
export function WishButton({
  wishedKeys,
  ...props
}: {
  slug: string;
  color: string;
  size: string | null;
  /**
   * 서버가 읽는 "이미 찜한" 색상·사이즈 조합 — **기다리지 않고 약속으로 받는다** (2026-12-19).
   * 로그인 상태에서 이 조회가 Supabase 를 서너 번 다녀와서, 페이지가 이걸 기다리면
   * 상품을 누른 뒤 화면이 뜨기까지 몇 초가 걸렸다. 지금은 페이지가 먼저 뜨고 이 버튼만 뒤에 채워진다.
   */
  wishedKeys: Promise<string[]>;
}) {
  return (
    // 확인 전에는 누를 수 없게 둔다. 이미 찜한 것을 모르고 누르면 찜이 풀린다
    <Suspense fallback={<WishForm {...props} wishedKeys={[]} pendingKeys />}>
      <Resolved {...props} wishedKeys={wishedKeys} />
    </Suspense>
  );
}

function Resolved({ wishedKeys, ...props }: { slug: string; color: string; size: string | null; wishedKeys: Promise<string[]> }) {
  return <WishForm {...props} wishedKeys={use(wishedKeys)} />;
}

function WishForm({
  slug,
  color,
  size,
  wishedKeys,
  pendingKeys = false,
}: {
  slug: string;
  color: string;
  size: string | null;
  wishedKeys: string[];
  /** 찜 목록을 아직 읽는 중 */
  pendingKeys?: boolean;
}) {
  const [state, action] = useActionState(toggleWish, WISH_INITIAL);

  /*
    서버가 알려준 초기 상태에 이번 세션의 토글 결과를 얹는다. 라우터 새로고침을 기다리면
    누른 뒤 한 박자 늦게 채워져서 눌렸는지 알 수 없다.
  */
  const initial = size !== null && wishedKeys.includes(wishKey(color, size));
  const wished =
    state.status === 'saved' ? true : state.status === 'removed' ? false : initial;

  return (
    <form action={action} className="mt-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="color" value={color} />
      <input type="hidden" name="size" value={size ?? ''} />

      <Submit disabled={size === null || pendingKeys} wished={wished} />

      {size === null && (
        <p className="mt-2 text-meta text-muted-text">사이즈를 선택하시면 찜하실 수 있습니다.</p>
      )}
      {state.status === 'signin' && (
        <p role="status" className="mt-2 text-meta leading-relaxed text-muted-text">
          찜은 회원 전용입니다.{' '}
          <Link
            href={`/login?next=${encodeURIComponent(`/products/${slug}`)}`}
            className="text-ink underline underline-offset-4"
          >
            로그인하기
          </Link>
        </p>
      )}
      {state.status === 'error' && (
        <p role="alert" className="mt-2 text-meta text-error">{state.message}</p>
      )}
    </form>
  );
}

function Submit({ disabled, wished }: { disabled: boolean; wished: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-pressed={wished}
      className={cn(
        'flex h-13 w-full items-center justify-center gap-2 rounded-ghost border border-outline',
        'bg-paper text-cta font-bold text-ink',
        'transition-colors duration-[var(--motion-quick)] ease-out hover:border-ink',
        'disabled:pointer-events-none disabled:opacity-40',
      )}
    >
      <Heart filled={wished} />
      {wished ? '찜한 상품' : '찜하기'}
    </button>
  );
}
