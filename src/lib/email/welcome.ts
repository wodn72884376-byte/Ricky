import 'server-only';

import { publicEnv } from '@/lib/env';
import { sendEmail } from '@/lib/email/send';
import { welcomeEmail } from '@/lib/email/templates';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * 가입을 마치면 환영 메일을 한 번 보낸다 (2026-12-20 · 가입 화면이 생기며 콜백에서 옮김 2026-12-25).
 *
 * 순서: `welcome_email_sent_at` 이 비어 있는 행을 **먼저 채우고**, 채운 경우에만 보낸다.
 * 동시에 두 번 로그인해도 행을 얻는 update 는 하나뿐이다. 기존 회원은 마이그레이션이 채워 두었다.
 *
 * 메일이 실패해도 로그인은 막지 않는다. 이메일이 없는 계정(네이버·카카오 일부)은 보내지 않고 표시만 남긴다.
 * 마이그레이션(20261220000030) 전이면 update 가 실패하고, 그때는 아무것도 보내지 않는다.
 */
export async function maybeSendWelcome(userId: string, email: string | null) {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from('customers')
      .update({ welcome_email_sent_at: new Date().toISOString() })
      .eq('id', userId)
      .is('welcome_email_sent_at', null)
      .select('id');
    if (!data?.length || !email) return;
    const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
    await sendEmail(email, welcomeEmail({ site }), 'welcome');
  } catch (e) {
    console.error('[signup] 환영 메일 처리 실패', e instanceof Error ? e.name : 'unknown');
  }
}
