-- =============================================================================
-- 20261225000042 — 가입 화면에서 받는 정보
-- =============================================================================
--
-- 소셜 로그인 뒤 처음 한 번 이름·연락처·약관 동의·광고 수신 동의(선택)를 받는다 (운영자 결정 2026-12-25).
--
-- 기존 회원을 채우지 않는다. 동의한 적 없는 사람을 동의한 것으로 적을 수 없으므로, 다음 로그인 때 한 번 묻는다.
-- 이 파일을 실행하기 전에는 가입 화면이 뜨지 않고 예전처럼 바로 로그인된다 (src/lib/signup.server.ts).
--
-- phone 은 20260825000001 부터 있던 칸이다. RLS 는 customers_self · customers_self_update 그대로 쓴다.
-- =============================================================================

alter table customers
  add column if not exists signup_completed_at  timestamptz,
  add column if not exists marketing_opt_in     boolean not null default false,
  add column if not exists marketing_changed_at timestamptz;

comment on column customers.signup_completed_at is
  '가입 화면에서 이용약관과 개인정보 수집·이용에 동의하고 가입을 마친 시각. null 이면 아직 마치지 않았다.';
comment on column customers.marketing_opt_in is
  '광고성 정보(이메일·문자) 수신 동의. true 인 회원에게만 보낸다.';
comment on column customers.marketing_changed_at is
  '수신 동의 또는 거부로 바꾼 시각. 동의한 적도 거부한 적도 없으면 null.';
