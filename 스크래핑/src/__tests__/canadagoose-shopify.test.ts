import { describe, expect, it } from 'vitest';
import { extractProductFromNodes, optionsFromName } from '../extract/jsonld.ts';
import { captureToStock } from '../stock/import.ts';
import { linkStock, type CatalogLike } from '../stock/link.ts';
import { normalizeSize } from '../stock/normalize.ts';
import { batchBookmarkletSource, CAPTURE_VERSION, type StockCapture } from '../stock/bookmarklet.ts';

/*
 * 실측 2026-10. 캐나다구스가 Shopify 로 옮겼다. variant 가 이렇게 온다 —
 *   { name: "Freestyle Crew Vest Black Disc - Nrth Star Wh 9433 / XS",
 *     offers: { availability: "OutOfStock" } }
 * color·size 칸이 없다. 이걸 못 읽어서 사이트가 품절이라 적은 111칸이 색상도 사이즈도
 * 없는 행으로 흩어졌고, 화면 읽기가 그 자리를 '재고 있음'으로 채웠다.
 * 사장님이 짚은 North Star White XS 가 바로 그 칸이다.
 */
const GROUP = 'Freestyle Crew Vest Black Disc';
const variant = (colour: string, size: string, oos: boolean) => ({
  '@type': 'Product',
  name: `${GROUP} - ${colour} / ${size}`,
  sku: '0699363318886',
  gtin: '0699363318886',
  offers: {
    '@type': 'Offer',
    price: '695.00',
    priceCurrency: 'CAD',
    availability: oos ? 'http://schema.org/OutOfStock' : 'http://schema.org/InStock',
  },
});
const shopifyGroup = (variants: object[]) => ({
  '@type': 'ProductGroup',
  name: GROUP,
  productGroupID: '9899093229792',
  hasVariant: variants,
});

describe('optionsFromName — Shopify variant 이름', () => {
  it('색상·색상코드·사이즈로 가른다', () => {
    expect(optionsFromName(`${GROUP} - Nrth Star Wh 9433 / XS`, GROUP)).toEqual({
      color: 'Nrth Star Wh',
      size: 'XS',
      colourCode: '9433',
    });
    // 색상코드는 두 자리일 때도 있다
    expect(optionsFromName('Freestyle Crew Vest - Black 61 / S', 'Freestyle Crew Vest')).toEqual({
      color: 'Black',
      size: 'S',
      colourCode: '61',
    });
  });

  it('옵션 순서가 바뀌어도 사이즈를 모양으로 알아본다', () => {
    expect(optionsFromName('X - XS / Black', 'X')?.color).toBe('Black');
    expect(optionsFromName('X - XS / Black', 'X')?.size).toBe('XS');
  });

  it('사이즈 칸이 없으면 이름을 믿지 않는다 — 상품명 꼬리를 색상으로 만들지 않는다', () => {
    expect(optionsFromName("Beta Jacket - Men's", 'Beta Jacket')).toBeNull();
    expect(optionsFromName('Wallet - Black', 'Wallet')).toBeNull();
  });

  it("Shopify 단일 variant 의 'Default Title' 은 색상이 아니다", () => {
    expect(optionsFromName('Bag - Default Title / One Size', 'Bag')?.color).toBeNull();
  });
});

describe('아동 사이즈 — 2-3 · 4-5 · 6-7 (실측 2026-12-25)', () => {
  it('나이 범위도 사이즈다', () => {
    expect(optionsFromName('Kids Vanier Vest - Northstar White 433 / 2-3', 'Kids Vanier Vest')).toEqual({
      color: 'Northstar White',
      size: '2-3',
      colourCode: '433',
    });
  });

  it('색상·사이즈별로 카탈로그에 붙는다', () => {
    const name = 'Crofton Hoodie';
    const kid = (option: string, oos: boolean) => ({ ...variant('', '', oos), name: `${name} - ${option}` });
    const rows = captureToStock({
      v: CAPTURE_VERSION,
      url: 'https://www.canadagoose.com/en-ca/products/crofton-hoodie-5460k?variant=1',
      title: name,
      capturedAt: '2026-12-25T03:08:31.132Z',
      jsonld: [
        JSON.stringify({
          ...shopifyGroup([
            kid('Black 9061 / 2-3', false),
            kid('Pink Lemonade 9454 / 2-3', true),
            kid('Pink Lemonade 9454 / 6-7', false),
          ]),
          name,
        }),
      ],
    }).rows;
    const r = linkStock(rows, [
      {
        slug: 'canada-goose-crofton-hoodie-kids',
        name,
        brandSlug: 'canada-goose',
        officialUrl: null,
        variants: [
          { sku: '5460K-BLACK', color: 'Black' },
          { sku: '5460K-PINK-LEMONADE', color: 'Pink Lemonade' },
        ],
      },
    ]);
    expect(r.unlinked).toHaveLength(0);
    expect(r.linked.map((v) => [v.color, v.sizes.map((z) => `${z.label}:${z.availability}`)])).toEqual([
      ['Black', ['2-3:in_stock']],
      ['Pink Lemonade', ['2-3:out_of_stock', '6-7:in_stock']],
    ]);
  });
});

