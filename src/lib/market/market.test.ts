import { describe, expect, it } from 'vitest';

import { canonicalUrl, offersFromCaptures, offersFromNextData, parseCard, shippingOf, type RawCard } from './naver-capture';
import { arcteryxModels, buildIndex, genderOfText, matchByName, matchOffer, planCompetitors, planRetail, styleCodes, type CatalogProduct } from './match';
import { decodeCsv, parseCsv, reviewRows, toCsv, writesFromReview } from './review-csv';
import { naverSearchUrl, searchGroups } from './search-links';
import { analyze } from './plan';

const at = '2026-12-15T03:00:00.000Z';
const card = (text: string, extra: Partial<RawCard> = {}): RawCard => ({ page: 'https://search.shopping.naver.com/search/all?query=x', capturedAt: at, text, ...extra });

const ATOM_M: CatalogProduct = { id: 'p1', slug: 'arcteryx-atom-hoody-men', brand: 'arcteryx', name: 'Atom Hoody', krRetailKrw: 480000, skus: ['X000009556-BLACK-M'] };
const ATOM_W: CatalogProduct = { id: 'p2', slug: 'arcteryx-atom-hoody-women', brand: 'arcteryx', name: 'Atom Hoody', krRetailKrw: null, skus: ['X000009452-BLACK-S'] };
const GARSON: CatalogProduct = { id: 'p3', slug: 'canada-goose-garson-vest-men', brand: 'canada-goose', name: 'Garson Vest', krRetailKrw: null, skus: ['2081MB-BLACK-M'] };
const TUMI: CatalogProduct = { id: 'p4', slug: 'tumi-dynamic-backpack', brand: 'tumi', name: 'Dynamic Backpack', krRetailKrw: null, skus: ['01426141041-BLACK'] };
const POLO: CatalogProduct = { id: 'p5', slug: 'polo-bi-swing-jacket-men', brand: 'polo', name: 'Bi-Swing Jacket', krRetailKrw: 369000, skus: ['1594-CLASSIC-BLUE-XS'] };
const idx = buildIndex([ATOM_M, ATOM_W, GARSON, TUMI, POLO]);

describe('parseCard', () => {
  it('국내 판매처: 취소선 정가와 할인가를 가른다', () => {
    const o = parseCard(
      card('아크테릭스 아톰 후디 남성 AJPFM09556 블랙\n480,000원\n381,000원\n20%\n무료배송\n더기어샵 북한산성점', {
        del: ['480,000원'],
        hints: { mall: ['더기어샵 북한산성점'] },
        links: [{ href: 'https://smartstore.naver.com/thegear/products/123?NaPm=abc', text: '아크테릭스 아톰 후디 남성 AJPFM09556 블랙' }],
      }),
    )!;
    expect(o.priceKrw).toBe(381000);
    expect(o.listPriceKrw).toBe(480000);
    expect(o.shippingKrw).toBe(0);
    expect(o.overseas).toBe(false);
    expect(o.taxIncluded).toBeNull();
    expect(o.mall).toBe('더기어샵 북한산성점');
    expect(o.url).toBe('https://smartstore.naver.com/thegear/products/123');
  });

  it('해외 판매처: 배송비·관부가세 별도를 읽는다', () => {
    const o = parseCard(card('[해외] 아크테릭스 아톰 후디 AJPFM09556\n412,000원\n배송비 39,000원\n관부가세 별도\n엘브라더스', { hints: { mall: ['엘브라더스'] } }))!;
    expect(o.priceKrw).toBe(412000);
    expect(o.shippingKrw).toBe(39000);
    expect(o.overseas).toBe(true);
    expect(o.taxIncluded).toBe(false);
  });

  it('취소선을 못 읽어도 할인율이 있으면 큰 값을 정가로 본다', () => {
    const o = parseCard(card('아톰 후디\n480,000원 381,000원 20%'))!;
    expect([o.priceKrw, o.listPriceKrw]).toEqual([381000, 480000]);
  });

  it('적립·쿠폰·할부 금액은 상품 가격이 아니다', () => {
    const o = parseCard(card('아톰 후디\n412,000원\n최대 12,360원 적립\n월 34,333원 (12개월)\n쿠폰 20,000원 할인'))!;
    expect(o.priceKrw).toBe(412000);
  });

  it('취소선 칸에 배송비가 섞여 와도 정가로 보지 않는다', () => {
    const o = parseCard(card('[해외] 아톰 후디\n412,000원\n배송비 39,000원', { del: ['배송비 39,000원'] }))!;
    expect([o.priceKrw, o.listPriceKrw, o.shippingKrw]).toEqual([412000, null, 39000]);
  });

  it('관부가세 포함가를 구분한다', () => {
    expect(parseCard(card('해외직구 아톰 후디\n520,000원\n관부가세 포함'))!.taxIncluded).toBe(true);
  });

  it('가격비교 묶음 카드는 판매처 한 곳의 가격이 아니다', () => {
    expect(parseCard(card('아톰 후디\n최저 381,000원\n판매처 23'))!.bundle).toBe(true);
  });

  it('가격이 없으면 버린다', () => {
    expect(parseCard(card('아톰 후디 리뷰 1,234'))).toBeNull();
  });

  it('판매처를 못 읽으면 스마트스토어 주소에서 가져온다', () => {
    const o = parseCard(card('아톰 후디\n412,000원', { links: [{ href: 'https://smartstore.naver.com/lbros/products/9', text: '아톰 후디 남성' }] }))!;
    expect(o.mall).toBe('lbros');
  });
});

