import Image from 'next/image';
import Link from 'next/link';
import { LoginForm } from './login-form';
import { ChevronRight } from '@/components/ui/icons';
import { RickyWordmark } from '@/components/ui/ricky-logo';

/**
 * 로그인 · 회원가입.
 *
 * 레퍼런스의 **분할 화면**을 가져왔다 — 왼쪽 전면 사진, 오른쪽 폼. 이 브랜드는 사진이
 * 무게를 지므로 인증 화면에서도 사진을 버리지 않는다.
 *
 * 가져오지 않은 것: 그라디언트 배경, 12px 반경, 파란 링크.
 *
 * 인증은 소셜 셋(구글·네이버·카카오)뿐이다. 비밀번호가 없으므로 `비밀번호 찾기`도,
 * `로그인 유지`도 없다. 로그인과 회원가입은 **같은 동작**이다 — `mode=signup`은 문구만 바꾼다.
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

export const metadata = { title: '로그인' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams;
  const signup = params.mode === 'signup';
  const raw = typeof params.next === 'string' ? params.next : '/';
  const next = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
  const failure = typeof params.error === 'string' ? ERROR_KO[params.error] ?? ERROR_KO.provider : null;

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* 왼쪽 — 사진. 모바일에서는 짧은 배너로 접힌다. */}
      <div className="relative h-40 w-full shrink-0 overflow-hidden bg-skeleton lg:h-auto lg:w-1/2 lg:flex-1">
        <Image
          src="/images/gateways/arcteryx.webp"
          alt="큰 배낭을 멘 사람이 아침 안개가 걸린 능선에 서서 골짜기를 내려다보고 있다"
          fill
          sizes="(max-width: 1024px) 100vw, 50vw"
          priority
          className="object-cover"
        />
      </div>

      {/* 오른쪽 — 폼 */}
      <div className="flex flex-1 items-center justify-center px-5 py-16 lg:px-12">
        <div className="w-full max-w-[400px]">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 text-ink"
          >
            <ChevronRight className="rotate-180" />
            <RickyWordmark className="h-[15px] w-auto" />
          </Link>

          <h1 className="mt-8 text-headline font-medium">{signup ? '회원가입' : '로그인'}</h1>
          <p className="mt-3 text-body text-muted-text">
            {signup
              ? '별도 비밀번호 설정 없이 사용 중인 소셜 계정으로 간편하게 가입하실 수 있습니다.'
              : '가입하신 소셜 계정을 선택해 로그인해 주시기 바랍니다.'}
          </p>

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
              href={signup ? '/login' : '/login?mode=signup'}
              className="font-semibold text-ink underline underline-offset-4"
            >
              {signup ? '로그인' : '회원가입'}
            </Link>
          </p>
          {/* 소셜 로그인은 가입과 로그인이 같은 동작이다. 그 사실을 숨기지 않는다. */}
          <p className="mt-3 text-meta text-muted-text">
            {signup
              ? '이미 가입된 계정을 선택하시면 바로 로그인됩니다.'
              : '처음 이용하시는 계정이라면 회원가입이 함께 진행됩니다.'}
          </p>

          <p className="mt-10 text-meta text-muted-text">
            가입 시{' '}
            <Link href="/policy/terms" className="text-ink underline underline-offset-4">
              이용약관
            </Link>
            과{' '}
            <Link href="/policy/privacy" className="text-ink underline underline-offset-4">
              개인정보처리방침
            </Link>
            에 동의하게 됩니다.
          </p>
        </div>
      </div>
    </div>
  );
}
