-- =============================================================================
-- 20261107000020 — 공식몰 URL 로 상품 등록하기 (등록 대기열)
-- =============================================================================
--
-- 관리자 화면에 공식몰 상품 URL 을 붙여넣으면 여기에 한 줄이 쌓인다. 실제로 받아 오는 일은
-- 관리자 화면 서버가 아니라 **수집 PC 의 감시 서비스**가 한다 — 공식몰 일부(캐나다구스·TUMI)는
-- 서버 요청을 막아 크롬 확장·북마클릿을 거쳐야 하고, 상품 폴더·이미지도 그 PC 에 있다.
--
--   queued   관리자가 넣었다. 감시 서비스가 아직 안 봤다
--   waiting  확장 수집(또는 북마클릿)을 기다린다. 다음 수집 회차에 받아 온다
--   done     카탈로그와 DB 에 임시저장(draft)으로 들어갔다. product_slug 가 그 상품이다
--   failed   받지 못했다. message 가 이유다
--
-- 판매(active)로 바꾸는 것은 여전히 사람이 한다 — 원산지·소재·취급주의는 법정 표시라
-- 공식몰에 없으면 실물 라벨로 채워야 한다 (CLAUDE.md 규칙 5).
-- =============================================================================

create table intake_requests (
  id            uuid primary key default gen_random_uuid(),
  url           text not null check (url ~ '^https://'),
  brand_slug    text,
  -- 주소·상품명으로 성별을 못 읽는 상품에 사람이 준다. 비우면 자동 판단
  gender        text check (gender in ('men', 'women', 'unisex', 'kids')),
  status        text not null default 'queued' check (status in ('queued', 'waiting', 'done', 'failed')),
  message       text,
  product_slug  text,
  requested_by  uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  finished_at   timestamptz
);

-- 같은 주소를 처리 중에 또 넣지 않는다. 끝난(done·failed) 건은 다시 넣을 수 있다
create unique index intake_requests_open_url on intake_requests (url) where status in ('queued', 'waiting');
create index intake_requests_status_idx on intake_requests (status, created_at);

create trigger intake_requests_touch before update on intake_requests
  for each row execute function touch_updated_at();

alter table intake_requests enable row level security;

create policy intake_requests_admin_all on intake_requests
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on intake_requests from anon;
