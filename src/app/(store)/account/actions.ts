'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { parseProfile, type FieldErrors } from '@/lib/signup';
import { loadMember } from '@/lib/signup.server';
import { getSessionUser } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';

/**
 * 로그아웃.
 *
 * **서버 액션이어야 한다.** 서버 컴포넌트에서는 쿠키를 쓸 수 없어서 세션이 지워지지 않는다
 * (`supabase/server.ts` 의 setAll 주석 참조). 액션에서는 쓰기가 허용된다.
 */
export async function signOut() {
  await (await createClient()).auth.signOut();
  redirect('/');
}

export type ProfileState =
  | { status: 'idle' }
  | { status: 'saved' }
  | { status: 'error'; message?: string; fieldErrors?: FieldErrors; values: Record<string, string> };

/** 이름·연락처·광고 수신 고치기. 본인 행만 고칠 수 있다 (RLS `customers_self_update`) */
export async function updateProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/account');

  const values = Object.fromEntries(['name', 'phone', 'marketing'].map((k) => [k, String(formData.get(k) ?? '')]));
  const form = parseProfile((k) => formData.get(k));
  if (!form.ok) return { status: 'error', fieldErrors: form.fieldErrors, values };

  const failed = { status: 'error', message: '저장하지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.', values } as const;
  const { row } = await loadMember(user.id);
  if (!row) return failed;

  const { name, phone, marketing } = form.data;
  const { data, error } = await (await createClient())
    .from('customers')
    .update({
      name,
      phone,
      // 동의·거부를 바꾼 때만 시각을 새로 적는다 — 이름만 고쳐도 동의 날짜가 바뀌면 근거가 사라진다
      ...(marketing !== row.marketing_opt_in
        ? { marketing_opt_in: marketing, marketing_changed_at: new Date().toISOString() }
        : {}),
    })
    .eq('id', user.id)
    .select('id');
  if (error || !data?.length) {
    console.error('[account] 회원 정보 저장 실패', error?.code);
    return failed;
  }
  revalidatePath('/account');
  return { status: 'saved' };
}
