import Link from 'next/link';
import { Container, NarrowShell } from '@/components/layout/container';
import { Button, ButtonLink } from '@/components/ui/button';
import { formatKoDate } from '@/lib/date';
import { getSessionUser } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { signOut } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: '내 정보' };

/**
 * 내 정보.
 *
 * 로그인 확인은 `layout.tsx` 가 끝냈다.
 *
 * **프로필 편집 폼을 두지 않는다.** 배송지·연락처는 계정이 아니라 **주문마다** 받기
 * 때문이다 (`orders.contact_email` not null · 20260829000008 B). 여기에 연락처 칸을
 * 만들면 고쳐도 다음 주문에 아무 영향이 없는 죽은 입력이 된다 — 화면은 그 사실을 밝힌다.
 *
 * 이 화면이 실제로 답하는 질문은 하나다: **나는 지금 어떤 계정으로 들어와 있나.**
 * 이메일이 없는 계정이 있어서(네이버·카카오) 그 답이 자명하지 않다.
 */

/** 계정 메뉴(`account-menu.tsx`)의 표기와 같아야 한다 — 같은 계정이 화면마다 다르게 불리면 안 된다 */
const PROVIDER_KO: Record<string, string> = {
  google: '구글',
  kakao: '카카오',
  'custom:naver': '네이버',
};

async function loadProfile() {
  try {
    const supabase = await createClient();
    // RLS `customers_self` 가 본인 행만 통과시킨다. id 를 따로 비교하지 않는다.
    const { data } = await supabase
      .from('customers')
      .select('name, created_at')
      .maybeSingle();
    return data ?? null;
  } catch {
    return null;
  }
}

export default async function AccountPage() {
  // 둘은 서로 기다릴 이유가 없다 — 세션 확인은 레이아웃과 공유(cache)되고, 프로필은 RLS 가 본인 행만 준다
  const [user, profile] = await Promise.all([getSessionUser(), loadProfile()]);
  // 레이아웃과 페이지는 병렬로 렌더된다. 비로그인이면 레이아웃(Gate)이 /login 으로 보내므로
  // 여기서는 아무것도 그리지 않는다 — `!` 로 단정하면 그 사이에 null 을 읽어 서버 에러가 난다.
  if (!user) return null;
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
          {profile?.name && <Row term="이름">{profile.name}</Row>}
          {profile?.created_at && <Row term="가입일">{formatKoDate(profile.created_at)}</Row>}
        </dl>

        <p className="mt-6 text-meta leading-relaxed text-muted-text">
          수취인 정보와 연락처, 개인통관고유부호는 계정에 고정 저장하지 않고 주문 시마다 입력받습니다.
          배송지가 주문마다 다를 수 있으며, 개인통관고유부호는 반드시 실제 수취인 본인 명의여야 하기 때문입니다.
        </p>

        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/account/orders" chevron>주문 내역</ButtonLink>
          <ButtonLink href="/support#inquiry">1:1 문의</ButtonLink>
        </div>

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
