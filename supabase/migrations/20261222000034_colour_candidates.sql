-- =============================================================================
-- 20261222000034 — 새 색상 후보 (2026-12-22)
-- =============================================================================
--
-- 재고 수집이 공식몰 페이지에서 **카탈로그에 없는 색상**을 보면 여기에 적는다
-- (스크래핑 src/stock/colour-diff.ts → scripts/load-stock.mjs). 예전에는 '못 붙음' 행 수로만
-- 세고 버렸다.
--
-- 자동으로 카탈로그에 넣지 않는다. 실측(2026-12-22): 폴로 76색 · 룰루레몬 549색 · 아크테릭스 53색이
-- 후보로 잡혔다 — 대부분 사장님이 상품을 등록할 때 고르지 않은 색상이라, 전부 넣으면 스토어가
-- 한꺼번에 수백 색상 늘어난다. 관리자 화면 「새 색상 후보」에서 고른 것만 등록 대기열
-- (intake_requests)에 넣고, 그 뒤는 지금의 URL 등록과 같은 길(사진 → 카탈로그 → DB)로 간다.
--
-- status
--   new        처음 보거나 아직 아무도 안 고름
--   requested  등록 대기열에 넣었다 (intake_request_id)
--   ignored    넣지 않기로 했다 — 다시 보여도 후보로 올리지 않는다
--   added      카탈로그에 그 색상이 생겼다 (적재가 확인해 바꾼다)
-- =============================================================================

create table colour_candidates (
  id                 uuid primary key default gen_random_uuid(),
  product_id         uuid not null references products(id) on delete cascade,
  colour             text not null,
  url                text not null,
  sizes              text[] not null default '{}',
  in_stock           int not null default 0,
  -- 관리자 전용 (원가). 고객 응답에 싣지 않는다 — CLAUDE.md 규칙 1
  cad_cents          int,
  list_cad_cents     int,
  on_sale            boolean not null default false,
  status             text not null default 'new' check (status in ('new', 'requested', 'ignored', 'added')),
  intake_request_id  uuid references intake_requests(id) on delete set null,
  first_seen_at      timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (product_id, colour)
);

create index colour_candidates_status_idx on colour_candidates (status, last_seen_at desc);

create trigger colour_candidates_touch before update on colour_candidates
  for each row execute function touch_updated_at();

alter table colour_candidates enable row level security;

create policy colour_candidates_admin_all on colour_candidates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

comment on table colour_candidates is
  '재고 수집이 공식몰에서 본, 카탈로그에 없는 색상. 관리자가 골라 등록 대기열에 넣는다. 원가 포함 — 관리자 전용.';
