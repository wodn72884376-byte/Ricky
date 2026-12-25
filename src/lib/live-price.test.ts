import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from './catalog.generated';
import { buildLivePriceIndex, dropStalePrices, isPurchasable, priceRange, sizePriceOf, withLivePrice, type LivePriceRow } from './live-price';

const product = {
  slug: 'atom', priceKrw: 435_600, krRetailKrw: 500_000, shippingKrw: 30_000, sizes: ['S', 'M'],
  variants: [{ color: 'Black', priceKrw: 435_600 }, { color: 'Cloud', priceKrw: 435_600 }],
} as unknown as CatalogProduct;

const row = (color: string, size: string | null, price: number | null, purchasable = true): LivePriceRow => ({
  slug: 'atom', color, size, price_krw: price, shipping_krw: 25_000, kr_retail_krw: 480_000, purchasable,
});

describe('withLivePrice', () => {
  it('색상·상품·배송비·정발가를 결제가 쓰는 값으로 바꾼다', () => {
    const p = withLivePrice(product, buildLivePriceIndex([row('Black', 'S', 419_500), row('Black', 'M', 419_500), row('Cloud', 'S', 354_600)]));
    expect(p.variants.map((v) => v.priceKrw)).toEqual([419_500, 354_600]);
    expect([p.priceKrw, p.shippingKrw, p.krRetailKrw]).toEqual([419_500, 25_000, 480_000]);
    expect(p.variants[0]).not.toHaveProperty('sizePricesKrw');
    expect(product.priceKrw).toBe(435_600);
  });

  it('사이즈마다 다르면 살 수 있는 칸의 최저가를 앞세우고 사이즈별 값을 남긴다', () => {
    const p = withLivePrice(product, buildLivePriceIndex([row('Black', 'S', 100_000, false), row('Black', 'M', 120_000)]));
    expect(p.variants[0]!.priceKrw).toBe(120_000);
    expect(sizePriceOf(p, p.variants[0], 'S')).toBe(100_000);
    expect(sizePriceOf(p, p.variants[0], null)).toBe(120_000);
    expect(priceRange(p)).toEqual({ min: 100_000, max: 435_600 });
  });

  it('DB 에 없는 상품·못 읽은 경우는 그대로 둔다', () => {
    expect(withLivePrice(product, null)).toBe(product);
    expect(withLivePrice(product, new Map())).toBe(product);
    expect(withLivePrice(product, buildLivePriceIndex([row('Black', 'S', 0), row('Black', 'M', null)]))).toBe(product);
  });
});

describe('isPurchasable', () => {
  const index = buildLivePriceIndex([row('Black', 'S', 1000), row('Black', 'M', 1000, false), row('Cloud', null, 1000)]);
  it('칸의 판정을 따른다. 기록이 없는 칸은 살 수 없고, 못 읽었으면 모른다', () => {
    expect(isPurchasable(index, 'atom', 'Black', 'S')).toBe(true);
    expect(isPurchasable(index, 'atom', 'Black', 'M')).toBe(false);
    expect(isPurchasable(index, 'atom', 'Cloud', null)).toBe(true);
    expect(isPurchasable(index, 'draft', 'Black', 'S')).toBe(false);
    expect(isPurchasable(null, 'atom', 'Black', 'S')).toBeNull();
  });
});

describe('dropStalePrices — 상담 봇은 살 수 있는 색상의 금액만 말한다', () => {
  const live = withLivePrice(product, buildLivePriceIndex([row('Black', 'S', 354_600, false), row('Black', 'M', 300_000, false), row('Cloud', 'S', 393_600)]));

  it('단종된 첫 색의 옛 값이 대표가와 범위에서 빠지고 색상 이름은 남는다', () => {
    const p = dropStalePrices(live, [1]);
    expect(p.priceKrw).toBe(393_600);
    expect(priceRange(p)).toEqual({ min: 393_600, max: 393_600 });
    expect(p.variants.map((v) => v.color)).toEqual(['Black', 'Cloud']);
  });

  it('전부 보이는 상품(전 색상 품절·모름)은 그대로다', () => {
    expect(priceRange(dropStalePrices(live, [0, 1]))).toEqual({ min: 300_000, max: 393_600 });
  });
});
