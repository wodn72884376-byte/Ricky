-- =============================================================================
-- 20261222000033 — 판매 유효 기간 48시간 (운영자 결정 2026-12-22)
-- =============================================================================
--
-- 20261215000026 에서 6시간 신선도 게이트를 뺐다 — 마지막 확인이 재고 있음이면 시간이
-- 지나도 팔았다. 그런데 공식몰에서 색상이 빠지거나 상품 데이터가 사라진 페이지는
-- 수집이 그 옵션을 다시는 갱신하지 못해, 며칠 전 "재고 있음" 이 그대로 남아 팔렸다
-- (실측 2026-12-22: 폴로 Relaxed-Fit Cable-Knit Sweater Jacket Dark Granite Heather,
--  Polo Bear Sweater 베이비 Old Royal — 12-18 이후 확인 없음).
--
-- 그래서 판매 유효 기간을 둔다: 마지막 성공 확인이 `settings.stock_sell_window.hours`
-- (기본 48시간)보다 오래되면 구매 불가. 6시간은 그대로 관리자 경보 기준이다.
--   - 룰루레몬은 회차당 16페이지씩 돌아 약 8시간에 한 바퀴 — 48시간이면 여유가 있다.
--   - 기간을 바꾸려면 settings 의 값만 고치면 된다(마이그레이션 불필요).
--
-- 같은 판정을 쓰는 곳: store_stock_status(아래), scripts/smartstore-excel.mjs,
-- src/lib/admin/ops.ts supplierSellability.
-- =============================================================================

insert into settings (key, value)
values ('stock_sell_window', jsonb_build_object('hours', 48))
on conflict (key) do nothing;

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
        and sl.last_success_at > now() - (
          coalesce((select (value->>'hours')::int from settings where key = 'stock_sell_window'), 48) || ' hours'
        )::interval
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
  and p.status = 'active';

grant select on store_variants to anon, authenticated;

comment on view store_variants is
  '스토어 노출용. 원가·마진·환율 제외, 게시(active)된 상품만. 마지막 확인이 재고 있음이고 판매 유효 기간(settings.stock_sell_window, 기본 48h) 안이면 판매 가능 (2026-12-22).';

-- 색상 노출(20261216000029)도 같은 기준. 오래 못 읽은 색상은 목록에서 숨는다.
create or replace view store_stock_status
with (security_invoker = off) as
select
  p.slug,
  p.status::text as product_status,
  v.color,
  coalesce(bool_or(
    case
      when v.stock_type = 'preheld' then coalesce(i.available, 0) > 0
      else sl.active and sl.availability in ('in_stock', 'low_stock')
        and sl.last_success_at > now() - (
          coalesce((select (value->>'hours')::int from settings where key = 'stock_sell_window'), 48) || ' hours'
        )::interval
    end
  ), false) as sellable,
  coalesce(bool_or(
    case
      when v.stock_type = 'preheld' then true
      else sl.active and sl.last_success_at is not null
    end
  ), false) as checked
from products p
left join product_variants v on v.product_id = p.id and v.active
left join supplier_listings sl on sl.variant_id = v.id
left join inventory i on i.variant_id = v.id
group by p.slug, p.status, v.color;

grant select on store_stock_status to anon, authenticated;
