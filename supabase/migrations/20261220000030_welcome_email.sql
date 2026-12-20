-- =============================================================================
-- 회원가입 환영 메일 — 한 번만 보내기 위한 표시 (2026-12-20)
--
-- 로그인 콜백이 `welcome_email_sent_at is null` 인 행을 **먼저 채우고(claim) 그 다음 보낸다.**
-- 같은 사람이 두 탭에서 동시에 로그인해도 update 하나만 행을 얻으므로 두 번 가지 않는다.
--
-- 이미 가입한 회원은 지금 시각으로 채운다 — 이 컬럼이 생겼다고 기존 회원에게 환영 메일이 가면 안 된다.
-- 고객 롤은 이 컬럼을 쓸 일이 없다. 콜백은 service_role 로 쓴다.
-- =============================================================================
alter table customers add column if not exists welcome_email_sent_at timestamptz;

update customers set welcome_email_sent_at = now() where welcome_email_sent_at is null;

comment on column customers.welcome_email_sent_at is
  '회원가입 환영 메일을 보낸(보내기로 확정한) 시각. null 이면 아직. 기존 회원은 마이그레이션 시각으로 채웠다 (20261220000030).';
