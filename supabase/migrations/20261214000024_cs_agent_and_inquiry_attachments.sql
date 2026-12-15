-- =============================================================================
-- 20261214000024 — 1:1 문의 사진 첨부·외부 주문번호 + CS 에이전트 테이블
-- =============================================================================
--
-- 1. inquiries.external_order_no
--    스마트스토어 결제 고객이 1:1 문의의 주문번호 칸에 네이버 주문번호를 입력하면
--    orders 테이블에 매칭되지 않아 값이 유실되던 문제를 해소한다.
--
-- 2. inquiry_attachments (+ 비공개 Storage 버킷 inquiry-attachments)
--    하자·파손·오배송 클레임 증빙 사진(최대 5장, 장당 5MB, JPG/PNG/WebP) 저장.
--    본인 문의와 관리자만 조회 가능하며, 실제 서명 URL로만 이미지를 노출한다.
--
-- 3. cs_* 테이블 5종 (스마트스토어 Q&A · 네이버 톡톡 · 카카오톡 채널 통합 CS 에이전트)
--    - cs_naver_product_map    : 스마트스토어 채널/원상품번호 ↔ 내부 상품·옵션 매핑
--    - cs_product_fit_profiles : 운영자 검증 핏 프로필 (키/몸무게 밴드, 레이어링 메모)
--    - cs_naver_orders_cache   : 네이버 커머스 API 주문 증분 캐시 (24h/2 RPS 제약 회피)
--    - cs_sessions             : 채널 통합 세션 메모리 및 Human Takeover 잠금
--    - cs_messages             : Q&A 중복 답변 방지(Idempotency) 및 초안 승인 큐
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. inquiries.external_order_no
-- ---------------------------------------------------------------------------
alter table inquiries
  add column if not exists external_order_no text
    check (external_order_no is null or length(external_order_no) <= 40);

comment on column inquiries.external_order_no is
  '자사 orders 테이블에 없는 외부 주문번호(예: 네이버 스마트스토어 주문번호).';

-- ---------------------------------------------------------------------------
-- 2. inquiry_attachments
-- ---------------------------------------------------------------------------
create table inquiry_attachments (
  id           uuid primary key default gen_random_uuid(),
  inquiry_id   uuid not null references inquiries(id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (length(file_name) between 1 and 200),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes   int not null check (size_bytes > 0 and size_bytes <= 5242880),
  created_at   timestamptz not null default now()
);

create index inquiry_attachments_inquiry_idx on inquiry_attachments (inquiry_id, created_at);

alter table inquiry_attachments enable row level security;

create policy inquiry_attachments_self_read on inquiry_attachments
  for select to authenticated
  using (
    exists (
      select 1 from inquiries i
      where i.id = inquiry_attachments.inquiry_id
        and i.customer_id = auth.uid()
    )
  );

create policy inquiry_attachments_self_insert on inquiry_attachments
  for insert to authenticated
  with check (
    exists (
      select 1 from inquiries i
      where i.id = inquiry_attachments.inquiry_id
        and i.customer_id = auth.uid()
    )
  );

create policy inquiry_attachments_admin_all on inquiry_attachments
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on inquiry_attachments from anon;

-- Supabase Storage 버킷(비공개) 및 RLS 정책.
-- PGlite(npm run db:check)에는 storage 스키마가 없으므로 존재할 때만 실행한다.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'inquiry-attachments',
      'inquiry-attachments',
      false,
      5242880,
      array['image/jpeg', 'image/png', 'image/webp']
    )
    on conflict (id) do nothing;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'inquiry_attachments_upload_own'
    ) then
      create policy inquiry_attachments_upload_own on storage.objects
        for insert to authenticated
        with check (
          bucket_id = 'inquiry-attachments'
          and (storage.foldername(name))[1] = auth.uid()::text
        );
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'inquiry_attachments_read_own_or_admin'
    ) then
      create policy inquiry_attachments_read_own_or_admin on storage.objects
        for select to authenticated
        using (
          bucket_id = 'inquiry-attachments'
          and (
            (storage.foldername(name))[1] = auth.uid()::text
            or public.is_admin()
          )
        );
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. CS Agent 전용 테이블 5종 (관리자·워커 전용, anon 완전 차단)
-- ---------------------------------------------------------------------------
create table cs_naver_product_map (
  id                 uuid primary key default gen_random_uuid(),
  channel_product_no text not null unique,
  origin_product_no  text not null,
  product_id         uuid references products(id) on delete set null,
  variant_id         uuid references product_variants(id) on delete set null,
  color_ko           text,
  product_name_naver text,
  synced_at          timestamptz not null default now()
);

