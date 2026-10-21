import 'server-only';

import { redirect } from 'next/navigation';
import { getSessionUser, type SessionUser } from '@/lib/supabase/auth';

/**
 * 관리자 확인.
 *
 * 레이아웃의 가드는 화면 렌더를 막을 뿐 **서버 액션 호출은 막지 않는다.** 액션은 이걸로
 * 스스로 다시 확인한다. 페이지에서도 `createAdminClient()`(RLS 우회)를 쓰기 직전에는
 * 반드시 이걸 거친다 — 레이아웃과 페이지는 병렬로 렌더되므로 레이아웃 가드에 기대지 않는다.
 */
export async function requireAdmin(): Promise<SessionUser | null> {
  const user = await getSessionUser();
  return user?.isAdmin ? user : null;
}

/** 페이지용. 관리자가 아니면 렌더하지 않고 돌려보낸다. */
export async function requireAdminPage(next: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!user.isAdmin) redirect('/');
  return user;
}