describe('parseCard — 실제 네이버 카드 (2026-12-15 캡처)', () => {
  const real = card(
    '새 창에서 열림\n26FW 아크테릭스 세륨 후디 남성 구스다운 패딩 점퍼 Cerium Black 찜하기\n에어타구\n우수셀러\n새 창에서 열림\n해외26FW 아크테릭스 세륨 후디 남성 구스다운 패딩 점퍼 Cerium Black\n할인 전 판매가\n675,000원\n3%\n할인\n650,000\n원\n637,000\n원\n최대할인가\n상세보기\n배송비\n55,000원\n앱 전용\n3,000원\n쿠폰\n별점\n4.96\n리뷰\n\u00a0(257)',
    {
      del: ['할인 전 판매가\n675,000원'],
      hints: {
        mall: ['광고\n에어타구\n우수셀러\n새 창에서 열림', '광고', '에어타구'],
        title: ['해외26FW 아크테릭스 세륨 후디 남성 구스다운 패딩 점퍼 Cerium Black', '해외'],
      },
    },
  );

  it('판매가는 쿠폰 최대할인가가 아니라 표시 판매가', () => {
    const o = parseCard(real)!;
    expect([o.priceKrw, o.listPriceKrw, o.shippingKrw, o.overseas]).toEqual([650000, 675000, 55000, true]);
  });

  it('판매처·상품명에서 광고·우수셀러·해외 배지를 뗀다', () => {
    const o = parseCard(real)!;
    expect(o.mall).toBe('에어타구');
    expect(o.title).toBe('26FW 아크테릭스 세륨 후디 남성 구스다운 패딩 점퍼 Cerium Black');
  });

  it('카드 두 개가 하나로 잡히면 버린다', () => {
    expect(parseCard(card('A 상품 찜하기\n430,000원\nB 상품 찜하기\n480,000원'))).toBeNull();
  });

  it('캐나다 SKU 를 적은 판매처도 품번으로 붙인다', () => {
    expect(arcteryxModels('해외아크테릭스 아톰 후디 맨즈 등산재킷 Model X000009556')).toEqual([9556]);
  });
});

describe('shippingOf · canonicalUrl', () => {
  it('배송비 표기', () => {
    expect(shippingOf('배송비 무료')).toBe(0);
    expect(shippingOf('배송비\n39,000원')).toBe(39000);
    expect(shippingOf('배송비 3,000원')).toBe(3000);
    expect(shippingOf('오늘출발')).toBeNull();
  });
  it('광고 리다이렉트 주소는 버린다', () => {
    expect(canonicalUrl('https://adcr.naver.com/adcr?x=1')).toBe('');
    expect(canonicalUrl('https://brand.naver.com/arcteryx/products/55?n=1')).toBe('https://brand.naver.com/arcteryx/products/55');
  });
});

describe('offersFromNextData', () => {
  it('상품명·가격·판매처가 함께 있는 객체를 찾는다', () => {
    const nextData = JSON.stringify({ props: { pageProps: { list: [{ item: { productTitle: '캐나다구스 갈슨 베스트 2081M', price: '690000', mallName: '세레나마켓', overseaTp: '1', deliveryFee: 49000 } }] } } });
    const [o] = offersFromNextData({ page: 'p', capturedAt: at, nextData });
    expect(o).toMatchObject({ mall: '세레나마켓', priceKrw: 690000, overseas: true, shippingKrw: 49000, taxIncluded: false });
  });
  it('JSON 이 깨지면 빈 목록', () => {
    expect(offersFromNextData({ page: 'p', capturedAt: at, nextData: '{' })).toEqual([]);
  });
});

describe('matchOffer', () => {
  it('아크테릭스는 한국 품번으로 남녀를 가른다', () => {
    expect(arcteryxModels('아톰 후디 AJPFM09556')).toEqual([9556]);
    expect(arcteryxModels('AJNSMX6720 old')).toEqual([6720]);
    expect(arcteryxModels('AJPFW10546')).toEqual([10546]);
    const m = matchOffer(parseCard(card('아크테릭스 아톰 후디 여성 AJPFW09452\n400,000원'))!, idx)!;
    expect(m.product.slug).toBe('arcteryx-atom-hoody-women');
  });

  it('스타일 코드 + 브랜드 이름', () => {
    expect(styleCodes(GARSON)).toEqual(['2081M']);
    expect(styleCodes(TUMI)).toEqual(['142614']);
    expect(styleCodes(POLO)).toEqual([]); // 1594 는 너무 흔하다
    expect(matchOffer(parseCard(card('캐나다구스 갈슨 베스트 2081M 블랙\n690,000원'))!, idx)?.product.slug).toBe(GARSON.slug);
    expect(matchOffer(parseCard(card('투미 다이나믹 백팩 142614-1041\n500,000원'))!, idx)?.product.slug).toBe(TUMI.slug);
  });

  it('브랜드 이름이 없으면 코드가 맞아도 붙이지 않는다', () => {
    expect(matchOffer(parseCard(card('아무 가방 142614\n500,000원'))!, idx)).toBeNull();
  });

  it('이름만 같은 것은 붙이지 않는다', () => {
    expect(matchOffer(parseCard(card('아크테릭스 아톰 후디 남성\n400,000원'))!, idx)).toBeNull();
  });
});

