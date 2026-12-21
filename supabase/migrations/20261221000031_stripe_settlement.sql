-- =============================================================================
-- Stripe 정산 기록 · 환불 · 분쟁 (2026-12-21, 회계 재무 요청)
--
-- 1) 정산: Stripe 계정 통화가 CAD 라 KRW 결제는 CAD 로 환전돼 들어온다. 결제의 balance transaction 에서
--    총액·수수료·순액(CAD 센트)과 Stripe 가 쓴 환율을 그대로 옮겨 둔다 — GST 신고(CAD 매출)와 마진 실측용.
--    주문 시점 시장환율 스냅샷(fx_cad_krw)과는 별개다. 그건 주문 때 우리가 본 값, 이건 Stripe 가 실제로 쓴 값.
-- 2) 환불: 대시보드에서 환불하면 지금까지는 DB 가 paid 로 남았다. 환불 누적액(KRW)을 적고,
--    전액 환불이면 status 를 refunded 로 옮긴다(웹훅).
-- 3) 분쟁(차지백): 주문 진행 상태와 축이 달라 status 를 덮지 않고 따로 적는다.
--    분쟁 중에도 상품은 이미 배송 중일 수 있다.
--
-- 금액은 정수(CLAUDE.md 규칙 2). 환율만 numeric.
-- =============================================================================
alter table orders
  add column if not exists stripe_balance_txn_id    text,
  add column if not exists settled_gross_cad_cents  integer,
  add column if not exists stripe_fee_cad_cents     integer check (stripe_fee_cad_cents is null or stripe_fee_cad_cents >= 0),
  add column if not exists settled_net_cad_cents    integer,
  add column if not exists stripe_fx_rate           numeric(18,10),
  add column if not exists refunded_krw             integer not null default 0 check (refunded_krw >= 0),
  add column if not exists refunded_at              timestamptz,
  add column if not exists refunded_cad_cents       integer not null default 0 check (refunded_cad_cents >= 0),
  add column if not exists dispute_status           text,
  add column if not exists dispute_opened_at        timestamptz;

create index if not exists orders_payment_intent_idx on orders(stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

comment on column orders.stripe_balance_txn_id   is 'Stripe 결제의 balance transaction id (txn_…). 정산 기록의 출처.';
comment on column orders.settled_gross_cad_cents is 'KRW 결제가 CAD 로 환전된 총액(센트). 수수료 차감 전.';
comment on column orders.stripe_fee_cad_cents    is 'Stripe 수수료 합계(센트, CAD). 국제카드·환전 수수료 포함.';
comment on column orders.settled_net_cad_cents   is '수수료를 뺀 입금 순액(센트, CAD).';
comment on column orders.stripe_fx_rate          is 'Stripe 가 적용한 환율 — KRW 1원당 CAD (balance_transaction.exchange_rate).';
comment on column orders.refunded_krw            is 'Stripe 환불 누적액(원). charge.refunded 웹훅이 갱신한다.';
comment on column orders.refunded_cad_cents      is '환불로 CAD 잔액에서 빠져나간 누적액(센트). 환불마다 자기 balance transaction·환율이 있어 결제 환율로 역산하지 않는다. 관리자 전용.';
comment on column orders.dispute_status          is 'Stripe 분쟁 상태(warning_needs_response, needs_response, under_review, won, lost 등). null 이면 분쟁 없음.';

-- ── 고객 롤 권한 ──────────────────────────────────────────────────────────────
-- orders 는 컬럼 단위 grant 다(20260830000011). 새 칸은 grant 하지 않으면 고객이 못 읽는다.
-- 환불액·환불 시각만 고객에게 연다(본인 주문 화면에 쓸 수 있다).
-- 정산(수수료·순액·Stripe 환율)·환불 CAD 액·분쟁은 관리자 전용 — CLAUDE.md 규칙 1(환율·마진은 고객 응답에 싣지 않는다).
grant select (refunded_krw, refunded_at) on public.orders to authenticated;
