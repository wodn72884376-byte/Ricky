import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { hasSupabaseEnv } from '@/lib/env';

export type SessionUser = {
  id: string;
  email: string | null;
  /**
   * 로그인에 쓴 소셜 제공자(`google` · `kakao` · `custom:naver`).
   *
   * 이메일이 없는 계정이 있어서(네이버·카카오) "누구로 들어와 있는지"를 밝힐 수단이
   * 이것뿐인 화면이 있다 (20260829000008 B).
   */
  provider: string | null;
  isAdmin: boolean;
};

/**
 * 현재 로그인 사용자와 관리자 여부. 비로그인 시 null.
 *
 * **요청 하나에 한 번만 돈다** (React `cache`, 2026-12-19). 레이아웃과 페이지가 둘 다
 * 부르는데 — 둘은 병렬로 렌더되고, 각자 확인해야 안전하다(`admin/guard.ts`) — 전에는
 * 그때마다 Supabase 를 두 번씩(세션 + `is_admin`) 다녀와서 `/account` 가 느렸다.
 * 캐시는 요청 단위라 다른 사람의 결과가 섞이지 않는다.
 *
 * **`getUser()` 가 아니라 `getClaims()` 다.** getUser 는 매번 Supabase Auth 서버에
 * 묻는다. getClaims 는 JWT 서명을 공개키로 여기서 검증한다(비대칭 키일 때 — 대칭 키
 * 프로젝트면 알아서 getUser 로 돌아간다). 세션 갱신은 매 요청 `proxy.ts` 가 getUser 로 한다.
 * 관리자 여부는 여전히 DB(`is_admin`)가 판정한다 — 토큰의 주장만 믿지 않는다.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // 미설정 상태에서는 비로그인으로 취급한다. 예외를 던지면 레이아웃이 통째로 깨진다.
  if (!hasSupabaseEnv()) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;

  const { data: isAdmin } = await supabase.rpc('is_admin');

  return {
    id: claims.sub,
    email: (claims.email as string | undefined) || null,
    provider: (claims.app_metadata?.provider as string | undefined) ?? null,
    isAdmin: isAdmin === true,
  };
});
