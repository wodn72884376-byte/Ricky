import 'server-only';

import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

type Db = Awaited<ReturnType<typeof createClient>>;

export type Member = {
  name: string | null;
  phone: string | null;
  created_at: string;
  signup_completed_at: string | null;
  marketing_opt_in: boolean;
  marketing_changed_at: string | null;
};

/**
 * 회원 한 사람의 정보. `row` 가 null 이면 아직 행이 없는 회원이다.
 * **못 읽었으면 `ok: false`** — 칸이 없거나(20261225000042 실행 전) DB 장애다.
 *
 * id 로 거른다. 관리자는 RLS 로 모든 회원이 보여서 거르지 않으면 여러 줄이 온다.
 */
async function readMember(db: Db, userId: string): Promise<{ ok: boolean; row: Member | null }> {
  const { data, error } = await db
    .from('customers')
    .select('name, phone, created_at, signup_completed_at, marketing_opt_in, marketing_changed_at')
    .eq('id', userId)
    .maybeSingle();
  return { ok: !error, row: data };
}

/** 화면용. 요청 하나에 한 번만 읽는다 */
export const loadMember = cache(async (userId: string) => readMember(await createClient(), userId));

/**
 * 가입 화면을 마쳐야 하는가. **못 읽었으면 묻지 않는다** — 저장도 안 될 화면에 회원을 가두지 않는다.
 * 로그인 콜백은 방금 만든 세션을 쥔 클라이언트를 넘긴다.
 */
export async function needsSignup(userId: string, db?: Db): Promise<boolean> {
  const { ok, row } = db ? await readMember(db, userId) : await loadMember(userId);
  return ok && !row?.signup_completed_at;
}