describe('Shopify ProductGroup → 재고 행', () => {
  it('사이트가 적은 품절이 그 칸에 그대로 남는다', () => {
    const p = extractProductFromNodes(
      [shopifyGroup([variant('Nrth Star Wh 9433', 'XS', true), variant('Nrth Star Wh 9433', 'S', false)])],
      'CAD',
    )!;
    const xs = p.variants.find((v) => v.size === 'XS')!;
    expect(xs.color).toBe('Nrth Star Wh');
    expect(xs.availability).toBe('out_of_stock');
    expect(xs.colourCode).toBe('9433');
  });

  const capture = (dom?: StockCapture['dom']): StockCapture => ({
    v: CAPTURE_VERSION,
    url: 'https://www.canadagoose.com/ca/en/pr/freestyle-crew-vest-black-disc-4159MB.html',
    title: `${GROUP} | Canada Goose`,
    capturedAt: '2026-10-09T03:08:31.132Z',
    jsonld: [
      JSON.stringify(
        shopifyGroup([
          variant('Nrth Star Wh 9433', 'XS', true),
          variant('Nrth Star Wh 9433', 'S', false),
          variant('Nrth Star Wh 9433', '3XL', true),
        ]),
      ),
    ],
    ...(dom ? { dom } : {}),
  });

  it('화면의 "고를 수 있음"이 사이트가 적은 품절을 되살리지 못한다', () => {
    /*
     * 화면 읽기는 Shopify 의 품절 표시를 못 알아본다(실측: XS 를 고를 수 있다고 읽었다).
     * 화면이 이기면 없는 재고를 판다. 둘이 엇갈리면 품절 쪽을 믿는다.
     */
    const s = captureToStock(
      capture({
        selectedColour: 'Nrth Star Wh',
        sizes: [
          { label: 'XS', available: true, selected: false },
          { label: 'S', available: true, selected: false },
        ],
      }),
    );
    expect(s.rows.find((r) => r.size.label === 'XS')?.availability).toBe('out_of_stock');
    expect(s.rows.find((r) => r.size.label === 'S')?.availability).toBe('in_stock');
  });

  it('화면의 품절은 그대로 이긴다 — 랄프로렌처럼 사이트가 전부 InStock 이라 할 때', () => {
    const s = captureToStock(
      capture({ selectedColour: 'Nrth Star Wh', sizes: [{ label: 'S', available: false, selected: false }] }),
    );
    expect(s.rows.find((r) => r.size.label === 'S')?.availability).toBe('out_of_stock');
  });

  it('3XL 과 XXXL 이 한 줄이 된다 — 두 줄이면 품절과 있음이 갈라 앉는다', () => {
    const s = captureToStock(
      capture({ selectedColour: 'Nrth Star Wh', sizes: [{ label: 'XXXL', available: true, selected: false }] }),
    );
    const big = s.rows.filter((r) => /XXXL|3XL/.test(r.size.label));
    expect(big).toHaveLength(1);
    expect(big[0]!.availability).toBe('out_of_stock');
  });

  it('상품코드는 Shopify 내부 번호가 아니라 스타일 코드다', () => {
    // 내부 번호가 들어가면 리포트가 읽을 수 없고, 변화 감지 키가 통째로 흔들린다.
    expect(captureToStock(capture()).productCode).toBe('4159MB');
  });
});

describe('사이즈 표기 맞추기', () => {
  it('2XL·3XL·4XL 을 XXL·XXXL·XXXXL 로 쓴다', () => {
    expect(normalizeSize('canadagoose', '2XL', null).label).toBe('XXL');
    expect(normalizeSize('canadagoose', '3XL', null).label).toBe('XXXL');
    expect(normalizeSize('canadagoose', '4XL', null).label).toBe('XXXXL');
    expect(normalizeSize('canadagoose', 'XL', null).label).toBe('XL');
  });

  it('2XS 를 XXS 로 쓴다 — 카탈로그·DB 표기 (실측: MacMillan·Shelburne 2XS 가 옵션에 안 붙었다)', () => {
    expect(normalizeSize('canadagoose', '2XS', null).label).toBe('XXS');
    expect(normalizeSize('canadagoose', '3XS', null).label).toBe('XXXS');
  });
});

