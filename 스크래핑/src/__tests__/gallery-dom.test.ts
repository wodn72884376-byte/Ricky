/**
 * 갤러리 사진 고르기 — 진짜 브라우저 DOM. 크롬이 없으면 건너뛴다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { collectorSource } from '../stock/bookmarklet.ts';
import { isPlaceholderImage, jsonldColourImages, lululemonColourShots, poloSiblingCuts, stripColourBadge } from '../details/intake.ts';

let browser: Browser | null = null;
beforeAll(async () => {
  try {
    browser = await chromium.launch();
  } catch {
    browser = null;
  }
}, 30_000);
afterAll(async () => {
  await browser?.close();
});

// 1×1 이 아니라 크기를 가진 그림이 필요하다 — 폭·높이를 속성으로 준다
const img = (src: string) => `<img src="${src}" width="400" height="500">`;

describe('readGallery — 상단 메뉴 사진은 상품 컷이 아니다', () => {
  it('폴로 메가 메뉴 광고 컷을 건너뛴다 (2026-11-15 실측)', async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await browser.newPage();
    await page.setContent(`<html><body>
      <header><div class="mega">
        ${img('https://www.ralphlauren.ca/img/1103_discover_flyout_c01a_img.jpg')}
        ${img('https://www.ralphlauren.ca/img/promo_c01b_img.jpg')}
        ${img('https://www.ralphlauren.ca/img/promo_c01c_img.jpg')}
      </div></header>
      <main><div class="gallery">
        ${img('https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-A_alternate1')}
        ${img('https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-A_alternate3')}
      </div></main></body></html>`);
    const got = (await page.evaluate(
      `(function(){ ${collectorSource()}; return readGallery(document, window); })()`,
    )) as string[];
    await page.close();
    expect(got.map((u) => u.split('/').pop())).toEqual(['s7-A_alternate1', 's7-A_alternate3']);
  });
});

describe('jsonldColourImages', () => {
  const group = JSON.stringify({
    '@type': 'ProductGroup',
    hasVariant: [
      { '@type': 'Product', color: 'Navy Heather', image: ['https://x/s7-4_lifestyle', 'https://x/s7-4_alternate1?$pdp$', 'https://x/s7-4_alternate1'] },
      { '@type': 'Product', color: 'Navy', image: ['https://x/s7-9_lifestyle'] },
    ],
  });

  it('그 색상의 컷만, 같은 컷은 한 번', () => {
    expect(jsonldColourImages([group], 'navy heather')).toEqual(['https://x/s7-4_lifestyle', 'https://x/s7-4_alternate1?$pdp$']);
  });

  it('비슷한 이름을 같은 색으로 보지 않는다 · 모르면 빈 배열', () => {
    expect(jsonldColourImages([group], 'Navy')).toEqual(['https://x/s7-9_lifestyle']);
    expect(jsonldColourImages([group], 'Polo Black')).toEqual([]);
    expect(jsonldColourImages([group], null)).toEqual([]);
    expect(jsonldColourImages(['not json'], 'Navy')).toEqual([]);
  });
});

describe('poloSiblingCuts', () => {
  it('컷 하나에서 같은 색상의 짝을 만든다', () => {
    expect(poloSiblingCuts('https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-5461_alternate10?$rl_4x5_pdp$')).toEqual([
      'https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-5461_lifestyle',
      'https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-5461_alternate1',
      'https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-5461_alternate3',
      'https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-5461_alternate4',
      'https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-5461_alternate10',
    ]);
    expect(poloSiblingCuts('https://www.ralphlauren.ca/img/x.jpg')).toEqual(['https://www.ralphlauren.ca/img/x.jpg']);
  });
});

describe('readGallery — srcset 주소 안의 쉼표', () => {
  it('룰루레몬 op_usm=0.8,1,10,0 을 자르지 않고 가장 큰 후보를 고른다 (2026-11-15 실측)', async (ctx) => {
    if (!browser) return ctx.skip();
    const base = 'https://images.lululemon.com/is/image/lululemon/LW4AWLS_0001_1';
    const q = (w: number) => `${base}?wid=${w}&op_usm=0.8,1,10,0&fmt=webp&qlt=80,1&op_sharpen=0&resMode=sharp2&iccEmbed=0&printRes=72`;
    const page = await browser.newPage();
    await page.setContent(`<html><body><main>
      <img srcset="${q(320)} 320w, ${q(1600)} 1600w, ${q(750)} 750w" width="400" height="500">
      <img srcset="${q(320).replace('_1?', '_2?')} 320w, ${q(1600).replace('_1?', '_2?')} 1600w" width="400" height="500">
    </main></body></html>`);
    const got = (await page.evaluate(
      `(function(){ ${collectorSource()}; return readGallery(document, window); })()`,
    )) as string[];
    await page.close();
    expect(got[0]).toContain('LW4AWLS_0001_1?wid=1600&op_usm=0.8,1,10,0');
    expect(got.every((u) => u.startsWith('https://images.lululemon.com/'))).toBe(true);
  });
});

describe('룰루레몬 — JSON-LD 의 재고 있는 색상 전부 (2026-11-16)', () => {
  const variant = (color: string, code: string, style: string, price: string, avail: 'InStock' | 'OutOfStock', sz = '4') => ({
    '@type': 'Product',
    color,
    size: sz,
    image: `https://images.lululemon.com/is/image/lululemon/${style}_1`,
    url: `https://shop.lululemon.com/en-ca/p/flow-y-bra-nulu/dyg89zdqvr?sz=${sz}&color=${code}`,
    offers: [{ '@type': 'Offer', price, availability: `https://schema.org/${avail}` }],
  });
  const jsonld = [
    JSON.stringify({
      '@type': 'ProductGroup',
      hasVariant: [
        variant('Starch Blue', '68839', 'LW2ELES', '44', 'OutOfStock'),
        variant('Black', '0001', 'LW2ELFS', '54', 'InStock'),
        variant('Black', '0001', 'LW2CRHS', '54', 'InStock', '6'),
        variant('True Navy', '31382', 'LW2CRHS', '54', 'InStock'),
        variant('Grey Eucalyptus', '1179', 'LW2CRHS', '29', 'InStock'),
      ],
    }),
  ];

  it('재고 없는 색상은 빼고, 색상마다 {스타일}_{코드}_{n} 컷을 만든다', () => {
    const shots = lululemonColourShots(jsonld, ['https://images.lululemon.com/is/image/lululemon/LW2CRHS_031382_1?wid=2644']);
    expect(shots.map((s) => s.colour)).toEqual(['Black', 'True Navy', 'Grey Eucalyptus']);
    // 다섯 자리 코드는 0 을 붙이고, 스타일이 여럿이면 화면 컷과 같은 것
    expect(shots[1]!.images[0]).toBe('https://images.lululemon.com/is/image/lululemon/LW2CRHS_031382_1');
    expect(shots[0]!.images[0]).toBe('https://images.lululemon.com/is/image/lululemon/LW2CRHS_0001_1');
    expect(shots[2]!.images[1]).toBe('https://images.lululemon.com/is/image/lululemon/LW2CRHS_1179_2');
  });

  it('색상마다 가격이 다르다 — 세일 색상은 그 가격', () => {
    const shots = lululemonColourShots(jsonld);
    expect(shots.find((s) => s.colour === 'Grey Eucalyptus')!.cad).toBe(29);
    expect(shots.find((s) => s.colour === 'Black')!.cad).toBe(54);
  });

  it('색상 이름 뒤 New 배지를 뗀다', () => {
    expect(stripColourBadge('Black, New')).toBe('Black');
    expect(stripColourBadge('Light Ivory, Black')).toBe('Light Ivory, Black');
  });

  it('자리표시 그림(2,434바이트)과 실제 컷을 가른다', () => {
    expect(isPlaceholderImage(Buffer.alloc(2434))).toBe(true);
    expect(isPlaceholderImage(Buffer.alloc(188_231))).toBe(false);
  });
});

describe('readDoc — 공식몰 정가(취소선) (2026-11-16)', () => {
  const read = async (html: string) => {
    const page = await browser!.newPage();
    await page.setContent(html);
    const got = (await page.evaluate(
      `(function(){ ${collectorSource()}; return readDoc(document, window).dom.listPriceCents; })()`,
    )) as number | null;
    await page.close();
    return got;
  };

  it('상품명 근처의 취소선 가격을 정가로 읽는다', async (ctx) => {
    if (!browser) return ctx.skip();
    expect(
      await read(`<main><div class="pdp"><h1>Cable-Knit Cotton Cardigan</h1>
        <div class="price"><span style="text-decoration: line-through">$300.00</span> <span>$242.00</span></div></div></main>`),
    ).toBe(30000);
  });

  it("'Regular Price' 라벨도 정가다 (화면 낭독용 문구)", async (ctx) => {
    if (!browser) return ctx.skip();
    expect(
      await read(`<main><section><h1>Flow Y Bra Nulu</h1>
        <p><span>Sale Price $29.00</span> <span>Regular Price $54.00</span></p></section></main>`),
    ).toBe(5400);
  });

  it('세일이 아니면 null — 추천 상품의 취소선은 보지 않는다', async (ctx) => {
    if (!browser) return ctx.skip();
    expect(
      await read(`<main><section><h1>Align Pant</h1><p>$148.00</p></section>
        <aside class="recs">${'x'.repeat(9000)}<del>$98.00</del> $49.00</aside></main>`),
    ).toBeNull();
  });
});
