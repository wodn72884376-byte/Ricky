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
 * 찜은 옵션 단위라 사이즈가 있어야 한다 (src/lib/wishlist.ts). 고르기 전에 누르면
 * 담기 버튼과 똑같이 사이즈 칸으로 데려간다(`onNeedSize`).
 *
 * 비로그인이어도 **폼을 감추지 않는다.** 눌러 보고 나서 안내가 뜬다 —
 * 고른 색상·사이즈를 들고 로그인 화면으로 밀면 돌아왔을 때 선택이 날아간다.
 *
 * 버튼 상자를 주지 않는다 — 구매 버튼과 다투지 않게 글자 링크로 둔다.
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
  onNeedSize: () => void;
  className?: string;
}) {
  return (
    // 확인 전에는 누를 수 없게 둔다. 이미 찜한 것을 모르고 누르면 찜이 풀린다
    <Suspense fallback={<WishForm {...props} wishedKeys={[]} pendingKeys />}>
      <Resolved {...props} wishedKeys={wishedKeys} />
    </Suspense>
  );
}

function Resolved({
  wishedKeys,
  ...props
}: Omit<React.ComponentProps<typeof WishForm>, 'wishedKeys'> & { wishedKeys: Promise<string[]> }) {
  return <WishForm {...props} wishedKeys={use(wishedKeys)} />;
}

function WishForm({
  slug,
  color,
  size,
  wishedKeys,
  pendingKeys = false,
  onNeedSize,
  className,
}: {
  slug: string;
  color: string;
  size: string | null;
  wishedKeys: string[];
  /** 찜 목록을 아직 읽는 중 */
  pendingKeys?: boolean;
  onNeedSize: () => void;
  className?: string;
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
    <form
      action={action}
      onSubmit={(e) => {
        if (size !== null) return;
        e.preventDefault();
        onNeedSize();
      }}
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="color" value={color} />
      <input type="hidden" name="size" value={size ?? ''} />

      <Submit disabled={pendingKeys} wished={wished} className={className} />

      {state.status === 'signin' && (
        <p role="status" className="mb-2 text-meta leading-relaxed text-muted-text">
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
        <p role="alert" className="mb-2 text-meta text-error">{state.message}</p>
      )}
    </form>
  );
}

function Submit({ disabled, wished, className }: { disabled: boolean; wished: boolean; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-pressed={wished}
      className={cn(
        'flex min-h-11 items-center gap-1.5 disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
    >
      <Heart filled={wished} />
      {wished ? '찜한 상품' : '찜하기'}
    </button>
  );
}
