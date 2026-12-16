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
    expect(groups.map((g) => [g.brand, g.monthly])).toEqual([['arcteryx', true], ['tumi', false]]);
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