describe('matchByName — 해외 판매처', () => {
  const SL_M: CatalogProduct = { id: 'p6', slug: 'arcteryx-atom-sl-hoody-men', brand: 'arcteryx', name: 'Atom SL Hoody', krRetailKrw: 430000, skus: ['X000009560-BLACK-M'] };
  const nidx = buildIndex([ATOM_M, ATOM_W, SL_M]);
  const name = (t: string) => matchByName(parseCard(card(`${t}\n450,000원\n배송비 50,000원`))!, nidx)?.product.slug ?? null;

  it('한글 이름 + 성별', () => {
    expect(name('[해외] 아크테릭스 아톰 후디 여성 자켓 보온 등산')).toBe('arcteryx-atom-hoody-women');
    expect(name('해외 아크테릭스 아톰 후디, 남성 사계절 보온 경량 바람막이 자켓')).toBe('arcteryx-atom-hoody-men');
    expect(name('해외 아크테릭스 아톰 후드 남성 점퍼 ATOM HOODY')).toBe('arcteryx-atom-hoody-men');
  });

  it('등급(SL)까지 맞는 쪽이 이긴다 — 아톰 SL 후디는 아톰 후디가 아니다', () => {
    expect(name('해외 26SS 아크테릭스 아톰 SL 후디 남성 경량 보온 자켓')).toBe('arcteryx-atom-sl-hoody-men');
    expect(name('해외 아크테릭스 아톰 LT 후디 남성 경량 보온 자켓')).toBeNull();
  });

  it('성별이 없거나 둘 다면 붙이지 않는다', () => {
    expect(name('해외 아크테릭스 아톰 후디 바람막이')).toBeNull();
    expect(name('해외 아크테릭스 바람막이 아톰 후디 남성 여성')).toBeNull();
    expect(genderOfText('Atom Hoody Men\'s')).toBe('men');
  });

  it('이름으로 붙인 경쟁가는 미리 체크하지 않고, 정발가에는 쓰지 않는다', () => {
    const offer = parseCard(card('[해외] 아크테릭스 아톰 후디 남성\n412,000원\n배송비 39,000원', { hints: { mall: ['엘브라더스'] } }))!;
    const m = matchByName(offer, nidx)!;
    expect(planCompetitors([{ offer, match: m }])[0].confident).toBe(false);
    expect(planRetail([{ offer: { ...offer, overseas: false }, match: m }])).toEqual([]);
  });
});

describe('planRetail · planCompetitors', () => {
  const matchedOf = (texts: [string, Partial<RawCard>?][]) =>
    texts.map(([t, e]) => {
      const offer = parseCard(card(t, e))!;
      return { offer, match: matchOffer(offer, idx)! };
    });

  it('국내 판매처 여럿이 댄 정가가 정발가', () => {
    const [row] = planRetail(
      matchedOf([
        ['AJPFW09452 아크테릭스\n430,000원\n344,000원 20%', { del: ['430,000원'], hints: { mall: ['A몰'] } }],
        ['AJPFW09452 아크테릭스\n430,000원', { hints: { mall: ['B몰'] } }],
        ['AJPFW09452 아크테릭스\n399,000원', { hints: { mall: ['C몰'] } }],
        ['[해외] AJPFW09452\n350,000원\n배송비 39,000원', { hints: { mall: ['D몰'] } }],
      ]),
    );
    expect(row).toMatchObject({ proposedKrw: 430000, agree: 2, sellers: 3, confident: true });
  });

  it('한 곳뿐이면 공식 판매처일 때만 확신한다', () => {
    const [a] = planRetail(matchedOf([['AJPFW09452\n430,000원', { hints: { mall: ['A몰'] } }]]));
    const [b] = planRetail(matchedOf([['AJPFW09452\n430,000원', { hints: { mall: ['아크테릭스 공식스토어'] } }]]));
    expect([a.confident, b.confident]).toEqual([false, true]);
  });

  it('경쟁가는 해외 판매처만, 배송비를 모르면 자동 반영하지 않는다', () => {
    const rows = planCompetitors(
      matchedOf([
        ['[해외] AJPFM09556\n412,000원\n배송비 39,000원', { hints: { mall: ['엘브라더스'] } }],
        ['[해외] AJPFM09556\n400,000원', { hints: { mall: ['X몰'] } }],
        ['AJPFM09556\n381,000원', { hints: { mall: ['국내몰'] } }],
      ]),
    );
    expect(rows.map((r) => [r.offer.mall, r.totalKrw, r.confident])).toEqual([
      ['엘브라더스', 451000, true],
      ['X몰', null, false],
    ]);
  });

  it('우리 스마트스토어는 경쟁가로 세지 않는다 — 우리 값보다 1% 싸게 내리기를 되풀이한다', () => {
    const rows = planCompetitors(
      matchedOf([
        ['[해외] AJPFM09556\n412,000원\n배송비 39,000원', { hints: { mall: ['엘브라더스'] } }],
        ['[해외] AJPFM09556\n300,000원\n배송비 19,000원', { hints: { mall: ['스마일리키'] } }],
      ]),
    );
    expect(rows.map((r) => r.offer.mall)).toEqual(['엘브라더스']);
  });
});

