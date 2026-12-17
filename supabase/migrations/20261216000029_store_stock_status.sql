-- =============================================================================
-- 20261216000029 — 색상별 공식몰 재고 상태 뷰 (운영자 요청 2026-12-16)
-- =============================================================================
--
-- "단종·일시 품절은 알아서 빠지고, 재입고되면 알아서 다시 들어가게."
--
-- 스토어의 상품·색상 목록은 빌드 때 카탈로그 파일에서 그린다. 그래서 공식몰에서 빠진 색상도
-- 목록 카드의 컬러칩과 상세의 색상 선택에 계속 남았고, 운영자가 옵션을 하나씩 꺼야 했다.
-- 이 뷰는 **상품·색상 하나에 한 줄**로 "지금 팔 수 있는가 / 한 번이라도 확인했는가" 만 준다.
-- 화면이 이 값을 보고 색상과 상품을 뺀다 — DB 를 고치지 않으므로 재입고가 수집되면
-- 그대로 다시 나타난다.
--
-- store_variants 와 다른 점:
--   - **게시(active) 상품만이 아니다.** 스토어는 카탈로그 파일에 있는 상품을 게시 여부와
--     상관없이 보여 주므로(구매는 스마트스토어), 그 상품들도 판정할 수 있어야 한다.
--     대신 상품 상태를 함께 준다 — 보관(archived)·일시중지(paused) 상품은 화면이 뺀다.
--   - 가격·원가·마진·환율이 **아예 없다** (CLAUDE.md 규칙 1). 불리언 두 개와 이름뿐이다.
--
-- 판매 가능 판정은 store_variants.purchasable 과 같다 (규칙 6):
--   활성 공식몰 연결이 in_stock/low_stock 이고 한 번이라도 확인됨(last_success_at not null).
-- =============================================================================

create or replace view store_stock_status
with (security_invoker = off) as
select
  p.slug,
  p.status::text as product_status,
  v.color,
  coalesce(bool_or(
    case
      when v.stock_type = 'preheld' then coalesce(i.available, 0) > 0
      else sl.active and sl.availability in ('in_stock', 'low_stock') and sl.last_success_at is not null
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

comment on view store_stock_status is
  '스토어 노출 판정용. 상품·색상별 판매 가능(sellable)·확인 여부(checked)와 상품 상태만. 가격·원가 없음 (2026-12-16).';
