-- =============================================================================
-- 미반영 결제 기록 · 테스트 결제 구분 · 분쟁 손실 (2026-12-23, 회계 재무 요청)
--
-- 1) payment_issues: Stripe 에서 돈은 움직였는데 주문에 반영하지 못한 건. 지금까지는 서버 로그에만
--    남아 운영자가 알 수 없었다. 웹훅(service_role)이 쓰고, 관리자가 확인하면 resolved_at 을 찍는다.
--    고객 정보(이름·주소·통관부호·메일)를 넣지 않는다 — Stripe 식별자와 금액만.
-- 2) orders.stripe_livemode: 실결제 true · 테스트 결제 false · 카드 결제가 아니거나 옛 주문 null.
--    매출 리포트는 false 를 뺀다.
-- 3) orders.dispute_*_cad_cents: 분쟁으로 잔액에서 빠져나간 금액. 이기면 되돌아와 0 이 된다.
--
-- orders 는 컬럼 단위 grant 라 새 칸은 고객 롤이 읽지 못한다(20260830000011). 셋 다 관리자 전용이다.
-- =============================================================================
create table payment_issues (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null,
  -- 같은 일로 이벤트가 여러 번 와도 한 줄 (세션·결제·분쟁 id)
  stripe_ref    text not null,
  order_id      uuid references orders(id) on delete set null,
  amount        integer,
  currency      text,
  livemode      boolean not null,
  detail        text not null default '',
  created_at    timestamptz not null default now(),
  resolved_at   timestamptz,
  unique (kind, stripe_ref)
);

create index payment_issues_open_idx on payment_issues (created_at desc) where resolved_at is null;

comment on table payment_issues is
  'Stripe 에서 돈이 움직였는데 주문에 반영하지 못한 건. 웹훅이 쓰고 관리자 대시보드가 보여 준다. 관리자 전용.';

alter table payment_issues enable row level security;

create policy payment_issues_admin_all on payment_issues
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

alter table orders
  add column if not exists stripe_livemode         boolean,
  add column if not exists dispute_loss_cad_cents  integer not null default 0 check (dispute_loss_cad_cents >= 0),
  add column if not exists dispute_fee_cad_cents   integer not null default 0 check (dispute_fee_cad_cents >= 0);

comment on column orders.stripe_livemode        is 'Stripe 실결제면 true, 테스트 결제면 false. 카드 결제가 아니거나 기록 전 주문은 null.';
comment on column orders.dispute_loss_cad_cents is '분쟁으로 CAD 잔액에서 빠져나간 순액(센트, 분쟁 수수료 포함). 이겨서 되돌아오면 그만큼 준다.';
comment on column orders.dispute_fee_cad_cents  is 'dispute_loss_cad_cents 중 분쟁 수수료(센트).';

-- 실결제 연동 전(2026-12-21)의 테스트 결제 한 건. 매출에서 빠지게 표시만 한다.
update orders set stripe_livemode = false
 where order_no = 'R261221-6KVG72' and stripe_livemode is null;