describe('검토표 CSV', () => {
  it('쓰고 다시 읽으면 같은 값 — 쉼표·따옴표·줄바꿈이 든 상품명도', () => {
    const offer = parseCard(card('[해외] 아크테릭스 "아톰" 후디, 남성 AJPFM09556\n412,000원\n배송비 39,000원', { hints: { mall: ['엘브라더스'] } }))!;
    offer.title = '아크테릭스 "아톰" 후디, 남성\n블랙';
    const comp = planCompetitors([{ offer, match: matchOffer(offer, idx)! }]);
    const csv = toCsv(reviewRows([], comp));
    expect(csv.startsWith('﻿')).toBe(true);
    const rows = parseCsv(decodeCsv(new TextEncoder().encode(csv)));
    expect(rows).toHaveLength(1);
    expect(rows[0]['판매처 상품명']).toBe('아크테릭스 "아톰" 후디, 남성\n블랙');
    const w = writesFromReview(rows);
    expect(w.competitors).toEqual([
      { slug: ATOM_M.slug, mall: '엘브라더스', title: '아크테릭스 "아톰" 후디, 남성\n블랙', url: '', priceKrw: 412000, shippingKrw: 39000, taxIncluded: false, checkedAt: '2026-12-15T12:00:00Z' },
    ]);
  });

  it('정발가가 지금 값과 같으면 반영 칸을 비운다', () => {
    const offer = parseCard(card('AJPFM09556\n480,000원', { hints: { mall: ['아크테릭스 공식'] } }))!;
    const [r] = reviewRows(planRetail([{ offer, match: matchOffer(offer, idx)! }]), []);
    expect(r.반영).toBe('');
  });

  it('반영 Y 만 쓰고, 못 쓰는 줄은 이유를 남긴다', () => {
    const text = [
      '종류,반영,상품,판매가,판매처,배송비,수집일',
      '정발가,Y,arcteryx-atom-hoody-women,"430,000",,,2026-12-15',
      '정발가,,arcteryx-atom-hoody-men,480000,,,',
      '경쟁가,y,arcteryx-atom-hoody-men,412000,엘브라더스,,2026-12-15',
      '경쟁가,Y,arcteryx-atom-hoody-men,412000,엘브라더스,0,2026-12-15',
    ].join('\r\n');
    const w = writesFromReview(parseCsv(text));
    expect(w.retail).toEqual([{ slug: 'arcteryx-atom-hoody-women', krRetailKrw: 430000 }]);
    expect(w.competitors.map((c) => c.shippingKrw)).toEqual([0]);
    expect(w.skipped).toEqual(['4행 arcteryx-atom-hoody-men: 배송비를 모릅니다 — 합계를 비교할 수 없습니다']);
  });

  it('엑셀이 CP949 로 저장해도 읽는다', () => {
    // "종류,반영,상품,판매가" 를 CP949 로
    const cp949 = new Uint8Array([0xc1, 0xbe, 0xb7, 0xf9, 0x2c, 0xb9, 0xdd, 0xbf, 0xb5, 0x2c, 0xbb, 0xf3, 0xc7, 0xb0, 0x2c, 0xc6, 0xc7, 0xb8, 0xc5, 0xb0, 0xa1]);
    expect(decodeCsv(cp949)).toBe('종류,반영,상품,판매가');
  });

  it('다른 파일이면 알려 준다', () => {
    expect(() => parseCsv('a,b\n1,2')).toThrow(/종류/);
  });
});

describe('offersFromCaptures', () => {
  it('같은 판매처·상품·가격은 하나로', () => {
    const c = card('[해외] AJPFM09556\n412,000원', { hints: { mall: ['엘브라더스'] } });
    const cap = { kind: 'ricky-market-capture' as const, version: 1 as const, savedAt: at, pages: [], cards: [c, { ...c, capturedAt: '2026-12-16T00:00:00Z' }] };
    const out = offersFromCaptures([cap]);
    expect(out).toHaveLength(1);
    expect(out[0].capturedAt).toBe('2026-12-16T00:00:00Z');
  });
});

describe('searchGroups — 검색 목록', () => {
  it('남녀 같은 이름은 한 번, 아크테릭스가 먼저, 괄호 설명은 뺀다', () => {
    const groups = searchGroups([
      { slug: 'arcteryx-atom-hoody-men', name: 'Atom Hoody', brand: 'arcteryx' },
      { slug: 'arcteryx-atom-hoody-women', name: 'Atom Hoody', brand: 'arcteryx' },
      { slug: 'arcteryx-beta-sl-jacket-outlet-men', name: 'Beta SL Jacket (아울렛)', brand: 'arcteryx' },
      { slug: 'tumi-dynamic-backpack', name: 'Dynamic Backpack', brand: 'tumi' },
      { slug: 'nobis-x', name: 'Kato', brand: 'nobis' },
    ]);
    expect(groups.map((g) => [g.brand, g.monthly])).toEqual([['arcteryx', true], ['tumi', true]]);
    expect(groups[0].links.map((l) => [l.query, l.slugs.length])).toEqual([
      ['아크테릭스 베타 SL 재킷', 1],
      ['아크테릭스 아톰 후디', 2],
    ]);
    expect(groups[0].links[1].url).toBe(naverSearchUrl('아크테릭스 아톰 후디'));
    expect(naverSearchUrl('a b')).toBe('https://search.shopping.naver.com/ns/search?query=a%20b');
  });
});

