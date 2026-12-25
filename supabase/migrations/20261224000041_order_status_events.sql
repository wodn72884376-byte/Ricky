-- =============================================================================
-- 20261224000041 — 주문이 각 단계에 들어간 시각
-- =============================================================================
--
-- 고객 주문 화면의 진행 상황에 날짜를 적는다 (운영자 결정 2026-12-24).
-- 상태를 바꾸는 곳이 여럿이라(결제 웹훅 · 구매하기 · 주문 상태 · 배송 단계) 코드마다 적지 않고 트리거가 적는다.
--
-- 단계마다 한 줄이고 처음 들어간 시각을 남긴다. 운영자가 앞 단계로 되돌리면 그 뒤 단계의 기록은 지운다 —
-- 잘못 누른 `배송 완료` 날짜가 고객에게 남으면 안 된다. 취소·환불은 진행 단계가 아니라 적지 않는다.
-- =============================================================================

create table if not exists order_status_events (
  order_id   uuid not null references orders(id) on delete cascade,
  status     order_status not null,
  entered_at timestamptz not null default now(),
  primary key (order_id, status)
);

comment on table order_status_events is '주문이 진행 단계에 들어간 시각. 트리거만 쓴다.';

-- security definer: 관리자 화면은 authenticated 롤로 주문을 고친다. 그 롤에 이 표의 쓰기를 열지 않으려고 소유자로 돈다.
create or replace function public.log_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  flow constant order_status[] := array['paid','sourcing','at_forwarder','shipped','in_customs','delivered']::order_status[];
  pos  int := array_position(flow, new.status);
begin
  if pos is null then
    return null;
  end if;
  delete from order_status_events
   where order_id = new.id and array_position(flow, status) > pos;
  insert into order_status_events (order_id, status) values (new.id, new.status)
  on conflict (order_id, status) do nothing;
  return null;
end $$;

revoke all on function public.log_order_status() from public, anon, authenticated;

drop trigger if exists orders_log_status_insert on orders;
create trigger orders_log_status_insert after insert on orders
  for each row execute function public.log_order_status();

drop trigger if exists orders_log_status_update on orders;
create trigger orders_log_status_update after update of status on orders
  for each row when (old.status is distinct from new.status)
  execute function public.log_order_status();

-- 이미 있는 주문은 아는 것만 채운다. 나머지 단계는 날짜 없이 보인다
insert into order_status_events (order_id, status, entered_at)
select id, 'paid', paid_at from orders where paid_at is not null
on conflict do nothing;

alter table order_status_events enable row level security;

drop policy if exists order_status_events_self_read on order_status_events;
create policy order_status_events_self_read on order_status_events
  for select to authenticated
  using (exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid()));

revoke all on public.order_status_events from anon, authenticated;
grant select on public.order_status_events to authenticated;
