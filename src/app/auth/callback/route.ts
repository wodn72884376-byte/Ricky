import { NextResponse, type NextRequest } from 'next/server';
import { publicEnv } from '@/lib/env';
import { sendEmail } from '@/lib/email/send';
import { welcomeEmail } from '@/lib/email/templates';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

/**
 * 소셜 로그인 콜백. 코드를 세션으로 교환한 뒤 원래 목적지로 보낸다.
 *
 * 제공자(구글·네이버·카카오)가 동의를 거절당하면 코드 대신 `error` 를 붙여 돌아온다.
 * 이때 "코드가 없다"로 뭉뚱그리면 사용자가 왜 실패했는지 알 수 없다 — 취소인지 장애인지
 * 구분해서 로그인 화면에 넘긴다.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);

  const nextParam = searchParams.get('next') ?? '/';
  // 오픈 리다이렉트 방지: 같은 오리진의 경로만 허용한다.
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';

  const back = (reason: string) =>
    NextResponse.redirect(`${origin}/login?error=${reason}&next=${encodeURIComponent(next)}`);

  // 사용자가 동의 화면에서 취소한 경우. 장애가 아니므로 다르게 안내한다.
  const oauthError = searchParams.get('error');
  if (oauthError) {
    return back(oauthError === 'access_denied' ? 'cancelled' : 'provider');
  }

  const code = searchParams.get('code');
  if (!code) return back('missing_code');

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return back('exchange_failed');

  if (data.user) await maybeSendWelcome(data.user.id, data.user.email ?? null);

  return NextResponse.redirect(`${origin}${next}`);
}

/**
 * 첫 로그인(= 가입)이면 환영 메일을 한 번 보낸다 (2026-12-20).
 *
 * 순서: `welcome_email_sent_at` 이 비어 있는 행을 **먼저 채우고**, 채운 경우에만 보낸다.
 * 동시에 두 번 로그인해도 행을 얻는 update 는 하나뿐이다. 기존 회원은 마이그레이션이 채워 두었다.
 *
 * 메일이 실패해도 로그인은 막지 않는다. 이메일이 없는 계정(네이버·카카오 일부)은 보내지 않고 표시만 남긴다.
 * 마이그레이션(20261220000030) 전이면 update 가 실패하고, 그때는 아무것도 보내지 않는다.
 */
async function maybeSendWelcome(userId: string, email: string | null) {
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
    console.error('[auth] 환영 메일 처리 실패', e instanceof Error ? e.name : 'unknown');
  }
}