describe('analyze — 시세 화면 검토표', () => {
  const cap = (cards: RawCard[]) => ({ kind: 'ricky-market-capture' as const, version: 1 as const, savedAt: at, pages: [], cards });
  const catalog = [ATOM_M, ATOM_W, GARSON].map((p) => ({ ...p, ourTotalKrw: p === ATOM_M ? 422500 : null }));

  it('미리 체크: 품번 경쟁가 O · 이름 경쟁가 X · 최저 표시는 상품마다 하나 · 국내가 더 싼 것은 따로', () => {
    const plan = analyze(
      [
        cap([
          card('[해외] 아크테릭스 아톰 후디 남성 X000009556\n470,000원\n배송비 50,000원', { hints: { mall: ['에어타구'] } }),
          card('[해외] 아크테릭스 아톰 후디 남성 자켓\n439,900원\n배송비 40,000원', { hints: { mall: ['밀스몰'] } }),
          card('아크테릭스 남성 아톰 후디 AJPFM09556\n480,000원\n384,000원 20%', { del: ['480,000원'], hints: { mall: ['더기어샵'] } }),
          card('[아크테릭스][공식판매처] 아톰 후디 여성 AJQFW09452\n480,000원', { hints: { mall: ['아크테릭스'] } }),
        ]),
      ],
      catalog,
    );
    expect(plan.competitors.map((c) => [c.offer.mall, c.totalKrw, c.checked, c.cheapest])).toEqual([
      ['밀스몰', 479900, false, true],
      ['에어타구', 520000, true, false],
    ]);
    expect(plan.retail.map((r) => [r.product.slug, r.proposedKrw, r.checked])).toEqual([
      ['arcteryx-atom-hoody-men', 480000, false], // 지금 값과 같다
      ['arcteryx-atom-hoody-women', 480000, true], // 공식 판매처 · 비어 있던 값
    ]);
    expect(plan.cheaper.map((x) => [x.offer.mall, x.ours])).toEqual([['더기어샵', 422500]]);
  });
});

describe('offersFromApify — zen-studio/naver-shopping-scraper 결과', async () => {
  const { offersFromApify, isApifyNaverItems } = await import('./apify');
  const { analyzeOffers } = await import('./plan');
  // 실제 결과(run f7AVduk4E8g9kBJvW)에서 쓰는 필드만 줄였다
  const item = {
    nvMid: 90014188560,
    productName: '[아크테릭스][공식판매처] FW25 아톰 후디 남성 AJPFM09556',
    catalogName: '아크테릭스 남성 아톰 후디 AJPFM09556',
    mallName: '더기어샵 북한산성점',
    salePrice: 480000,
    discountedSalePrice: 384000,
    productDeliveryInfo: { baseFee: 0 },
    isOverseaProduct: false,
    isCustomsDutySeparate: false,
    productUrl: { pcUrl: 'https://smartstore.naver.com/main/products/12469677813' },
    productPageUrl: 'https://smartstore.naver.com/main/products/12469677813',
    keyword: '아크테릭스 아톰 후디',
    scrapedAt: at,
    catalogWinnerCandidates: [
      { mallName: '포쉬서울', url: { pcUrl: 'https://smartstore.naver.com/main/products/13643219653' }, salePrice: 374850, discountedSalePrice: 374850, deliveryFee: 0 },
    ],
  };

  it('할인가가 판매가, salePrice 가 정가다 · 최저가 후보도 한 줄', () => {
    expect(isApifyNaverItems([item])).toBe(true);
    expect(isApifyNaverItems({ kind: 'ricky-market-capture' })).toBe(false);
    const [o, w] = offersFromApify([item]);
    expect(o).toMatchObject({ mall: '더기어샵 북한산성점', priceKrw: 384000, listPriceKrw: 480000, shippingKrw: 0, overseas: false, taxIncluded: null });
    expect(o!.url).toBe('https://smartstore.naver.com/main/products/12469677813');
    expect(w).toMatchObject({ mall: '포쉬서울', priceKrw: 374850, listPriceKrw: null, shippingKrw: 0 });
  });

  it('해외 판매처: 관부가세 별도면 포함가가 아니다', () => {
    const [o] = offersFromApify([{ ...item, isOverseaProduct: true, isCustomsDutySeparate: true, productDeliveryInfo: { baseFee: 39000 }, catalogWinnerCandidates: [] }]);
    expect(o).toMatchObject({ overseas: true, taxIncluded: false, shippingKrw: 39000 });
  });

  it('품번으로 우리 상품에 붙는다', () => {
    const plan = analyzeOffers(offersFromApify([item]), [{ ...ATOM_M, ourTotalKrw: 500000 }, { ...ATOM_W, ourTotalKrw: null }]);
    expect(plan.matched).toBeGreaterThan(0);
    expect(plan.competitors.every((c) => c.product.id === 'p1')).toBe(true);
  });
});

