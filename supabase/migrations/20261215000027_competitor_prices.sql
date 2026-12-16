-- =============================================================================
-- 경쟁사 가격 · 배대지 비용 0 (2026-12-15 운영자 결정)
--
-- 1) competitor_prices — 같은 상품을 파는 다른 판매처의 가격.
--    아크테릭스 판매가는 시세 기준이다(src/lib/pricing computeStorePrice 3):
--    합계(판매가 + 배송비)를 정발가보다 3%, 경쟁사 최저 합계보다 1% 싸게, 순마진 5% 가 바닥.
--    이 표는 그 "경쟁사 최저 합계"의 원본이다. 원가와 같이 관리자 전용이다 (CLAUDE.md 규칙 1).
--
--    - 이름으로 찾아 붙인 값이라 틀릴 수 있다. **사람이 같은 상품이라고 확인한 것(confirmed)만**
--      판매가 계산에 쓴다.
--    - 오래된 값은 쓰지 않는다(재고 적재가 checked_at 30일 이내만 읽는다). 한 달 전 세일가에 맞춰
--      내리면 되돌릴 근거가 없다.
--    - tax_included: 판매처가 관부가세 포함가로 파는지. 스마트스토어가 해외 출고 상품에 표시를
--      의무화했다(2026-03). 포함가면 우리(관부가세 별도)와 그대로 비교할 수 없다 — 모르면 null.
--
-- 2) settings.pricing.handling_fee_cad_cents → 0.
--    공식몰 주문을 직접 받아 검수하고 받은 박스 그대로 특송에 넘긴다 — 배대지 비용이 없다.
--    판매가 공식(STORE_PRICING.handlingCad)도 0 이다. 이 값은 매입 입력칸의 기본값이다.
-- =============================================================================

create table competitor_prices (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references products(id) on delete cascade,
  mall          text not null,                                 -- 판매처 (찰스월드 · 세레나마켓 …)
  title         text not null,                                 -- 판매처의 상품명
  url           text not null default '',
  price_krw     integer not null check (price_krw > 0),
  shipping_krw  integer not null default 0 check (shipping_krw >= 0),
  tax_included  boolean,                                       -- 관부가세 포함가인가. 모르면 null
  confirmed     boolean not null default false,                -- 같은 상품이라고 사람이 확인했나
  source        text not null default 'manual',                -- manual · naver_api · csv
  checked_at    timestamptz not null default now(),
  unique (product_id, mall, url)
);

create index competitor_prices_product_idx on competitor_prices (product_id, checked_at desc);

comment on table competitor_prices is
  '경쟁 판매처 가격. confirmed 이고 30일 이내인 것의 최저 합계가 아크테릭스 판매가 상한이 된다. 관리자 전용.';

alter table competitor_prices enable row level security;

create policy competitor_prices_admin_all on competitor_prices
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

update settings
   set value = jsonb_set(value, '{handling_fee_cad_cents}', '0'::jsonb)
 where key = 'pricing';
