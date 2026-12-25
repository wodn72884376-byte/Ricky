-- =============================================================================
-- 20261224000040 — 배송 시작 · 배송 완료 메일을 주문당 한 통만 보낸다
-- =============================================================================
--
-- 보내기 전에 아래 칸을 먼저 채우고(claim), 채운 쪽만 보낸다. 발송이 실패하면 다시 비워
-- 다음 저장 때 다시 보낸다 (src/lib/email/order-notice.ts). 날짜를 고치거나 다시 저장해도 두 번 가지 않는다.
--
-- 이 파일을 실행하기 전에는 배송 저장은 되고 메일만 나가지 않는다.
-- =============================================================================

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'orders' and column_name = 'shipped_email_sent_at'
  ) then
    alter table public.orders
      add column shipped_email_sent_at   timestamptz,
      add column delivered_email_sent_at timestamptz;

    -- 이미 그 단계를 지난 주문에 뒤늦은 메일이 가지 않게 한다. 처음 한 번만 채운다
    update public.orders set shipped_email_sent_at = now()   where status in ('shipped', 'in_customs', 'delivered');
    update public.orders set delivered_email_sent_at = now() where status = 'delivered';
  end if;
end $$;

comment on column public.orders.shipped_email_sent_at   is '배송 시작 메일을 보낸 시각. 비어 있으면 아직 안 보냈다.';
comment on column public.orders.delivered_email_sent_at is '배송 완료 메일을 보낸 시각. 비어 있으면 아직 안 보냈다.';

-- orders 는 컬럼 단위 grant 다(20260830000011). 원가·환율이 아닌 칸은 모두 읽기를 연다.
-- 쓰기는 관리자 확인 뒤 service_role 로 한다. 고객 롤에는 update 정책이 없다.
grant select (shipped_email_sent_at, delivered_email_sent_at) on public.orders to authenticated;
