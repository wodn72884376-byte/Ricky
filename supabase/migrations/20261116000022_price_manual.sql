-- 판매가를 사람이 정한 상품 (운영자 요청 2026-11-16: 관리자 상품 목록에서 판매가를 바로 고친다)
--
-- 재고 적재(scripts/load-stock.mjs)는 공식몰 가격이 보일 때마다 판매가를 공식(computeStorePrice)으로
-- 다시 계산한다. 사람이 고친 판매가도 3시간 뒤 첫 적재에서 공식 값으로 되돌아간다 — 고친 의미가 없다.
-- 이 표시가 켜진 상품은 판매가를 건드리지 않는다. 원가(공식몰 가격)는 사실이므로 계속 따라간다.
alter table products
  add column price_manual boolean not null default false;

comment on column products.price_manual is
  '판매가를 관리자가 직접 정함. 재고 적재의 판매가 재계산이 이 상품을 건너뛴다. 원가(cost_cad_cents)는 계속 갱신된다.';
