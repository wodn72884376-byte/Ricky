-- =============================================================================
-- 20261008000018 — 재고 리포트를 관리자 화면에서 본다
-- =============================================================================
--
-- 스크래퍼는 회차마다 `스크래핑/data/재고-<tag>.html` 을 만든다. 그런데 그 파일은
-- 수집 PC 에만 있고, 관리자 화면(Netlify)은 그 디스크를 읽지 못한다. 그래서
-- 적재 단계(`db:stock-load --commit`, 감시 서비스가 회차마다 부른다)가 리포트도
-- 함께 올린다.
--
-- html 은 스크래퍼의 renderStockHtml 이 만든 한 장짜리 문서 그대로다. 렌더러를
-- 두 벌 두지 않으려는 것이다. 관리자 화면은 이것을 sandbox iframe(srcdoc, 같은
-- 출처 아님)에 띄우므로 리포트 안의 스크립트가 관리자 세션에 닿지 못한다.
--
-- **원가(CAD)가 들어 있다 — 관리자 전용이다** (CLAUDE.md 규칙 1). 공개 정책을
-- 두지 않고, anon 에게는 권한 자체를 주지 않는다.
--
-- 오래된 회차는 적재 스크립트가 지운다(최근 30개만 남긴다). 회차당 ~200KB 다.
-- =============================================================================

create table stock_reports (
  tag          text primary key,                 -- 회차 표지 (예: 20261006041835)
  generated_at timestamptz not null,             -- 수집 시작 시각
  summary      jsonb not null default '{}'::jsonb, -- 화면 머리의 숫자들 (src/lib/db/stock-report.ts)
  html         text not null,
  created_at   timestamptz not null default now()
);

create index stock_reports_generated_at_idx on stock_reports (generated_at desc);

alter table stock_reports enable row level security;

create policy stock_reports_admin_all on stock_reports
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on stock_reports from anon;