describe('Apify sellers · 공식 판매처 (회계 재무 요청 2026-12-16)', async () => {
  const { offersFromApify } = await import('./apify');
  const { analyzeOffers } = await import('./plan');
  const bundle = {
    productName: '폴로 랄프 로렌 남성 바이스윙 재킷(MNPOOTW16020132250)',
    catalogName: null,
    mallName: '랄프로렌 코리아',
    officialCertifiedMallType: 'OFFICIAL_BRAND_MALL',
    isBrandStore: true,
    salePrice: 369000,
    discountedSalePrice: 369000,
    productDeliveryInfo: { baseFee: 0 },
    isOverseaProduct: false,
    keyword: '폴로 랄프로렌 바이 스윙 재킷 남성',
    scrapedAt: at,
    sellers: [
      { mallName: '랄프로렌 코리아', productName: '폴로 랄프 로렌 남성 바이스윙 재킷', price: 369000, listPrice: 369000, deliveryFee: 0, isOfficialMall: true, pcProductUrl: 'https://smartstore.naver.com/main/products/1' },
      { mallName: '롯데백화점', productName: '[롯데백화점] 폴로 랄프로렌 남성 바이스윙 재킷', price: 351000, listPrice: 369000, deliveryFee: 0, isOfficialMall: false, pcProductUrl: 'https://www.lotteon.com/p/product/LE1' },
    ],
  };

  it('sellers 를 판매처마다 한 줄로 풀고, 공식 표시를 옮긴다', () => {
    const offers = offersFromApify([bundle]);
    expect(offers.map((o) => [o.mall, o.priceKrw, o.listPriceKrw, o.official])).toEqual([
      ['랄프로렌 코리아', 369000, null, true],
      ['롯데백화점', 351000, 369000, false],
    ]);
  });

  it('해외 묶음의 판매처는 해외로, 상품명의 관부가세 포함을 읽는다', () => {
    const [, s] = offersFromApify([{ ...bundle, isOverseaProduct: true, officialCertifiedMallType: 'DEFAULT', isBrandStore: false,
      sellers: [{ mallName: '런던 빅토리아가든', productName: '알로 요가 아콜레이드 풀오버 U3031RG (관부가세포함)', price: 250000, listPrice: 250000, deliveryFee: 10000 }] }]);
    expect(s).toMatchObject({ overseas: true, taxIncluded: true, shippingKrw: 10000 });
  });

  it('공식 판매처는 이름으로도 찾되 미리 체크하지 않는다 (폴로 한국 품번은 캐나다 번호와 안 겹친다)', () => {
    const plan = analyzeOffers(offersFromApify([bundle]), [{ ...POLO, krRetailKrw: null, ourTotalKrw: null }]);
    expect(plan.retail).toHaveLength(1);
    expect(plan.retail[0]).toMatchObject({ proposedKrw: 369000, checked: false });
  });
});

describe('폴로 아동 이름 매칭 — 갈래 · & 표기 (본실행 130개 실측 2026-12-16)', async () => {
  const { kidsLineOfText, normName } = await import('./match');
  const { offersFromApify } = await import('./apify');
  const SHAWL_BABY: CatalogProduct = { id: 'k1', slug: 'polo-cable-knit-cotton-shawl-cardigan-kids-baby', brand: 'polo', name: 'Cable-Knit Cotton Shawl Cardigan', krRetailKrw: null, skus: ['710'], gender: 'kids' };
  const SKIRT_GIRL: CatalogProduct = { id: 'k2', slug: 'polo-cable-cotton-sweater-skirt-kids-girls', brand: 'polo', name: 'Cable Cotton Sweater & Skirt', krRetailKrw: null, skus: ['711'], gender: 'kids' };
  const kidsIdx = buildIndex([SHAWL_BABY, SKIRT_GIRL]);
  const official = (productName: string) =>
    offersFromApify([{ productName, mallName: '랄프로렌 코리아', officialCertifiedMallType: 'OFFICIAL_BRAND_MALL', salePrice: 219000, discountedSalePrice: 219000, isOverseaProduct: false, scrapedAt: at }])[0]!;

  it('갈래를 읽는다 — 베이비가 여아보다 먼저', () => {
    expect(kidsLineOfText('폴로 키즈 남아 8-18세 숄 카디건')).toBe('boys');
    expect(kidsLineOfText('폴로 키즈 여아 7-16세 미니 케이블 코튼 카디건')).toBe('girls');
    expect(kidsLineOfText('랄프 로렌 베이비 여아 폴로 베어 카디건')).toBe('baby');
    expect(kidsLineOfText('폴로 키즈 스웨터')).toBeNull();
  });

  it('갈래가 다르면 붙이지 않는다', () => {
    expect(matchByName(official('폴로 키즈 남아 8-18세 케이블 니트 코튼 숄 카디건(CWPOSWEY6820658410)'), kidsIdx)).toBeNull();
    expect(matchByName(official('랄프 로렌 베이비 케이블 니트 코튼 숄 카디건'), kidsIdx)?.product.id).toBe('k1');
  });

  it('아동 상품에 성인 목록을 붙이지 않는다 (본실행2 실측 — 크로프톤 후디 키즈 ≠ 남성 크로프톤)', () => {
    const CROFTON_K: CatalogProduct = { id: 'k3', slug: 'canada-goose-crofton-hoodie-kids', brand: 'canada-goose', name: 'Crofton Hoodie', krRetailKrw: null, skus: ['5460K'], gender: 'kids' };
    const idx = buildIndex([CROFTON_K]);
    const overseas = (productName: string) =>
      offersFromApify([{ productName, mallName: '세레나마켓', salePrice: 1048000, discountedSalePrice: 1048000, isOverseaProduct: true, scrapedAt: at }])[0]!;
    expect(matchByName(overseas('캐나다구스 크로프톤 남성 경량 패딩 자켓 Crofton Hoodie EnduraLuxe'), idx)).toBeNull();
    expect(matchByName(overseas('캐나다구스 크로프톤 후디 키즈 남아 Crofton Hoodie'), idx)?.product.id).toBe('k3');
  });

  it('& 와 앤 은 같은 말이다', () => {
    expect(normName('스웨터 & 스커트')).toBe(normName('스웨터 앤 스커트'));
    expect(matchByName(official('폴로 키즈 여아 2-6세 스트라이프 케이블 코튼 스웨터 앤 스커트(CWPO2STR2U20052250)'), kidsIdx)?.product.id).toBe('k2');
  });
});

