/**
 * 알로 요가 (2026-12-13 추가). Shopify 상점이지만 노비스와 두 가지가 다르다 —
 * 색상마다 상품(핸들)이 따로이고, 핸들 앞이 스타일 코드다.
 */
import { describe, expect, it } from 'vitest';
import { imagesByColour, stripColourSuffix, toListing, type ShopifyProduct } from '../adapters/shopify.ts';
import { BRANDS } from '../config/brands.ts';
import { aloAttribsOf, aloGenderOf, aloSwatchesOf, detailsFileText, genderDirOf } from '../details/intake.ts';

const P = 'https://www.aloyoga.com/en-ca/products';

describe('알로 스타일 코드', () => {
  const code = BRANDS.alo.ca.productCodeFromUrl!;
  it('핸들 앞이 스타일 코드다 — 같은 스타일의 색상들이 한 코드로 모인다', () => {
    expect(code(`${P}/w4380r-gold-rush-puffer-burgundy`)).toBe('W4380R');
    expect(code(`${P}/w4380r-gold-rush-puffer-winter-frost?variant=1`)).toBe('W4380R');
    expect(code(`${P}/u5019rg-washed-accolade-straight-leg-sweatpant-grey-sky-wash`)).toBe('U5019RG');
    expect(code(`${P}/w54222r-mesh-mirage-trouser-white`)).toBe('W54222R');
    expect(code(`${P}/a0411w-womens-strpy-siren-grip-sock-burgundy`)).toBe('A0411W');
  });

  it('Shopify id 가 아니라 스타일 코드를 상품코드로 쓴다', () => {
    const p: ShopifyProduct = {
      id: 9092775051623,
      title: 'Gold Rush Puffer - Burgundy',
      handle: 'w4380r-gold-rush-puffer-burgundy',
      options: ['Color', 'Size'],
      variants: [{ id: 1, sku: 'W4380R064651', options: ['Burgundy', 'XS'], available: true, price: 20600 }],
    };
    const l = toListing(p, { brand: 'alo', region: 'CA', url: `${P}/${p.handle}`, lastModified: null, styleCode: 'W4380R' });
    expect(l.productCode).toBe('W4380R');
    expect(l.name).toBe('Gold Rush Puffer');
  });
});

describe('제목 끝 색상 떼기', () => {
  it('색상이 하나이고 제목이 그 색상으로 끝날 때만 뗀다', () => {
    expect(stripColourSuffix('Gold Rush Puffer - Burgundy', [{ color: 'Burgundy' }])).toBe('Gold Rush Puffer');
    expect(stripColourSuffix('Goddess Ribbed Bra Tank - Black/White', [{ color: 'Black/White' }])).toBe('Goddess Ribbed Bra Tank');
    // 노비스: 색상이 여럿 — 그대로
    expect(stripColourSuffix('Alta - Black', [{ color: 'Black' }, { color: 'Clover' }])).toBe('Alta - Black');
    // 색상과 다른 꼬리 — 그대로
    expect(stripColourSuffix('Suit Up Trouser (Regular) - Green Olive', [{ color: 'Black' }])).toBe('Suit Up Trouser (Regular) - Green Olive');
  });
});

describe('알로 성별', () => {
  it('핸들 끝 -womens 가 먼저, 그다음 코드 첫 글자', () => {
    expect(aloGenderOf(`${P}/w4380r-gold-rush-puffer-burgundy`)).toBe('여성');
    expect(aloGenderOf(`${P}/m1224r-double-take-short-sleeve-monument`)).toBe('남성');
    expect(aloGenderOf(`${P}/m3290r-double-take-long-sleeve-1-4-zip-monument-womens`)).toBe('여성');
    expect(aloGenderOf(`${P}/u3026r-scholar-hooded-sweater-light-cocoa-mens`)).toBe('남성');
  });
  it('공용(U)·액세서리(A)는 여성으로 둔다 — 운영자 결정 2026-12-14', () => {
    expect(genderDirOf(`${P}/u3041rg-accolade-full-zip-hoodie-java-brown`)).toBe('여성');
    expect(genderDirOf(`${P}/a0497u-washed-off-duty-cap-bamboo-green-wash`)).toBe('여성');
    // 남성 표기가 있으면 남성
    expect(genderDirOf(`${P}/u3026r-scholar-hooded-sweater-light-cocoa-mens`)).toBe('남성');
  });
  it('알로가 아닌 주소에는 끼어들지 않는다', () => {
    expect(aloGenderOf('https://www.nobis.com/products/u3026r-something')).toBeNull();
  });
});

