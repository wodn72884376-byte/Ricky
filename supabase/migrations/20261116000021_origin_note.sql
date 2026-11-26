-- 제조국 나열 표기 (운영자 결정 2026-11-16)
--
-- 폴로·룰루레몬은 캐나다 공식몰 상품 페이지에 제조국이 없다. 같은 상품도 생산 시기마다 공장이
-- 달라서 나라 하나로 특정할 수 없다. 그래서 브랜드 단위로 "베트남·중국 등 (생산 시기별 상이,
-- 실물 라벨 기준)" 처럼 적는다. 출고 전 검수에서 실물 라벨로 실제 제조국을 확인한다.
--
-- **origin_country 와 섞지 않는다.** origin_country 는 관세 판정(CKFTA)이 읽는 코드다.
-- 나열 문구는 화면 표시용이고, 관세 계산에는 쓰지 않는다 — 코드가 비어 있으면 협정세율 없이 계산한다.
alter table products
  add column origin_note text check (origin_note is null or length(trim(origin_note)) > 0);

comment on column products.origin_note is
  '제조국을 하나로 특정할 수 없을 때의 표시 문구. 고객 고시 표에만 쓴다. 관세 계산은 origin_country 만 본다.';

-- 게시 게이트: 제조국은 코드 또는 나열 문구 중 하나가 있으면 된다.
alter table products drop constraint products_disclosure_complete;
alter table products
  add constraint products_disclosure_complete check (
    status <> 'active'
    or (
      (origin_country is not null or origin_note is not null)
      and material     is not null
      and care         is not null
      and manufacturer is not null
      and as_contact   is not null
    )
  );

comment on constraint products_disclosure_complete on products is
  '게시(active) 상품은 전자상거래 고시 항목을 모두 채워야 한다. 제조국은 origin_country 또는 '
  'origin_note(나열 표기, 20261116000021). 구매 경로(smartstore_url)는 요구하지 않는다(20260831000015).';