describe('줄인 색상 이름 대조', () => {
  /*
   * 안 붙으면 '모름'으로 끝나지 않는다. 같은 상품의 다른 색을 읽었으면
   * soldOutColour 가 **그 색상 전체를 품절로** 판정한다 — 재고 있는 색을 못 판다.
   */
  const catalog = (colour: string, sku: string): CatalogLike => [
    {
      slug: 'canada-goose-freestyle-crew-vest-men',
      name: 'Freestyle Crew Vest',
      brandSlug: 'canada-goose',
      officialUrl: null,
      variants: [{ sku, color: colour, officialUrl: null }],
    },
  ];
  const row = (colour: string) =>
    captureToStock({
      v: CAPTURE_VERSION,
      url: 'https://www.canadagoose.com/ca/en/pr/freestyle-crew-vest-black-disc-4159MB.html',
      title: GROUP,
      capturedAt: '2026-10-09T03:08:31.132Z',
      jsonld: [JSON.stringify(shopifyGroup([variant(`${colour} 9433`, 'S', false)]))],
    }).rows;

  it('Nrth Star Wh 는 North Star White 다', () => {
    const r = linkStock(
      row('Nrth Star Wh'),
      catalog('Black Disc / North Star White', '4159MB-BLACK-DISC-NORTH-STAR-WHITE'),
    );
    expect(r.linked).toHaveLength(1);
    expect(r.linked[0]!.sizes[0]!.availability).toBe('in_stock');
  });

  it('두 색 배색은 슬래시까지 통째로 맞춘다 — Stone/Marine Cobalt', () => {
    const r = linkStock(row('Stone/Marine Cobalt'), catalog('Stone Marine Cobalt', '4159MB-STONE-MARINE-COBALT'));
    expect(r.linked[0]!.sizes[0]!.availability).toBe('in_stock');
  });

  it('두 언어 표기는 여전히 앞쪽으로 붙는다', () => {
    const r = linkStock(row('Granite Grey/ Gris granit'), catalog('Granite Grey', '4159MB-GRANITE-GREY'));
    expect(r.linked[0]!.sizes[0]!.availability).toBe('in_stock');
  });

  it('첫 글자가 다르거나 단어 수가 다르면 붙이지 않는다', () => {
    expect(
      linkStock(row('Nrth Star Wh'), catalog('Black Disc / Coastal Grey', '4159MB-BLACK-DISC-COASTAL-GREY'))
        .linked.filter((v) => v.sizes.some((s) => s.availability === 'in_stock')),
    ).toHaveLength(0);
    expect(
      linkStock(row('Wh'), catalog('Black Disc / White', '4159MB-BLACK-DISC-WHITE')).linked
        .filter((v) => v.sizes.some((s) => s.availability === 'in_stock')),
    ).toHaveLength(0);
  });
});

describe('목록수집 북마클릿 — 캐나다구스 주소 알아보기', () => {
  /*
   * 두 가지를 같이 고쳤다.
   *   1) 두 글자 디스크 코드(2052MT·2080MB)를 상품 주소로 못 알아봤다 — `[A-Z]?` 한 글자만 봤다.
   *      목록 페이지에서 블랙·토널 디스크 상품이 조용히 빠졌다.
   *   2) 2026-10 Shopify 이전 뒤의 새 주소(`/en-ca/products/…-2052mt`)를 몰랐다.
   */
  const src = batchBookmarkletSource({ 'www.canadagoose.com': ['2052M'] });
  const between = (a: string, b: string) => src.slice(src.indexOf(a), src.indexOf(b));
  const isProduct = new Function('location', `${between('function isProduct(', 'function codeInUrl(')}; return isProduct;`)({
    hostname: 'www.canadagoose.com',
  }) as (u: string) => boolean;
  const codeInUrl = new Function(`${between('function codeInUrl(', 'function slugInUrl(')}; return codeInUrl;`)() as (
    u: string,
    c: string,
  ) => boolean;

  it('두 글자 디스크 코드도 상품 주소다', () => {
    expect(isProduct('https://www.canadagoose.com/ca/en/pr/langford-parka-tonal-disc-2052MT.html')).toBe(true);
    expect(isProduct('https://www.canadagoose.com/ca/en/pr/macmillan-parka-black-disc-2080MB.html')).toBe(true);
  });

  it('새 Shopify 주소도 상품 주소다 — 모음 페이지는 아니다', () => {
    expect(isProduct('https://www.canadagoose.com/en-ca/products/langford-parka-tonal-disc-2052mt')).toBe(true);
    expect(isProduct('https://www.canadagoose.com/en-ca/collections/parkas')).toBe(false);
  });

  it('새 주소에서 코드 경계를 지킨다 — 2052M 이 2052MB 에 걸리지 않게', () => {
    expect(codeInUrl('https://www.canadagoose.com/en-ca/products/langford-parka-2052m', '2052M')).toBe(true);
    expect(codeInUrl('https://www.canadagoose.com/en-ca/products/langford-parka-black-disc-2052mb', '2052M')).toBe(false);
  });
});