describe('옵션에 대표 이미지가 없는 단색 상품', () => {
  it('갤러리 전체가 그 색상이다', () => {
    const p: ShopifyProduct = {
      id: 1,
      title: 'Gold Rush Puffer - Burgundy',
      handle: 'w4380r-gold-rush-puffer-burgundy',
      options: ['Color', 'Size'],
      images: ['//cdn.shopify.com/a/W4380R_06465_b1_s1_a3_m18.jpg', '//cdn.shopify.com/a/W4380R_06465_b1_s1_a7_m18.jpg'],
      variants: [
        { id: 1, options: ['Burgundy', 'XS'], featured_image: null },
        { id: 2, options: ['Burgundy', 'S'], featured_image: null },
      ],
    };
    const g = imagesByColour(p);
    expect([...g.keys()]).toEqual(['Burgundy']);
    expect(g.get('Burgundy')).toHaveLength(2);
  });
});

describe('알로 FIT · FABRICATION', () => {
  // 실측 페이지 조각 (w4493r-foxy-sherpa-jacket-ivory, 2026-12-14)
  const html =
    'aloSwatchV2: null,\n        attribs: {"fabrication":"Plush sherpa\\n100% Polyester","fit":"Designed for a relaxed fit—for a more oversized fit, we recommend sizing up\\nRemovable hood and zippered pockets","getTheLook":"9092810637671"},\n';
  it('페이지의 attribs 객체에서 줄 단위로 읽는다', () => {
    expect(aloAttribsOf(html)).toEqual({
      fit: ['Designed for a relaxed fit—for a more oversized fit, we recommend sizing up', 'Removable hood and zippered pockets'],
      fabrication: ['Plush sherpa', '100% Polyester'],
    });
  });
  it('attribs 가 없으면 빈 목록', () => {
    expect(aloAttribsOf('<html></html>')).toEqual({ fit: [], fabrication: [] });
  });
  it('details.txt 에 설명 다음, Style Number 앞에 들어간다', () => {
    const t = detailsFileText({ description: 'D.', styleNo: 'W4493R', cad: 288, ...aloAttribsOf(html) });
    expect(t.indexOf('Fit\n')).toBeGreaterThan(t.indexOf('D.'));
    expect(t.indexOf('Fabrication\n')).toBeLessThan(t.indexOf('Style Number'));
    expect(t.trim().endsWith('288CAD')).toBe(true);
  });
});

describe('알로 색상 목록 (색상마다 핸들이 따로)', () => {
  const sw = (name: string, handle: string, id: number) =>
    `{"name":"${name}","handle":"${handle}","id":"gid:\\/\\/shopify\\/Product\\/${id}","swatch":{}}`;
  // 실측 2026-12-14 w5766r 페이지 모양. 다른 상품(추천)의 색상 목록이 섞여 있어도 걸러야 한다.
  const html = [
    sw('Black', 'w5766r-7-8-high-waist-airlift-legging-black', 1),
    sw('Black', 'w5766r-7-8-high-waist-airlift-legging-black', 1),
    sw('Espresso', 'w51314r-7-8-high-waist-airlift-legging-espresso', 2),
    sw('Gravel', 'w5766r-7-8-high-waist-airlift-legging-gravel-1', 3),
    sw('Light Provence Blue', 'w5766r-7-8-high-waist-airlift-legging-light-provence-blue', 4),
    sw('Black', 'w9679r-airlift-intrigue-bra-black', 5),
    sw('Black', 'w5561r-high-waist-airlift-legging-black', 6),
  ].join(',');

  it('같은 줄기의 색상만, 중복 없이 — 스타일 코드가 달라도 같은 상품이다', () => {
    const got = aloSwatchesOf(html, 'https://www.aloyoga.com/en-ca/products/w5766r-7-8-high-waist-airlift-legging-black?');
    expect(got.map((g) => g.name)).toEqual(['Black', 'Espresso', 'Gravel', 'Light Provence Blue']);
    expect(got[1]!.handle).toBe('w51314r-7-8-high-waist-airlift-legging-espresso');
  });

  it('현재 상품이 목록에 없으면 아무것도 고르지 않는다', () => {
    expect(aloSwatchesOf(html, 'https://www.aloyoga.com/en-ca/products/w1111r-something-black')).toEqual([]);
  });
});
