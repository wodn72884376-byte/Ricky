import Link from 'next/link';
import { LoginForm } from './login-form';
import { AuthShell } from '@/components/layout/auth-shell';
import { DocumentTitle } from '@/components/store/document-title';
import { safeNext } from '@/lib/signup';

/**
 * 로그인 · 회원가입.
 *
 * 인증은 소셜 셋(구글·네이버·카카오)뿐이다. 비밀번호가 없으므로 `비밀번호 찾기`도,
 * `로그인 유지`도 없다. 로그인과 회원가입은 **같은 버튼**이다 — `mode=signup`은 문구만 바꾸고,
 * 처음 온 계정은 로그인 뒤 `/signup` 에서 이름·연락처·약관 동의를 받는다 (2026-12-25).
 *
 * `next` 는 로그인 뒤 돌아갈 곳이다. 결제·문의처럼 로그인이 필요한 화면이 여기로 보낼 때
 * 붙여 준다. 오픈 리다이렉트를 막기 위해 같은 오리진의 경로만 통과시킨다.
 */
/**
 * 콜백이 붙여 보내는 실패 사유. 취소와 장애를 구분한다 —
 * 사용자가 스스로 취소한 것을 "오류"라고 부르면 뭘 잘못했나 찾게 된다.
 */
const ERROR_KO: Record<string, string> = {
  cancelled: '로그인이 취소되었습니다. 다시 시도하시려면 아래 계정을 선택해 주시기 바랍니다.',
  provider: '소셜 로그인 연결 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주시기 바랍니다.',
  missing_code: '로그인이 정상적으로 완료되지 않았습니다. 처음부터 다시 시도해 주시기 바랍니다.',
  exchange_failed: '로그인 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.',
};

const titleOf = (signup: boolean) => (signup ? '회원가입' : '로그인');

export async function generateMetadata({ searchParams }: PageProps<'/login'>) {
  return { title: titleOf((await searchParams).mode === 'signup') };
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams;
  const signup = params.mode === 'signup';
  const next = safeNext(params.next);
  const failure = typeof params.error === 'string' ? ERROR_KO[params.error] ?? ERROR_KO.provider : null;

  return (
    <AuthShell
      title={titleOf(signup)}
      lede={
        signup
          ? '별도 비밀번호 설정 없이 사용 중인 소셜 계정으로 간편하게 가입하실 수 있습니다.'
          : '가입하신 소셜 계정을 선택해 로그인해 주시기 바랍니다.'
      }
    >
      <DocumentTitle title={`${titleOf(signup)} — RICKY`} />
      <LoginForm next={next} />

      {failure && (
        <p role="alert" className="mt-5 text-body text-error">
          {failure}
        </p>
      )}

      <hr className="my-10 border-outline" />

      <p className="text-body text-muted-text">
        {signup ? '이미 계정이 있으신가요? ' : '아직 계정이 없으신가요? '}
        <Link
          href={`/login?${new URLSearchParams({ ...(signup ? {} : { mode: 'signup' }), ...(next === '/' ? {} : { next }) })}`}
          className="font-semibold text-ink underline underline-offset-4"
        >
          {signup ? '로그인' : '회원가입'}
        </Link>
      </p>
      {/* 어느 쪽을 눌러도 같은 버튼이다. 그 사실을 숨기지 않는다. */}
      <p className="mt-3 text-meta text-muted-text">
        {signup
          ? '계정을 선택하신 뒤 이름과 연락처를 입력하고 약관에 동의하시면 가입이 완료됩니다. 이미 가입된 계정은 바로 로그인됩니다.'
          : '처음 이용하시는 계정이라면 회원가입 화면으로 이어집니다.'}
      </p>
    </AuthShell>
  );
}
