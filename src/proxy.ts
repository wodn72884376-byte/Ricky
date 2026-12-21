import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { hasSupabaseEnv, publicEnv } from '@/lib/env';

/**
 * Supabase 세션 쿠키 갱신.
 * Next 16에서 middleware는 proxy로 이름이 바뀌었고 런타임은 nodejs로 고정된다.
 */
export async function proxy(request: NextRequest) {
  /*
    `/dev`는 컴포넌트 프리뷰다. 더미 상품과 가짜 주문이 들어 있어서
    프로덕션에 열려 있으면 검색에 가짜 상품이 뜨고, 실제 화면과 헷갈린다.
    robots로도 막지만 그건 요청이지 차단이 아니다 — 여기서 실제로 막는다.
  */
  if (process.env.NODE_ENV === 'production' && request.nextUrl.pathname.startsWith('/dev')) {
    return new NextResponse(null, { status: 404 });
  }

  /*
    현재 경로를 헤더로 흘려 준다. 레이아웃은 자기 경로를 모르는데, 로그인 벽이
    "원래 가려던 곳"으로 되돌리려면 그 값이 필요하다 (`(store)/account/layout.tsx`).
    요청자가 보낸 동명의 헤더는 여기서 덮어쓴다 — 신뢰 경계 안에서 우리가 정하는 값이다.
  */
  const headers = new Headers(request.headers);
  headers.set('x-pathname', request.nextUrl.pathname + request.nextUrl.search);

  let response = NextResponse.next({ request: { headers } });

  // Supabase가 설정되지 않았으면 세션 갱신할 것도 없다.
  // 모든 요청을 지나는 코드라 여기서 던지면 사이트 전체가 죽는다.
  if (!hasSupabaseEnv()) return response;

  const supabase = createServerClient(
    publicEnv().NEXT_PUBLIC_SUPABASE_URL,
    publicEnv().NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request: { headers } });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  /*
    토큰 갱신을 트리거한다. 권한 판정은 각 라우트(RLS + is_admin)에서 수행한다.
    `getUser()` 가 아니라 `getClaims()` 다 (2026-12-19). getUser 는 로그인한 사람의 **모든 요청**마다
    Supabase Auth 를 한 번 더 다녀왔다. getClaims 도 만료된 토큰은 갱신하고(내부에서 getSession),
    서명은 공개키로 여기서 검증한다 — 대칭 키 프로젝트면 알아서 getUser 로 돌아간다.
  */
  await supabase.auth.getClaims();

  return response;
}

export const config = {
  matcher: [
    // 정적 자산과 이미지 최적화 요청은 제외. 웹훅·챗봇 API는 세션이 없는 서버 간 요청이라 뺀다
    '/((?!api/stripe/|api/cs-kakao|api/cs-talktalk|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
