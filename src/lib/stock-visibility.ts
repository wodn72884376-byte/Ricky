/**
 * 공식몰 재고로 스토어 노출을 정한다 (운영자 요청 2026-12-16).
 *
 * "단종·일시 품절은 알아서 빠지고, 재입고되면 알아서 다시 들어가게."
 *
 * 카탈로그 파일은 빌드 때 고정이지만 공식몰 재고는 2시간마다 바뀐다. 그래서 색상·상품을
 * DB 에서 끄지 않고 **화면이 그릴 때 거른다.** 수집이 재입고를 읽으면 다음 렌더에서 그대로 돌아온다.
 *
 * 규칙 (`store_stock_status` 뷰 한 줄 = 상품·색상 하나):
 *   - 상품이 보관·일시중지 상태 → 뺀다. 운영자가 내린 결정이다.
 *   - 상품에 확인된 기록이 하나도 없다 → **그대로 둔다.** 모르는 것이지 품절이 아니다.
 *     상세는 '재고를 확인하고 있습니다' 로 그리고 팔지 않는다 (규칙 6).
 *   - 확인된 기록이 있다 → 지금 살 수 있는 색상만 남긴다. 단종·품절·연결 안 된 색상은 빠진다.
 *     상세의 판정(`product-main.tsx`: 기록이 있으면 없는 칸은 품절)과 같은 기준이다.
 *   - 판매 중(active)인데 살 수 있는 색상이 하나도 없다 → **SOLD OUT 으로 남긴다** (운영자 결정 2026-12-25).
 *     단종돼 재고 연결이 꺼진 상품도 여기 든다 — 상세가 이미 품절로 막는 상품이다. 색상은 전부 보여 준다.
 *   - 게시 전 상품은 남는 색상이 없으면 목록에서 뺀다.
 *
 * 재고 정보를 못 읽으면(`null`) 아무것도 거르지 않는다 — 장애 한 번에 스토어가 비면 안 된다.
 * 거르지 않아도 팔리지는 않는다: 구매 판정은 따로 store_variants 가 한다.
 */

export type StockStatusRow = {
  slug: string;
  product_status: string;
  color: string | null;
  sellable: boolean;
  checked: boolean;
};

export type ProductStock = {
  /** 보관·일시중지 — 화면에서 뺀다 */
  hidden: boolean;
  /** 판매 중으로 게시한 상품 */
  active: boolean;
  /** 한 번이라도 확인한 색상이 있다 */
  checked: boolean;
  /** 지금 살 수 있는 색상 */
  sellable: Set<string>;
};

export type StockIndex = Map<string, ProductStock>;

const HIDDEN_STATUSES = new Set(['archived', 'paused']);

export function buildStockIndex(rows: readonly StockStatusRow[]): StockIndex {
  const index: StockIndex = new Map();
  for (const r of rows) {
    const e = index.get(r.slug) ?? { hidden: HIDDEN_STATUSES.has(r.product_status), active: r.product_status === 'active', checked: false, sellable: new Set<string>() };
    if (r.color !== null) {
      if (r.checked) e.checked = true;
      if (r.sellable) e.sellable.add(r.color);
    }
    index.set(r.slug, e);
  }
  return index;
}

type HasVariants = { slug: string; variants: readonly { color: string }[] };

/** 보여 줄 색상. `null` 이면 상품을 통째로 뺀다. */
export function visibleVariants<V extends { color: string }>(
  slug: string,
  variants: readonly V[],
  index: StockIndex | null,
): V[] | null {
  if (!index) return [...variants];
  const s = index.get(slug);
  if (!s) return [...variants];
  if (s.hidden) return null;
  if (!s.checked) return [...variants];
  const kept = variants.filter((v) => s.sellable.has(v.color));
  return kept.length > 0 ? kept : null;
}

/**
 * 상세용 — 보여 줄 색상의 번호. 번호는 카탈로그 전체 기준이다(`?color=i`·주문서 주소가 그 번호를 쓴다).
 * 상세는 상품을 빼지 않는다: 전 색상 품절·보관·모름이면 전부 보여 준다. 비어 있는 일은 없다.
 */
export function visibleIndexes(slug: string, variants: readonly { color: string }[], index: StockIndex | null): number[] {
  const kept = new Set((visibleVariants(slug, variants, index) ?? variants).map((v) => v.color));
  return variants.flatMap((v, i) => (kept.has(v.color) ? [i] : []));
}

/** 판매 중인데 살 수 있는 옵션이 하나도 없다. 재고를 못 읽었으면 모르는 것이지 품절이 아니다 */
export function isSoldOut(slug: string, index: StockIndex | null): boolean {
  const s = index?.get(slug);
  return s !== undefined && s.active && s.sellable.size === 0;
}

/** 목록 카드가 SOLD OUT 으로 그릴 상품의 표시 */
export type SoldOutMark = { soldOut?: boolean };

/** 목록용 — 빠질 상품을 빼고, 남은 상품은 살 수 있는 색상만 남긴다. 전부 품절이면 표시만 단다. */
export function withStock<P extends HasVariants>(products: readonly P[], index: StockIndex | null): (P & SoldOutMark)[] {
  if (!index) return [...products];
  return products.flatMap((p): (P & SoldOutMark)[] => {
    if (isSoldOut(p.slug, index)) return [{ ...p, soldOut: true }];
    const variants = visibleVariants(p.slug, p.variants, index);
    if (!variants) return [];
    return variants.length === p.variants.length ? [p] : [{ ...p, variants }];
  });
}
