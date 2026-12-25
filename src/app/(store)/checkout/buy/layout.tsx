import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { safeNext, signupPath } from '@/lib/signup';
import { needsSignup } from '@/lib/signup.server';
import { getSessionUser } from '@/lib/supabase/auth';

/** 가입을 마치지 않고 온 회원은 가입 화면을 거쳐 이 주문서로 돌아온다. 비로그인은 페이지가 로그인으로 보낸다 */
export default async function BuyLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (user && (await needsSignup(user.id))) {
    redirect(signupPath(safeNext((await headers()).get('x-pathname'))));
  }
  return children;
}