create index cs_naver_product_map_origin_idx on cs_naver_product_map (origin_product_no);

create table cs_product_fit_profiles (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null unique references products(id) on delete cascade,
  brand_slug      text not null,
  fit_type        text not null check (fit_type in ('slim', 'regular', 'relaxed', 'oversized')),
  chest_offset_cm numeric(4,1) not null default 0,
  size_bands      jsonb not null default '[]'::jsonb,
  layering_note   text,
  verified_by     text,
  updated_at      timestamptz not null default now()
);

create table cs_naver_orders_cache (
  product_order_id  text primary key,
  order_id          text not null,
  orderer_name_hash text not null,
  phone_last4       text not null check (phone_last4 ~ '^[0-9]{4}$'),
  product_name      text not null,
  option_text       text,
  order_status      text not null,
  delivery_company  text,
  tracking_number   text,
  ordered_at        timestamptz not null,
  updated_at        timestamptz not null default now()
);

create index cs_naver_orders_cache_lookup_idx on cs_naver_orders_cache (phone_last4, ordered_at desc);

create table cs_sessions (
  id                 uuid primary key default gen_random_uuid(),
  channel            text not null check (channel in ('naver_qna', 'naver_inquiry', 'naver_talktalk', 'kakao_channel')),
  external_user_id   text not null,
  current_product_id uuid references products(id) on delete set null,
  current_color_ko   text,
  pending_follow_up  text check (pending_follow_up is null or pending_follow_up in ('sizing_preference', 'order_verification', 'product_identification')),
  customer_profile   jsonb not null default '{}'::jsonb,
  bot_paused_until   timestamptz,
  pause_reason       text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (channel, external_user_id)
);

create table cs_messages (
  id                uuid primary key default gen_random_uuid(),
  session_id        uuid not null references cs_sessions(id) on delete cascade,
  external_msg_id   text unique,
  role              text not null check (role in ('customer', 'agent_draft', 'agent_sent', 'human_operator')),
  content           text not null,
  sizing_result     jsonb,
  status            text not null check (status in ('received', 'pending_approval', 'scheduled', 'sent', 'escalated', 'rejected')),
  scheduled_send_at timestamptz,
  sent_at           timestamptz,
  created_at        timestamptz not null default now()
);

create index cs_messages_session_idx on cs_messages (session_id, created_at desc);
create index cs_messages_approval_idx on cs_messages (status, created_at asc) where status = 'pending_approval';

alter table cs_naver_product_map enable row level security;
alter table cs_product_fit_profiles enable row level security;
alter table cs_naver_orders_cache enable row level security;
alter table cs_sessions enable row level security;
alter table cs_messages enable row level security;

create policy cs_naver_product_map_admin_all on cs_naver_product_map
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cs_product_fit_profiles_admin_all on cs_product_fit_profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cs_naver_orders_cache_admin_all on cs_naver_orders_cache
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cs_sessions_admin_all on cs_sessions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cs_messages_admin_all on cs_messages
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on cs_naver_product_map from anon;
revoke all on cs_product_fit_profiles from anon;
revoke all on cs_naver_orders_cache from anon;
revoke all on cs_sessions from anon;
revoke all on cs_messages from anon;