describe('analyzeOffers — 같은 목록 중복 (본실행2-0 화면 오류 2026-12-16)', async () => {
  const { analyzeOffers } = await import('./plan');
  const { offersFromApify } = await import('./apify');
  it('같은 판매처의 같은 목록이 두 번 와도 한 줄이다', () => {
    const item = { productName: '아크테릭스 아톰 후디 여성 경량 보온자켓', mallName: '엘브라더스', salePrice: 438900, discountedSalePrice: 438900, isOverseaProduct: true, scrapedAt: at };
    const offers = offersFromApify([item, { ...item, productPageUrl: 'https://smartstore.naver.com/x/products/2' }]);
    expect(offers.length).toBe(2);
    const plan = analyzeOffers(offers, [{ ...ATOM_W, ourTotalKrw: null }] as any);
    expect(plan.competitors.length).toBe(1);
  });
});

describe('saneOffer — 반영 검사를 통과할 값만', () => {
  const base = {
    title: 'Beta AR Jacket', mall: 'x', priceKrw: 1_050_000, listPriceKrw: null, shippingKrw: 0, overseas: false,
    taxIncluded: false, bundle: false, url: 'https://a', page: 'p', capturedAt: '2026-12-16T00:00:00Z', text: '',
  };
  it('판매가가 1억 이상·정수 아님이면 줄을 버린다', async () => {
    const { saneOffer } = await import('./naver-capture');
    expect(saneOffer({ ...base, priceKrw: 10_500_001_133_800 })).toBeNull();
    expect(saneOffer({ ...base, priceKrw: 1_050_000.5 })).toBeNull();
  });
  it('정가·배송비만 이상하면 그 칸만 비운다', async () => {
    const { saneOffer } = await import('./naver-capture');
    const o = saneOffer({ ...base, listPriceKrw: 999_999_999_999, shippingKrw: -3000 })!;
    expect(o.priceKrw).toBe(1_050_000);
    expect(o.listPriceKrw).toBeNull();
    expect(o.shippingKrw).toBeNull();
  });
});

describe('가격 읽기 — 상품명 끝 숫자와 붙은 가격', () => {
  it('색상 코드 9061 뒤에 붙은 2,562,600원을 612,562,600원으로 읽지 않는다', async () => {
    const { offersFromCaptures } = await import('./naver-capture');
    const offers = offersFromCaptures([
      {
        version: 1,
        cards: [
          {
            page: 'https://search.shopping.naver.com/ns/search?query=x',
            capturedAt: '2026-12-16T00:00:00Z',
            text: '오렌다몰새 창에서 열림캐나다구스 익스페디션 파카 2051M 90612,562,600원무료배송',
            del: ['2,562,600원'],
            hints: { price: ['2,562,600원'], title: ['캐나다구스 익스페디션 파카 2051M 9061'] },
            links: [{ href: 'https://smartstore.naver.com/main/products/1', text: '캐나다구스 익스페디션 파카 2051M 9061' }],
            imgAlt: [],
          },
        ],
        pages: [],
      } as never,
    ]);
    expect(offers.map((o) => o.priceKrw)).toEqual([2_562_600]);
  });
});

describe('정발가 자동 체크 — 판매처 한 곳·리셀러 브랜드', () => {
  it('판매처 이름의 화면 꼬리표를 뗀다', async () => {
    const { mallName } = await import('./naver-capture');
    expect(mallName('광고부티크던새 창에서 열림')).toBe('부티크던');
    expect(mallName('TUTTO BENE우수셀러')).toBe('TUTTO BENE');
  });
  it('같은 판매처 두 줄은 「두 곳 일치」가 아니고, 공식 판매처 없는 브랜드는 미리 체크하지 않는다', async () => {
    const { planRetail } = await import('./match');
    const offer = (mall: string, priceKrw: number) => ({
      title: 't', mall, priceKrw, listPriceKrw: null, shippingKrw: 0, overseas: false, taxIncluded: false,
      bundle: false, url: 'u', page: 'p', capturedAt: '2026-12-16', text: '',
    });
    const product = (brand: string) => ({ id: brand, slug: brand, brand, name: 'n', gender: null, krRetailKrw: null, skus: [] });
    const m = (p: ReturnType<typeof product>) => ({ product: p, how: '코드' });
    const arc = product('arcteryx');
    expect(planRetail([{ offer: offer('A', 500_000), match: m(arc) }, { offer: offer('A', 500_000), match: m(arc) }])[0].confident).toBe(false);
    expect(planRetail([{ offer: offer('A', 500_000), match: m(arc) }, { offer: offer('B', 500_000), match: m(arc) }])[0].confident).toBe(true);
    const cg = product('canada-goose');
    expect(planRetail([{ offer: offer('A', 1_900_000), match: m(cg) }, { offer: offer('B', 1_900_000), match: m(cg) }])[0].confident).toBe(false);
  });
});

