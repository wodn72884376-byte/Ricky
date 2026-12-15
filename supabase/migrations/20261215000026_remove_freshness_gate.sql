-- =============================================================================
-- 20261215000026 — 6시간 재고 신선도 게이트 제거 (운영자 결정 2026-12-15)
-- =============================================================================
--
-- 기존 store_variants 뷰는 주문매입(on_demand) 상품에 대해
-- `sl.last_success_at > now() - interval '6 hours'` 조건을 걸어 6시간 안에
-- 재수집되지 않은 상품의 결제를 막았다.
--
-- 봇 방어가 강한 브랜드(룰루레몬 등)는 6시간마다 전 상품 자동 수집을 유지하기
-- 어렵고, 확장의 패시브 수집과 병행할 때 마지막 확인값으로 판매를 유지하는 편이
-- 운영에 맞다.
--
-- 따라서 시간 만료 조건만 제거한다:
--   - 한 번도 확인되지 않은 상품(`last_success_at is null`)은 여전히 판매 불가.
--   - 공식몰 품절/단종(`out_of_stock`, `discontinued`, `unknown`)도 여전히 판매 불가.
--   - 마지막으로 `in_stock` 또는 `low_stock` 으로 확인된 옵션은 시간이 지나도
--     판매 가능 상태를 유지한다.
--
-- `settings.stock_freshness` 키는 삭제하지 않고 관리자 모니터링 화면의 경보
-- 기준 시간으로 계속 쓴다.
-- =============================================================================

drop view if exists store_variants;

create or replace view store_variants
with (security_invoker = off) as
select
  v.id                as variant_id,
  v.product_id,
  v.sku,
  v.size,
  v.color,
  v.price_krw,
  p.kr_retail_krw,
  p.shipping_krw,
  coalesce(v.smartstore_url, p.smartstore_url) as smartstore_url,
  -- 스토어가 "이 색 전용 주소인가"를 알아야 안내 문구를 정할 수 있다
  (v.smartstore_url is not null)               as smartstore_url_is_variant,
  v.stock_type,
  p.gender,
  p.category,
  p.featured_rank,
  case
    when v.stock_type = 'preheld' then coalesce(i.available, 0) > 0
    else exists (
      select 1 from supplier_listings sl
      where sl.variant_id = v.id
        and sl.active
        and sl.availability in ('in_stock', 'low_stock')
        and sl.last_success_at is not null
    )
  end as purchasable,
  case
    when v.stock_type = 'preheld' then null
    else (select max(sl.last_success_at) from supplier_listings sl where sl.variant_id = v.id and sl.active)
  end as supplier_checked_at
from product_variants v
join products p on p.id = v.product_id
left join inventory i on i.variant_id = v.id
where v.active
  and p.status = 'active';   -- 게시 게이트 (20260830000012)

grant select on store_variants to anon, authenticated;

comment on view store_variants is
  '스토어 노출용. 원가·마진·환율 제외, 게시(active)된 상품만. 마지막 확인 재고 기준으로 판매 가능 여부를 판정한다 (2026-12-15 신선도 게이트 제거).';
