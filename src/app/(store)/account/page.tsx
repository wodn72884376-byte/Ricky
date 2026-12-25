import Link from 'next/link';
import { Container, NarrowShell } from '@/components/layout/container';
import { Button, ButtonLink } from '@/components/ui/button';
import { formatKoDate } from '@/lib/date';
import { getSessionUser } from '@/lib/supabase/auth';
import { formatPhone } from '@/lib/signup';
import { loadMember } from '@/lib/signup.server';
import { signOut } from './actions';
import { ProfileForm } from './profile-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: '내 정보' };

/**
 * 내 정보.
 *
 * 로그인 확인은 `layout.tsx` 가 끝냈다.
 *
 * 가입 때 받은 이름·연락처와 광고 수신 여부를 여기서 고친다 (2026-12-25). 이름·연락처는 주문서에
 * 미리 채워진다. 배송지·이메일·개인통관고유부호는 계정이 아니라 **주문마다** 받는다
 * (`orders.contact_email` not null · 20260829000008 B).
 *
 * 이 화면이 먼저 답하는 질문은 **나는 지금 어떤 계정으로 들어와 있나** 이다.
 * 이메일이 없는 계정이 있어서(네이버·카카오) 그 답이 자명하지 않다.
 */

/** 계정 메뉴(`account-menu.tsx`)의 표기와 같아야 한다 — 같은 계정이 화면마다 다르게 불리면 안 된다 */
const PROVIDER_KO: Record<string, string> = {
  google: '구글',
  kakao: '카카오',
  'custom:naver': '네이버',
};

export default async function AccountPage() {
  const user = await getSessionUser();
  // 레이아웃과 페이지는 병렬로 렌더된다. 비로그인이면 레이아웃(Gate)이 /login 으로 보내므로
  // 여기서는 아무것도 그리지 않는다 — `!` 로 단정하면 그 사이에 null 을 읽어 서버 에러가 난다.
  if (!user) return null;
  // 레이아웃의 가입 확인과 같은 조회를 나눠 쓴다 (cache)
  const { row: profile } = await loadMember(user.id);
  const providerKo = user.provider ? (PROVIDER_KO[user.provider] ?? user.provider) : null;

  return (
    <Container as="section" className="py-12 lg:py-16">
      <NarrowShell width="prose">
        <h1 className="text-headline font-medium">내 정보</h1>

        <dl className="mt-10 border-t border-outline">
          <Row term="로그인 계정">
            {providerKo ? `${providerKo} 계정` : '소셜 계정'}
          </Row>
          <Row term="이메일">
            {user.email ?? (
              /*
                네이버는 `openid`·`profile` 만 주므로 이메일이 없는 회원이 생긴다.
                빈칸으로 두면 "안 불러와졌나" 싶어진다 — 없는 이유를 적는다 (§12-8).
              */
              <span className="text-muted-text">
                {providerKo ?? '해당'} 계정은 이메일 정보가 연동되지 않습니다. 주문 시 연락받으실 이메일 주소를 직접 입력해 주시기 바랍니다.
              </span>
            )}
          </Row>
          {profile?.created_at && <Row term="가입일">{formatKoDate(profile.created_at)}</Row>}
        </dl>

        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/account/orders" chevron>주문 내역</ButtonLink>
          <ButtonLink href="/support#inquiry">1:1 문의</ButtonLink>
        </div>

        {profile && (
          <section className="mt-12 border-t border-outline pt-8">
            <h2 className="text-editorial font-medium">회원 정보</h2>
            <ProfileForm
              name={profile.name ?? ''}
              phone={formatPhone(profile.phone)}
              marketing={profile.marketing_opt_in}
              marketingNote={
                profile.marketing_changed_at &&
                `${formatKoDate(profile.marketing_changed_at)}에 ${profile.marketing_opt_in ? '수신에 동의' : '수신을 거부'}하셨습니다.`
              }
            />
            <p className="mt-6 text-meta leading-relaxed text-muted-text">
              이름과 휴대전화는 주문서의 받는 분 칸에 미리 채워지며, 주문하실 때 바꾸실 수 있습니다. 배송지와
              개인통관고유부호는 계정에 저장하지 않고 주문 시마다 입력받습니다.
            </p>
          </section>
        )}

        <div className="mt-12 border-t border-outline pt-8">
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="md">로그아웃</Button>
          </form>
          <p className="mt-4 text-meta leading-relaxed text-muted-text">
            회원 탈퇴를 원하시면{' '}
            <Link href="/support#inquiry" className="text-ink underline underline-offset-4">
              1:1 문의
            </Link>
            로 요청해 주시기 바랍니다. 주문 내역은 전자상거래법에 따른 법정 보관 기간 경과 후 파기됩니다.
          </p>
        </div>
      </NarrowShell>
    </Container>
  );
}

/** 정의 목록 한 줄. 라벨 폭을 고정해 값이 세로로 정렬된다 */
function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-outline py-5 md:flex-row md:gap-6">
      <dt className="w-28 shrink-0 text-util text-muted-text">{term}</dt>
      <dd className="text-util leading-relaxed text-ink">{children}</dd>
    </div>
  );
}
