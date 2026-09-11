import { describe, expect, it } from 'vitest';

import {
  availabilityOf,
  axisIndexes,
  imageStem,
  imagesByColour,
  optionNames,
  productJsonUrl,
  toListing,
  type ShopifyProduct,
} from '../adapters/shopify.ts';

const CDN = 'https://cdn.shopify.com/s/files/1/1037/5246/files';

describe('productJsonUrl', () => {
  it('쿼리·해시를 떼고 .js 를 붙인다', () => {
    expect(productJsonUrl('https://nobis.com/products/alta-mens?variant=1#x')).toBe(
      'https://nobis.com/products/alta-mens.js',
    );
  });

  it('이미 .js 나 .json 이면 두 번 붙이지 않는다', () => {
    expect(productJsonUrl('https://nobis.com/products/alta.json')).toBe(
      'https://nobis.com/products/alta.js',
    );
  });

  it('주소가 아니면 null 이다 — 잘못된 값으로 남의 서버를 두드리지 않는다', () => {
    expect(productJsonUrl('그냥 글자')).toBeNull();
  });
});

describe('axisIndexes', () => {
  it('축을 자리가 아니라 이름으로 찾는다', () => {
    expect(axisIndexes(['Size', 'Color'])).toEqual({ colour: 1, size: 0 });
    expect(axisIndexes(['Colour', 'Size'])).toEqual({ colour: 0, size: 1 });
  });

  it('없는 축은 null 이다 — 자리로 넘겨짚지 않는다', () => {
    expect(axisIndexes(['Color'])).toEqual({ colour: 0, size: null });
    expect(axisIndexes(['Title'])).toEqual({ colour: null, size: null });
  });
});

describe('availabilityOf', () => {
  it('값이 없으면 모르는 것이지 품절이 아니다', () => {
    expect(availabilityOf(true)).toBe('in_stock');
    expect(availabilityOf(false)).toBe('out_of_stock');
    expect(availabilityOf(undefined)).toBe('unknown');
  });
});

describe('imageStem', () => {
  it('uuid 와 컷 번호를 떼어 낸다', () => {
    expect(imageStem(`${CDN}/Alta-clover-11_3ceba238-c5c7-456f-afa2-31ee8c9263df.jpg`)).toBe('alta-clover');
  });

  /*
   * 실측: `ALTAINCONCRETE_Fullbody_tiff_1_Custom` 은 번호 뒤에 가공 표시가 또 붙는다.
   * 한 번만 떼면 그 색상이 대표 이미지 한 장만 건진다 (4장 → 1장).
   */
  it('꼬리가 여러 겹이면 다 떼어 낸다', () => {
    expect(imageStem(`${CDN}/ALTAINCONCRETE_Fullbody_tiff_1_Custom.jpg`)).toBe('altainconcrete_fullbody');
    expect(imageStem(`${CDN}/Alta-clover-7_Large_1287f56b-4560-4d90-bef7-c43289fb774c.png`)).toBe('alta-clover');
  });

  it('쿼리를 무시한다', () => {
    expect(imageStem(`${CDN}/Heritage-navy-1.jpg?v=1759539553`)).toBe('heritage-navy');
  });
});

const product = (over: Partial<ShopifyProduct> = {}): ShopifyProduct => ({
  id: 7127430627503,
  title: "Alta Men's Performance Shell Jacket",
  handle: 'alta-mens-performance-shell-jacket',
  options: ['Color', 'Size'],
  images: [],
  variants: [],
  ...over,
});

describe('imagesByColour', () => {
  const p = product({
    images: [
      `${CDN}/Alta-clover-11_aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`,
      `${CDN}/Alta-clover-25_aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`,
      `${CDN}/Nobis-Ronin-Black-OM-Front.jpg`,
      `${CDN}/Nobis-Ronin-Black-OM-Side.jpg`,
      `${CDN}/Nobis-Ronin-Black-OM-Back.jpg`,
      `${CDN}/누구-것도-아닌-컷.jpg`,
    ],
    variants: [
      { id: 1, options: ['Clover', 'S'], featured_image: { src: `${CDN}/Alta-clover-11_aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg` } },
      { id: 2, options: ['Clover', 'M'], featured_image: { src: `${CDN}/Alta-clover-11_aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg` } },
      { id: 3, options: ['Black', 'S'], featured_image: { src: `${CDN}/Nobis-Ronin-Black-OM-Front.jpg` } },
    ],
  });

  it('대표 이미지가 맨 앞이고, 같은 줄기를 그 색으로 본다', () => {
    const out = imagesByColour(p);
    expect(out.get('Clover')?.[0]).toContain('Alta-clover-11');
    expect(out.get('Clover')).toHaveLength(2);
  });

  /* 대표 이미지 줄기가 컷 이름까지 품고 있으면 형제 컷이 하나도 안 붙는다. */
  it('줄기의 접두어가 이어지는 컷도 줍는다', () => {
    expect(imagesByColour(p).get('Black')).toHaveLength(3);
  });

  it('근거 없는 컷은 어느 색에도 넣지 않는다', () => {
    const all = [...imagesByColour(p).values()].flat();
    expect(all.some((i) => i.includes('누구-것도-아닌-컷'))).toBe(false);
  });
});

describe('toListing', () => {
  const p = product({
    variants: [
      { id: 1, sku: 'A1', options: ['Black', 'S'], available: true, price: 69700, compare_at_price: null },
      { id: 2, sku: 'A2', options: ['Black', 'M'], available: false, price: 69700, compare_at_price: null },
      { id: 3, sku: 'A3', options: ['Clover', 'S'], available: true, price: 59700, compare_at_price: 69700 },
    ],
  });

  it('색상·사이즈 축을 옵션에서 그대로 읽는다', () => {
    const l = toListing(p, { brand: 'nobis', region: 'CA', url: 'https://nobis.com/products/alta', lastModified: null });
    expect(l.variants.map((v) => [v.color, v.size, v.availability])).toEqual([
      ['Black', 'S', 'in_stock'],
      ['Black', 'M', 'out_of_stock'],
      ['Clover', 'S', 'in_stock'],
    ]);
  });

  it('금액은 cent 정수 그대로 둔다 (CLAUDE.md 규칙 2)', () => {
    const l = toListing(p, { brand: 'nobis', region: 'CA', url: 'https://nobis.com/products/alta', lastModified: null });
    expect(l.priceMinor).toBe(59700);
    expect(l.currency).toBe('CAD');
    expect(l.variants[0]?.priceMinor).toBe(69700);
  });

  it('사이트가 세일이라고 말할 때만 세일이다', () => {
    const l = toListing(p, { brand: 'nobis', region: 'CA', url: 'https://nobis.com/products/alta', lastModified: null });
    expect(l.onSale).toBe(true);
    const noSale = toListing(product({ variants: [{ id: 1, options: ['Black', 'S'], available: true, price: 69700 }] }), {
      brand: 'nobis', region: 'CA', url: 'https://nobis.com/products/alta', lastModified: null,
    });
    expect(noSale.onSale).toBe(false);
    expect(noSale.listPriceMinor).toBeNull();
  });

  it('원산지를 지어내지 않는다 (CLAUDE.md 규칙 5)', () => {
    const l = toListing(p, { brand: 'nobis', region: 'CA', url: 'https://nobis.com/products/alta', lastModified: null });
    expect(l.originCountryHint).toBeNull();
  });
});

describe('optionNames', () => {
  it('문자열로 오든 객체로 오든 이름을 꺼낸다', () => {
    expect(optionNames(product({ options: ['Color', { name: 'Size' }] }))).toEqual(['Color', 'Size']);
  });
});
