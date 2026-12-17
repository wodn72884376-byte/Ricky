-- =============================================================================
-- 재고 감시 알림 기록 (2026-12-16 운영자 요청)
--
-- 재고 기본 감시(scripts/stock-health.mjs, systemd 타이머 15분)가 새로 생긴 경보를 윈도우
-- 알림으로 띄운다. 지금까지 기록은 로컬 파일(스크래핑/data/health.log)뿐이라 배포된 관리자
-- 화면에서 볼 수 없었다. 관리자 모니터링 「감시 알림」이 이 표를 날짜(MST)별로 보여 준다.
--
-- - 쓰는 쪽은 감시 스크립트(service_role) 하나다. 화면은 읽기만 한다.
-- - key: 경보 키(src/lib/db/stock-health.ts evaluateHealth). 같은 키가 다른 때 다시 울릴 수 있어
--   (stale 등) (key, raised_at) 으로 겹침을 막는다. 예전 health.log 에서 옮긴 줄은 키가 없어 `log:` 로 시작한다.
-- - kind: 키 접두어(service-down · stale · pipeline-error · unmatched-jump · new-failed · gone ·
--   lululemon-low · price-drop · db-unreachable).
-- - notified: 윈도우 알림을 띄운 경보인가. 감시를 처음 켠 회차는 묵은 경보를 알리지 않고 기억만 한다 — false.
-- =============================================================================

create table stock_health_alerts (
  id          uuid primary key default gen_random_uuid(),
  key         text not null,
  kind        text not null default 'other',
  title       text not null,
  body        text not null default '',
  notified    boolean not null default true,
  raised_at   timestamptz not null default now(),
  unique (key, raised_at)
);

create index stock_health_alerts_raised_idx on stock_health_alerts (raised_at desc);

comment on table stock_health_alerts is
  '재고 감시가 새로 알린 경보. 관리자 모니터링 「감시 알림」이 날짜(MST)별로 보여 준다. 관리자 전용.';

alter table stock_health_alerts enable row level security;

create policy stock_health_alerts_admin_read on stock_health_alerts
  for select to authenticated using (public.is_admin());
