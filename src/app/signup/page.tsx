import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/layout/auth-shell';
import { formatPhone, safeNext } from '@/lib/signup';
import { loadMember, needsSignup } from '@/lib/signup.server';
import { getSessionUser } from '@/lib/supabase/auth';
import { SignupForm } from './signup-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: '회원가입', robots: { index: false } };

/**
 * 가입 마치기 — 소셜 로그인 뒤 처음 한 번 (2026-12-25 운영자 결정).
 *
 * 이미 마친 회원은 원래 가려던 곳으로 보낸다. 비로그인은 로그인부터 한다.
 */
export default async function SignupPage({ searchParams }: PageProps<'/signup'>) {
  const next = safeNext((await searchParams).next);
  const user = await getSessionUser();
  if (!user) redirect(`/login?mode=signup&next=${encodeURIComponent(next)}`);
  if (!(await needsSignup(user.id))) redirect(next);
  const { row } = await loadMember(user.id);

  return (
    <AuthShell title="회원가입">
      <SignupForm next={next} name={row?.name ?? ''} phone={formatPhone(row?.phone)} />
    </AuthShell>
  );
}
