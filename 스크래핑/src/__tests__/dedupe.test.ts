import { describe, expect, it } from 'vitest';

import { codeKey, judgeNewProduct, urlSelectsColour, type KnownProduct } from '../details/dedupe.ts';
import { pendingIntakeUrls } from '../extension/build.ts';

const P = (over: Partial<KnownProduct> & Pick<KnownProduct, 'slug' | 'brandSlug' | 'name'>): KnownProduct => ({
  gender: 'men',
  officialUrl: null,
  variants: [],
  ...over,
});

// 실측 카탈로그에서 옮긴 것들
const fullZip = P({
  slug: 'polo-cable-knit-cotton-full-zip-sweater-men',
  brandSlug: 'polo',
  name: 'Cable-Knit Cotton Full-Zip Sweater',
  officialUrl: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-full-zip-sweater/634135.html',
  variants: [{ sku: '634135-FAWN-GREY-HEATHER', color: 'Fawn Grey Heather' }],
});
const woolMen = P({
  slug: 'polo-cable-knit-wool-cashmere-sweater-men',
  brandSlug: 'polo',
  name: 'Cable-Knit Wool-Cashmere Sweater',
  variants: [{ sku: '100066187-HUNTER-NAVY', color: 'Hunter Navy' }],
});
const woolWomen = P({
  slug: 'polo-cable-knit-wool-cashmere-sweater-women',
  brandSlug: 'polo',
  name: 'Cable-Knit Wool-Cashmere Sweater',
  gender: 'women',
  variants: [{ sku: '648895-HUNTER-NAVY', color: 'Hunter Navy' }],
});
const garson = P({
  slug: 'canada-goose-garson-vest-men',
  brandSlug: 'canada-goose',
  name: 'Garson Vest',
  officialUrl: 'https://www.canadagoose.com/ca/en/pr/garson-vest-black-disc-2081MB.html?Color=9061',
  variants: [{ sku: '2081MB-BLACK', color: 'Black / Black' }],
});
const clip = P({
  slug: 'lululemon-jumbo-claw-clip-women',
  brandSlug: 'lululemon',
  name: 'Jumbo Claw Clip',
  gender: 'women',
  officialUrl: 'https://shop.lululemon.com/en-ca/p/hair-accessories/Jumbo-Claw-Clip/_/prod11870457',
  variants: [{ sku: 'LULULEMON-BLACK', color: 'Black' }],
});
const atomMen = P({
  slug: 'arcteryx-atom-hoody-men',
  brandSlug: 'arcteryx',
  name: 'Atom Hoody',
  variants: [{ sku: 'X000007487-BLACK', color: 'Black' }],
});
const known = [fullZip, woolMen, woolWomen, garson, clip, atomMen];

describe('codeKey', () => {
  it('캐나다구스는 디스크 꼬리를 뗀다', () => {
    expect(codeKey('canadagoose', '2081MB')).toBe('2081M');
    expect(codeKey('canadagoose', '1101ww')).toBe('1101W');
    expect(codeKey('canadagoose', '4554K')).toBe('4554K');
    expect(codeKey('polo', ' 634135 ')).toBe('634135');
    expect(codeKey('polo', '')).toBeNull();
  });
});

describe('judgeNewProduct', () => {
  it('코드가 같으면 주소가 달라도 같은 상품이다 — 검색 결과 주소', () => {
    const v = judgeNewProduct(known, {
      url: 'https://www.ralphlauren.ca/somewhere/else/634135.html#lang=en_CA&q=Full-Zip&start=1',
    });
    expect(v.existing?.product.slug).toBe(fullZip.slug);
    expect(v.existing?.by).toBe('code');
  });

  it('캐나다구스 다른 디스크도 같은 상품이다', () => {
    const v = judgeNewProduct(known, { url: 'https://www.canadagoose.com/en-ca/products/garson-vest-2081m?variant=5' });
    expect(v.existing?.product.slug).toBe(garson.slug);
  });

  it('코드가 없는 브랜드는 주소의 상품 번호로 본다 — 룰루레몬', () => {
    const v = judgeNewProduct(known, {
      url: 'https://shop.lululemon.com/en-ca/p/hair-accessories/Jumbo-Claw-Clip/_/prod11870457?color=0001',
    });
    expect(v.existing?.product.slug).toBe(clip.slug);
  });

  it('이미 있는 색상을 알아본다', () => {
    const v = judgeNewProduct(known, { url: fullZip.officialUrl!, colour: 'fawn grey heather' });
    expect(v.colourKnown).toBe(true);
    expect(judgeNewProduct(known, { url: fullZip.officialUrl!, colour: 'Hunter Navy' }).colourKnown).toBe(false);
  });

  it('이름이 같고 코드가 다르면 충돌로 알린다 — 같은 성별 안에서만', () => {
    const url = 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-sweater/625239.html';
    const v = judgeNewProduct(known, { url, name: 'Cable-Knit Wool-Cashmere Sweater', gender: 'men' });
    expect(v.existing).toBeNull();
    expect(v.clash?.product.slug).toBe(woolMen.slug);
    // 여성 648895 는 성별이 달라 충돌이 아니다
    const w = judgeNewProduct([woolWomen], { url, name: 'Cable-Knit Wool-Cashmere Sweater', gender: 'men' });
    expect(w.clash).toBeNull();
  });

  it('아크테릭스는 이름이 같으면 한 상품이다 — 충돌로 보지 않는다', () => {
    const v = judgeNewProduct(known, {
      url: 'https://outlet.arcteryx.com/ca/en/shop/mens/atom-hoody-9999',
      code: 'X000009999',
      name: 'Atom Hoody',
      gender: 'men',
    });
    expect(v.clash).toBeNull();
  });

  it('처음 보는 상품', () => {
    const v = judgeNewProduct(known, { url: 'https://www.ralphlauren.ca/x/y/999999.html', name: 'New Thing' });
    expect(v).toEqual({ existing: null, colourKnown: false, clash: null });
  });
});

