'use server';

import { redirect } from 'next/navigation';
import { formatKoDate } from '@/lib/date';
import { maybeSendWelcome } from '@/lib/email/welcome';
import { parseSignup, safeNext, type FieldErrors } from '@/lib/signup';
import { needsSignup } from '@/lib/signup.server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSessionUser } from '@/lib/supabase/auth';

export type SignupState =
  | { status: 'idle' }
  | { status: 'error'; message?: string; fieldErrors?: FieldErrors; values: Record<string, string> }
  /** 광고 수신에 동의한 회원에게 처리 결과(보내는 곳 · 날짜 · 내용)를 알린다 */
  | { status: 'done'; next: string; agreedOn: string };

/**
 * 가입 마치기. 누구인지는 폼이 아니라 세션에서 읽는다.
 *
 * 쓰기는 service_role 이다 — 가입 트리거가 생기기 전 회원은 `customers` 행이 없을 수 있어 upsert 해야 하는데
 * 고객 롤에는 insert 정책이 없다. 이름·연락처는 로그에 남기지 않는다.
 */
export async function completeSignup(_prev: SignupState, formData: FormData): Promise<SignupState> {
  const next = safeNext(formData.get('next'));
  const user = await getSessionUser();
  if (!user) redirect(`/login?mode=signup&next=${encodeURIComponent(next)}`);
  // 두 탭에서 두 번 눌러도 동의 시각을 덮어쓰지 않는다
  if (!(await needsSignup(user.id))) redirect(next);

  const values = Object.fromEntries(
    ['name', 'phone', 'terms', 'privacy', 'marketing'].map((k) => [k, String(formData.get(k) ?? '')]),
  );
  const form = parseSignup((k) => formData.get(k));
  if (!form.ok) return { status: 'error', fieldErrors: form.fieldErrors, values };

  const now = new Date().toISOString();
  const { name, phone, marketing } = form.data;
  const { error } = await createAdminClient()
    .from('customers')
    .upsert(
      {
        id: user.id,
        ...(user.email ? { email: user.email } : {}),
        name,
        phone,
        signup_completed_at: now,
        marketing_opt_in: marketing,
        marketing_changed_at: marketing ? now : null,
      },
      { onConflict: 'id' },
    );
  if (error) {
    console.error('[signup] 저장 실패', error.code);
    return { status: 'error', message: '가입 정보를 저장하지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.', values };
  }

  await maybeSendWelcome(user.id, user.email);

  if (marketing) return { status: 'done', next, agreedOn: formatKoDate(now) };
  redirect(next);
}
