import type { CatalogProduct, CatalogVariant } from './catalog.generated';

/**
 * 화면 금액을 결제 금액에 맞춘다 (2026-12-23).
 *
 * 카탈로그 파일의 가격은 빌드 때 값이고, 결제(`checkout/buy/load.ts`)는 `store_variants` 의 값을 청구한다.
 * DB 가격은 수집 때마다 공식몰가를 따라 바뀌므로 둘이 벌어졌다 — 판매 중인 9개 상품에서 색상 39칸이 달랐다.
 * 그래서 화면이 그릴 때 DB 값을 덮어쓴다. 파일을 다시 만들어도 다음 수집에서 또 어긋난다.
 *
 * `store_variants` 에는 게시된 상품만 있다. 게시 전 상품은 팔 수 없으므로 파일 값을 그대로 쓴다.
 */
export type LivePriceRow = {
  slug: string;
  color: string | null;
  size: string | null;
  price_krw: number | null;
  shipping_krw: number | null;
  kr_retail_krw: number | null;
  purchasable: boolean | null;
};

type Cell = { priceKrw: number; purchasable: boolean };

export type LiveProduct = {
  shippingKrw: number | null;
  krRetailKrw: number | null;
  /** 색상 → 사이즈(없으면 빈 문자열) → 칸 */
  colors: Map<string, Map<string, Cell>>;
};

export type LivePriceIndex = Map<string, LiveProduct>;

/** `sizePricesKrw` 는 같은 색상 안에서 사이즈마다 값이 다를 때만 있다 */
export type PricedVariant = CatalogVariant & { sizePricesKrw?: Record<string, number> };

export function buildLivePriceIndex(rows: readonly LivePriceRow[]): LivePriceIndex {
  const index: LivePriceIndex = new Map();
  for (const r of rows) {
    // 0원은 결제가 거절하는 값이다 — 화면에도 쓰지 않는다
    if (r.color === null || r.price_krw === null || r.price_krw <= 0) continue;
    const p = index.get(r.slug) ?? { shippingKrw: r.shipping_krw, krRetailKrw: r.kr_retail_krw, colors: new Map() };
    const sizes = p.colors.get(r.color) ?? new Map<string, Cell>();
    sizes.set(r.size ?? '', { priceKrw: r.price_krw, purchasable: r.purchasable === true });
    p.colors.set(r.color, sizes);
    index.set(r.slug, p);
  }
  return index;
}

/**
 * 색상의 대표가는 살 수 있는 사이즈 중 가장 낮은 값이다. 살 수 있는 칸이 없으면 전체에서 고른다 —
 * 품절 사이즈의 낮은 값을 앞세우면 그 값으로 살 수 없다.
 */
function pricedVariant(v: CatalogVariant, cells: Map<string, Cell> | undefined): PricedVariant {
  if (!cells) return v;
  const all = [...cells.values()];
  const open = all.filter((c) => c.purchasable);
  const priceKrw = Math.min(...(open.length > 0 ? open : all).map((c) => c.priceKrw));
  const varies = new Set(all.map((c) => c.priceKrw)).size > 1;
  return {
    ...v,
    priceKrw,
    ...(varies ? { sizePricesKrw: Object.fromEntries([...cells].map(([s, c]) => [s, c.priceKrw])) } : {}),
  };
}

export function withLivePrice<P extends CatalogProduct>(product: P, index: LivePriceIndex | null): P {
  const live = index?.get(product.slug);
  if (!live) return product;
  const variants = product.variants.map((v) => pricedVariant(v, live.colors.get(v.color)));
  return {
    ...product,
    variants,
    // 카드는 첫 색상의 사진을 쓴다 — 금액도 그 색상의 것이어야 한다
    priceKrw: variants[0]?.priceKrw ?? product.priceKrw,
    shippingKrw: live.shippingKrw ?? product.shippingKrw,
    krRetailKrw: live.krRetailKrw,
  };
}

/** 사이즈까지 고른 값. 사이즈마다 같으면 색상 값이다 */
export function sizePriceOf(p: CatalogProduct, variant: PricedVariant | undefined, size: string | null): number {
  return variant?.sizePricesKrw?.[size ?? ''] ?? variant?.priceKrw ?? p.priceKrw;
}

/** 지금 살 수 있는 칸인가. 못 읽었으면 `null` — 모르는 것이지 품절이 아니다 */
export function isPurchasable(index: LivePriceIndex | null, slug: string, color: string, size: string | null): boolean | null {
  if (!index) return null;
  return index.get(slug)?.colors.get(color)?.get(size ?? '')?.purchasable ?? false;
}

/** 상품 안의 최저·최고가 — 색상·사이즈 전부 */
export function priceRange(p: CatalogProduct): { min: number; max: number } {
  const all = (p.variants as PricedVariant[]).flatMap((v) =>
    v.sizePricesKrw ? Object.values(v.sizePricesKrw) : [v.priceKrw ?? p.priceKrw],
  );
  return all.length > 0 ? { min: Math.min(...all), max: Math.max(...all) } : { min: p.priceKrw, max: p.priceKrw };
}

/**
 * 살 수 없는 색상의 값을 지운다 — 색상 이름은 남는다. 상담 봇용이다.
 * 단종 색상은 옛 판매가가 남아 있어, 화면은 393,600원인데 봇이 "354,600원부터" 라고 답했다 (2026-12-24).
 * 지운 색상은 대표가(살 수 있는 첫 색)로 읽힌다. `visible` 은 `visibleIndexes` 의 번호다.
 */
export function dropStalePrices<P extends CatalogProduct>(product: P, visible: readonly number[]): P {
  const first = product.variants[visible[0] ?? 0];
  return {
    ...product,
    priceKrw: first?.priceKrw ?? product.priceKrw,
    variants: product.variants.map((v, i) =>
      visible.includes(i) ? v : { ...v, priceKrw: undefined, sizePricesKrw: undefined },
    ),
  };
}