describe('폴로 이름 매칭 — 판매처 표기 차이 (2026-12-24 캡처)', () => {
  const p = (slug: string, name: string, gender: string): CatalogProduct => ({ id: slug, slug, brand: 'polo', name, krRetailKrw: null, skus: [], gender });
  const nidx = buildIndex([
    p('beaton-men', 'The Beaton Quilted Jacket', 'men'),
    p('biswing-men', 'Bi-Swing Jacket', 'men'),
    p('sweater-men', 'Cable-Knit Wool-Cashmere Sweater', 'men'),
    p('polo-shirt-women', 'Cable-Knit Polo Shirt', 'women'),
    p('polo-sweater-women', 'Cable-Knit Wool-Cashmere Polo Sweater', 'women'),
    p('vcard-kids-boys', 'Cable-Knit Cotton V-Neck Cardigan', 'kids'),
    p('sweater-kids-boys', 'Cable-Knit Cotton Sweater', 'kids'),
    p('sweater-kids-baby', 'Cable-Knit Cotton Sweater', 'kids'),
    p('minipolo-kids-girls', 'Mini-Cable Cotton Polo Sweater', 'kids'),
    p('hoodie-kids-girls', 'Fleece Full-Zip Hoodie', 'kids'),
    p('colden-kids-boys', 'The Colden Packable Quilted Jacket', 'kids'),
    p('colden-kids-baby', 'The Colden Packable Quilted Jacket', 'kids'),
    p('twin1-kids-girls', 'Mini-Cable Cotton Cardigan', 'kids'),
    p('twin2-kids-girls', 'Mini-Cable Cotton Cardigan', 'kids'),
  ]);
  const name = (t: string) => matchByName(parseCard(card(`해외 ${t}\n250,000원\n배송비 19,000원`, { hints: { title: [t] } }))!, nidx)?.product.slug ?? null;

  it.each([
    ['[백화점] 폴로 랄프로렌 남성 비튼 퀼팅 자켓 2컬러', 'beaton-men'],
    ['폴로 랄프로렌 남성 울 캐시미어 케이블 니트 스웨터 PARK AVE RED', 'sweater-men'],
    ['폴로 랄프로렌 빅 보이즈 케이블 니트 브이넥 코튼 가디건 4 컬러', 'vcard-kids-boys'],
    ['폴로 랄프로렌 보이즈 여성 콜든 패커블 퀼팅 경량 패딩 자켓', 'colden-kids-boys'],
    ['폴로 랄프로렌 베이비보이 콜든 패커블 퀼팅 자켓 남아 아기 경량 패딩', 'colden-kids-baby'],
    ['폴로 랄프로렌 26FW 여성 걸즈 플리스 풀집 후드집업 핑크', 'hoodie-kids-girls'],
    ['폴로 랄프로렌 키즈 여아 미니 케이블 코튼 폴로스웨터 반팔 (2T~6X)', 'minipolo-kids-girls'], // 우리 상품도 반팔인데 이름에는 없다
  ])('붙는다: %s', (t, slug) => expect(name(t)).toBe(slug));

  it.each([
    ['로렌랄프로렌 여성 케이블 니트 폴로 셔츠'], // 다른 브랜드
    ['아디다스 여성 케이블니트 폴로셔츠 카라 니트티 네이비'],
    ['폴로 랄프로렌 베이비 조끼 아기 니트 케이블 니트 코튼 스웨터 조끼'],
    ['폴로 랄프로렌 걸즈 걸스 케이블니트 코튼 스웨터 원피스'],
    ['폴로 랄프로렌 빅보이즈 폴로 베어 케이블 니트 코튼 스웨터 레드'],
    ['폴로 랄프로렌 보이즈 플리스 풀집 후디 주니어'], // 남아 ≠ 여아
    ['폴로꽈배기 여자 울 캐시미어 혼방 니트 긴팔 라운드넥 스웨터 5컬러'], // 브랜드의 폴로 ≠ 폴로 스웨터
    ['폴로 랄프로렌 케이블 니트 코튼 스웨터'], // 아동 표기 없음
    ['폴로 랄프로렌 남성 바이스윙 덕다운 필드 재킷 자켓 네이비'],
    ['폴로 랄프로렌 걸즈 미니 케이블 코튼 가디건'], // 우리 상품 둘의 이름이 같다
  ])('붙이지 않는다: %s', (t) => expect(name(t)).toBeNull());
});
