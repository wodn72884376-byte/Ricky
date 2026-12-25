-- =============================================================================
-- 20261224000038 — 고객이 주문 화면에서 누르는 취소
-- =============================================================================
--
-- 매입 전(paid)은 바로 전액 환불하고, 매입 뒤 특송사 인계 전(sourcing · at_forwarder)은 요청만 남겨
-- 운영자가 확인한다 (운영자 결정 2026-12-24). 규칙은 src/lib/order-cancel.ts 한 곳에 있다.
--
-- 환불 완료(refunded)는 지금처럼 Stripe 웹훅만 적는다. 여기 세 칸은 "고객이 눌렀는가"의 기록이다.
-- =============================================================================

alter table orders
  add column if not exists cancel_requested_at timestamptz,
  add column if not exists cancel_reason       text
    check (cancel_reason in ('changed_mind', 'wrong_option', 'wrong_info', 'other')),
  add column if not exists cancel_declined_at  timestamptz;

alter table orders drop constraint if exists orders_cancel_declined_needs_request;
alter table orders add constraint orders_cancel_declined_needs_request
  check (cancel_declined_at is null or cancel_requested_at is not null);

comment on column orders.cancel_requested_at is '고객이 취소를 누른 시각. 한 번 적히면 지우지 않는다.';
comment on column orders.cancel_reason       is '고객이 고른 취소 사유. 자유 입력을 받지 않는다 — 개인정보가 섞인다.';
comment on column orders.cancel_declined_at  is '운영자가 취소하지 않고 배송을 계속하기로 한 시각.';

-- 처리할 요청은 몇 건뿐이다
create index if not exists orders_cancel_open_idx on orders (cancel_requested_at)
  where cancel_requested_at is not null and cancel_declined_at is null;

-- orders 는 컬럼 단위 grant 다(20260830000011). 본인 주문 화면에 쓰므로 읽기만 연다.
-- 쓰기는 서버 액션이 소유자를 확인한 뒤 service_role 로 한다. 고객 롤에는 update 정책이 없다.
grant select (cancel_requested_at, cancel_reason, cancel_declined_at) on public.orders to authenticated;