describe('urlSelectsColour', () => {
  it('색상을 고르는 쿼리', () => {
    expect(urlSelectsColour('https://www.canadagoose.com/en-ca/products/x-2081m?variant=5')).toBe(true);
    expect(urlSelectsColour('https://www.canadagoose.com/ca/en/pr/x-2081MB.html?Color=9061')).toBe(true);
    expect(urlSelectsColour('https://www.ralphlauren.ca/a/634135.html?dwvar_634135_colorname=Fawn')).toBe(true);
    // 공식몰 실제 모양은 dwvar 뒤에 밑줄이 없다 (scripts/product-urls.json, 2026-12-22)
    expect(urlSelectsColour('https://www.ralphlauren.ca/a/546351.html?dwvar546351_colorname=Andover%20Cream')).toBe(true);
    expect(urlSelectsColour('https://www.ralphlauren.ca/a/634135.html#lang=en_CA&q=x')).toBe(false);
  });
});

describe('pendingIntakeUrls — 신규상품.txt', () => {
  it('코드가 같은 주소는 확장이 열지 않는다. 색상을 고르는 주소는 남긴다', () => {
    const lines = [
      'https://www.ralphlauren.ca/men/other-slug/634135.html', // 같은 코드 → 버림
      'https://www.canadagoose.com/en-ca/products/garson-vest-2081m?variant=77', // 새 색상일 수 있음 → 남김
      'https://www.ralphlauren.ca/x/y/999999.html', // 새 상품 → 남김
    ];
    expect(pendingIntakeUrls(lines, [], known)).toEqual([lines[1], lines[2]]);
  });

  it('검색 꼬리만 다른 주소는 같은 페이지다', () => {
    const url = 'https://www.ralphlauren.ca/x/y/999999.html';
    expect(pendingIntakeUrls([`${url}?q=abc&start=1`], [url])).toEqual([]);
  });
});

describe('폴로 아동 — 같은 이름이 남아·여아·베이비에 다 있다', () => {
  const girls: KnownProduct = {
    slug: 'polo-cable-knit-cotton-sweater-kids-girls',
    brandSlug: 'polo',
    name: 'Cable-Knit Cotton Sweater',
    gender: 'kids',
    officialUrl: 'https://www.ralphlauren.ca/kids-girls/cable-knit-cotton-sweater/652138.html',
    variants: [{ sku: 'POLO-652138-WARM-WHITE', color: 'Warm White' }],
  };

  it('남아 상품을 여아 상품과 이름 충돌로 막지 않는다', () => {
    const v = judgeNewProduct([girls], {
      url: 'https://www.ralphlauren.ca/kids-boys/cable-knit-cotton-sweater/616515.html',
      code: '616515',
      name: 'Cable-Knit Cotton Sweater',
      gender: 'kids-boys',
    });
    expect(v.clash).toBeFalsy();
    expect(v.existing).toBeFalsy();
  });

  it('같은 코드면 그 상품으로 알아본다', () => {
    const v = judgeNewProduct([girls], {
      url: 'https://www.ralphlauren.ca/kids-girls/cable-knit-cotton-sweater/652138.html?cgid=kids-girls',
      code: '652138',
      name: 'Cable-Knit Cotton Sweater',
      gender: 'kids-girls',
    });
    expect(v.existing?.product.slug).toBe(girls.slug);
  });
});
