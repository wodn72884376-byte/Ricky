import { Suspense, type ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { safeNext, signupPath } from '@/lib/signup';
import { needsSignup } from '@/lib/signup.server';
import { getSessionUser } from '@/lib/supabase/auth';
import { AccountSkeleton } from '@/components/store/account-skeleton';

/**
 * 계정 영역의 로그인 벽.
 *
 * **서버에서 막는다.** 클라이언트에서 막으면 빈 목록이 한 번 그려졌다 사라져서
 * "주문이 없다"와 "볼 수 없다"가 같은 화면으로 보인다.
 *
 * RLS(`orders_self_read`)가 이미 남의 주문을 막지만, 그것만으로는 비로그인 방문자에게
 * **빈 주문 내역**을 보여주게 된다 — 없는 게 아니라 볼 수 없는 것이므로 그렇게 쓴다
 * (DESIGN.md §12-8).
 *
 * 레이아웃은 자기 경로를 모른다. `proxy.ts` 가 넣어 준 `x-pathname` 으로 원래 가려던 곳을
 * 알아내 로그인 후 되돌린다 — 없으면 계정 첫 화면으로 보낸다.
 */
export default function AccountLayout({ children }: { children: ReactNode }) {
  /*
    확인은 Suspense 안에서 한다 (2026-12-19). 레이아웃이 세션을 기다리면 그동안
    `loading.tsx` 도 뜨지 않아서(같은 폴더의 레이아웃은 감싸지 못한다) 누른 뒤 이전 화면이
    그대로 멈춰 있었다. 지금은 자리가 먼저 그려지고 확인이 끝나면 채워진다.
    그 대가로 비로그인 첫 진입은 307 이 아니라 스트림 안의 리다이렉트가 된다 — 계정 화면은
    색인 대상이 아니므로 상관없다.
  */
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

async function Gate({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  const pending = user ? await needsSignup(user.id) : false;
  if (user && !pending) return children;

  const next = safeNext((await headers()).get('x-pathname') ?? '/account');
  redirect(pending ? signupPath(next) : `/login?next=${encodeURIComponent(next)}`);
}
