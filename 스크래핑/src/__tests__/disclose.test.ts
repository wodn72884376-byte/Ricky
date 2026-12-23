import { describe, expect, it } from 'vitest';
import { readDisclosure } from '../details/disclose.ts';
import { mergeRounds, sectionsFromHtml } from '../details/collect.ts';

const S = (h: string, t: string) => ({ h, t });

describe('readDisclosure', () => {
  it('제목으로 소재와 취급주의를 가른다', () => {
    const d = readDisclosure([
      S('Materials', 'Shell: 100% nylon. Lining: 100% polyester.'),
      S('Care', 'Machine wash cold. Tumble dry low.'),
    ]);
    expect(d.material).toBe('Shell: 100% nylon. Lining: 100% polyester.');
    expect(d.care).toBe('Machine wash cold. Tumble dry low.');
  });

  it('한국어 표기도 읽는다', () => {
    const d = readDisclosure([S('소재', '겉감 나일론 100%'), S('취급 시 주의사항', '드라이클리닝')]);
    expect(d.material).toBe('겉감 나일론 100%');
    expect(d.care).toBe('드라이클리닝');
  });

  it('원산지는 본문 어디에 있어도 찾는다 — 대개 소재 문단 끝에 붙는다', () => {
    const d = readDisclosure([S('Materials', 'Recycled nylon. Made in Vietnam.')]);
    expect(d.origin).toBe('Vietnam');
  });

  it('나라 뒤 군더더기를 자른다', () => {
    const d = readDisclosure([S('Details', 'Made in Canada with imported fabric')]);
    expect(d.origin).toBe('Canada');
  });

  /*
   * 브랜드가 자기 페이지에 적어 둔 값이지 실물 라벨이 아니다. CKFTA 관세 판정이
   * 여기 걸리므로(규칙 5) 쓰는 쪽이 원문을 함께 보고 판단할 수 있어야 한다.
   */
  it('원문을 함께 남긴다 — 실물 라벨 확인 전이라는 걸 알 수 있게', () => {
    const d = readDisclosure([S('Materials', 'Made in Vietnam.')]);
    expect(d.originText).toContain('Made in Vietnam');
  });

  it('없으면 지어내지 않는다', () => {
    const d = readDisclosure([S('Shipping', 'Free returns within 30 days')]);
    expect(d).toMatchObject({ material: null, care: null, origin: null });
  });

  it('나라처럼 보이지 않는 짧은 값은 버린다', () => {
    expect(readDisclosure([S('x', 'Made in CA')]).origin).toBeNull();
  });

  it('첫 번째 값이 이긴다 — 페이지 아래쪽 추천 상품의 소재를 덮어쓰지 않는다', () => {
    const d = readDisclosure([S('Material', '100% nylon'), S('Material', '100% polyester')]);
    expect(d.material).toBe('100% nylon');
  });
});

describe('사이즈 표기', () => {
  /*
   * 실측: 캐나다구스 화면은 2XL·3XL 로 쓰고 JSON-LD 는 XXL·XXXL 로 쓴다.
   * 맞추지 않으면 화면에서 읽은 값이 다른 줄로 들어가고, 화면이 재고 있다고 한
   * 사이즈가 품절로 남는다.
   */
  it('수집기가 2XL 을 XXL 로 맞춘다', async () => {
    const { collectorSource } = await import('../stock/bookmarklet.ts');
    const src = collectorSource();
    expect(src).toContain('function normSize(x)');
    const normSize = new Function(`${/function normSize[\s\S]*?\n  }/.exec(src)![0]}; return normSize;`)();
    expect(normSize('2XL')).toBe('XXL');
    expect(normSize('3XL')).toBe('XXXL');
    expect(normSize('XL')).toBe('XL');
    expect(normSize('M')).toBe('M');
  });

  it('사이즈 정규식이 2XL·3XL 을 받는다 — 안 받으면 그 버튼이 통째로 빠진다', async () => {
    const { collectorSource } = await import('../stock/bookmarklet.ts');
    expect(collectorSource()).toContain('[2-4]XL');
  });

  it('취소선이 자식에 걸려도 품절로 읽는다', async () => {
    const { collectorSource } = await import('../stock/bookmarklet.ts');
    const src = collectorSource();
    expect(src).toContain('querySelectorAll');
    expect(src).toContain('line-through');
  });

  it('스와치가 선택을 안 알려주면 화면 문구에서 색상을 읽는다', async () => {
    const { collectorSource } = await import('../stock/bookmarklet.ts');
    expect(collectorSource()).toMatch(/colou\?r\|색상/);
  });
});


/*
 * 실측 사고: 캐나다구스 8페이지를 북마클릿으로 걷었는데 고시 항목이 한 건도 안 들어왔다.
 * 슬러그는 **확장만** 붙여 준다 — 확장은 카탈로그 대상을 열어서 무슨 상품인지 알지만,
 * 사람이 누르는 단건 북마클릿은 지금 페이지를 읽을 뿐이라 모른다.
 * 그래서 확장이 못 여는 브랜드(= 북마클릿으로만 받는 브랜드)의 고시 항목이 통째로 버려졌다.
 */
describe('단건 북마클릿 캡처의 고시 항목', () => {
  const URL = 'https://www.canadagoose.com/ca/en/pr/mystique-parka-3035W.html';
  const sections = [{ h: 'Materials & Care', t: '나일론 100%' }];

  it('주소로 상품을 찾아 준다', async () => {
    const { sectionsBySlug } = await import('../details/collect.ts');
    const capture = { v: 2, url: URL, title: '', jsonld: [], sections } as never;
    const found = sectionsBySlug(capture, (u) =>
      u === URL ? 'canada-goose-mystique-parka-women' : null,
    );
    expect([...found.keys()]).toEqual(['canada-goose-mystique-parka-women']);
  });

  it('주소를 못 찾으면 버린다 — 엉뚱한 상품에 붙이지 않는다', async () => {
    const { sectionsBySlug } = await import('../details/collect.ts');
    const capture = { v: 2, url: URL, title: '', jsonld: [], sections } as never;
    expect(sectionsBySlug(capture, () => null).size).toBe(0);
  });

  it('확장이 붙여 준 슬러그가 있으면 그것이 이긴다', async () => {
    const { sectionsBySlug } = await import('../details/collect.ts');
    const capture = {
      v: 2,
      url: 'chrome-extension://ricky',
      title: '',
      jsonld: [],
      batch: [{ url: URL, slug: '확장이-정한-슬러그', title: '', jsonld: [], sections }],
    } as never;
    expect([...sectionsBySlug(capture, () => '주소로-찾은-슬러그').keys()]).toEqual([
      '확장이-정한-슬러그',
    ]);
  });
});


/*
 * 실측(TUMI): 소재가 "Primary Material / Ballistic Nylon" 로 적혀 있는데
 * 제목을 `^material` 로만 잠가 둬서 못 읽었다. 40개 구획을 다 걷어 놓고 0건이었다.
 */
describe('한정어가 붙은 소재 제목', () => {
  it('Primary Material 을 소재로 읽는다', async () => {
    const { readDisclosure } = await import('../details/disclose.ts');
    expect(readDisclosure([{ h: 'Primary Material', t: 'Ballistic Nylon' }]).material).toBe(
      'Ballistic Nylon',
    );
  });

  it('Recycled Materials 는 소재가 아니다 — 다른 것을 말하는 제목이다', async () => {
    const { readDisclosure } = await import('../details/disclose.ts');
    const out = readDisclosure([
      { h: 'Recycled Materials', t: 'The following components incorporate recycled materials' },
    ]);
    expect(out.material).toBeNull();
  });

  it('앞의 것이 이긴다 — Primary Material 이 Recycled Materials 보다 먼저다', async () => {
    const { readDisclosure } = await import('../details/disclose.ts');
    const out = readDisclosure([
      { h: 'Primary Material', t: 'Ballistic Nylon' },
      { h: 'Material', t: '다른 값' },
    ]);
    expect(out.material).toBe('Ballistic Nylon');
  });
});


/*
 * 접힌 아코디언의 "본문"은 옆 항목 제목들이다. 수집기에서도 막지만 이미 받아 둔
 * 캡처에는 남아 있고, 그게 최신이면 그대로 이긴다 — 없는 것보다 틀린 것이 나쁘다.
 */
describe('제목을 본문으로 오인한 값', () => {
  const CG = [
    { h: 'Materials & Care', t: 'Size & Fit Shipping & Returns Product Warranty' },
    { h: 'Size & Fit', t: 'Shipping & Returns Product Warranty' },
    { h: 'Shipping & Returns', t: 'Product Warranty' },
    { h: 'Product Warranty', t: 'Packaging' },
  ];

  it('옆 제목들로 채워진 본문은 소재로 쓰지 않는다', async () => {
    const { readDisclosure } = await import('../details/disclose.ts');
    expect(readDisclosure(CG).material).toBeNull();
  });

  it('진짜 본문은 그대로 읽는다', async () => {
    const { readDisclosure } = await import('../details/disclose.ts');
    const out = readDisclosure([
      ...CG,
      { h: 'Material', t: 'Recycled Organic Arctic Tech® 85% 폴리에스터' },
    ]);
    expect(out.material).toBe('Recycled Organic Arctic Tech® 85% 폴리에스터');
  });

  it('제목 하나만 겹치는 것은 본문으로 본다 — 지나치게 버리지 않는다', async () => {
    const { isHeadingList } = await import('../details/disclose.ts');
    expect(isHeadingList('Ballistic Nylon', [{ h: 'Ballistic Nylon', t: '' }])).toBe(false);
  });
});

describe('readDisclosure — 광고 문구와 붙은 본문 (실측 2026-10)', () => {
  /*
   * 룰루레몬 베스트: "Fabric" 제목 아래 광고 문구가 먼저 나오고, 진짜 혼용률은 아래
   * "Materials & Care" 에 소재와 관리가 **한 덩어리로** 붙어 있었다. 예전 규칙은
   * 광고 문구를 소재로 저장했다 — 법정 고시 칸에 광고가 들어갈 뻔했다.
   */
  const VEST = [
    S('Fabric', 'Strategic fabric placement for mobility and thermal comfort'),
    S(
      'Materials & Care',
      'Hem Band: 78% Polyamide, 22% ElastaneBody: 100% NylonLining: 52% Polyester (recycled), 48% ElastomultiesterPocket: 86% Polyester (recycled), 14% Lycra Elastane Machine Wash Cold GentleDo Not BleachLay Flat To DryDo Not IronWash Separately',
    ),
  ];

  it('광고 문구는 소재가 아니다 — 혼용률이 있는 구획이 이긴다', () => {
    expect(readDisclosure(VEST).material).not.toContain('Strategic');
  });

  it('붙어 온 소재와 관리를 가르고, 부위마다 끊는다', () => {
    const d = readDisclosure(VEST);
    expect(d.material).toBe(
      'Hem Band: 78% Polyamide, 22% Elastane / Body: 100% Nylon / Lining: 52% Polyester (recycled), 48% Elastomultiester / Pocket: 86% Polyester (recycled), 14% Lycra Elastane',
    );
    expect(d.care).toBe('Machine Wash Cold Gentle, Do Not Bleach, Lay Flat To Dry, Do Not Iron, Wash Separately');
  });

  it('관리 문구 뒤 홍보 문장은 자른다 — 헤어클립', () => {
    const d = readDisclosure([
      S(
        'Materials & Care',
        'All: 70% Recycled Polymethyl Methacrylate, 30% Polymethyl Methacrylate Wipe Clean With Damp Cloth This product contains recycled polymethyl methacrylate (PMMA) made from repurposed plastic waste',
      ),
    ]);
    expect(d.material).toBe('All: 70% Recycled Polymethyl Methacrylate, 30% Polymethyl Methacrylate');
    expect(d.care).toBe('Wipe Clean With Damp Cloth');
  });

  it('관리 동사가 없으면 취급주의가 아니다', () => {
    expect(readDisclosure([S('Care', 'We care about our planet')]).care).toBeNull();
  });

  it('메뉴의 "Made in Canada" 는 원산지가 아니다 — 컬렉션 링크다', () => {
    // 실측(캐나다구스 Shopify): Featured ▸ Fall/Winter Collection Made in Canada Bestsellers
    const d = readDisclosure([S('Featured', 'Fall/Winter Collection Made in Canada Bestsellers Polar Bear International')]);
    expect(d.origin).toBeNull();
  });

  it('나라 이름이 아니면 원산지가 아니다', () => {
    expect(readDisclosure([S('Details', 'Made in our own workshop')]).origin).toBeNull();
  });
});

describe('readDisclosure — 실제 캡처로 돌려 보고 나온 것 (2026-10)', () => {
  it('CSS 의 width: 100% 는 혼용률이 아니다', () => {
    // 랄프로렌 옛 캡처: 메뉴 구획에 섞인 스타일시트가 소재로 저장됐다
    const d = readDisclosure([
      S('Our Brands', 'Our Brands @media screen and (min-width: 768px) { .rlc-flyout { width: 100%; background-image: url(x) } }'),
    ]);
    expect(d.material).toBeNull();
  });

  it('섬유 이름이 여럿 붙은 뒤의 부위 경계를 맞춘다', () => {
    const d = readDisclosure([
      S('Materials & Care', 'Front Mesh Panel: 82% Polyester, 18% Xtra Life Lycra ElastaneBack Panel: 100% Nylon (recycled)'),
    ]);
    expect(d.material).toBe('Front Mesh Panel: 82% Polyester, 18% Xtra Life Lycra Elastane / Back Panel: 100% Nylon (recycled)');
  });

  it('"Do Not Dry Clean" 은 한 문구다', () => {
    const d = readDisclosure([S('Care', 'Machine Wash ColdDo Not IronDo Not Dry CleanWash Separately')]);
    expect(d.care).toBe('Machine Wash Cold, Do Not Iron, Do Not Dry Clean, Wash Separately');
  });
});

describe('서버가 받은 페이지 — 노비스(Shopify)', () => {
  it('머리말·메뉴를 걷고 혼용률·관리 문장만 구획으로 만든다', () => {
    const html = `<header><nav><li>Shop 100% Cotton Tees</li></nav></header>
      <details><summary>DESIGN OVERVIEW</summary><ul>
        <li>100% Polyester Crosshatch shell</li><li>Seam seal construction</li><li>Machine washable</li>
        <li>Designed in Canada, imported</li></ul></details>
      <footer><p>Machine wash our gift cards? No.</p></footer>`;
    const sections = sectionsFromHtml(html);
    expect(sections.map((x) => x.t)).toEqual(['100% Polyester Crosshatch shell', 'Machine washable']);
    const d = readDisclosure(sections);
    expect(d.material).toBe('100% Polyester Crosshatch shell');
    expect(d.care).toBe('Machine washable');
    // "Designed in Canada, imported" 는 원산지가 아니다 — 나라를 말하지 않는다
    expect(d.origin).toBeNull();
  });

  it('소개 문단 속 관리 문구만 꺼낸다 — 문단 전체가 취급주의가 되지 않게', () => {
    // 실측(노비스 Ronin): 문단 전체가 취급주의로 저장됐다
    const d = readDisclosure([
      S('(혼용률·관리)', 'Built with utility in mind, The Ronin features magnetic pockets. Additionally, this parka is machine washable for easy care.'),
    ]);
    expect(d.care).toBe('machine washable');
  });
});

describe('mergeRounds — 여러 회차의 판독 합치기', () => {
  const R = (material: string | null, care: string | null) => ({ material, care, origin: null, originText: null });

  it('나중 회차가 빈손이어도 앞에서 읽은 값을 지우지 않는다', () => {
    // 확장은 고시가 찬 상품의 구획을 다시 걷지 않는다 — 나중 캡처일수록 빈손이 많다
    expect(mergeRounds([R('100% nylon', 'Dry clean'), R(null, null)])).toMatchObject({
      material: '100% nylon',
      care: 'Dry clean',
    });
  });

  it('항목마다 가장 나중 값이 이긴다', () => {
    expect(mergeRounds([R('100% nylon', 'Dry clean'), R('90% wool, 10% cashmere', null)])).toMatchObject({
      material: '90% wool, 10% cashmere',
      care: 'Dry clean',
    });
  });
});

describe('readDisclosure — 폴로 상세 목록 (2026-11-15 실측, 625234)', () => {
  const list = [
    'Regular Fit: wider at the chest while still maintaining a modern silhouette.',
    'Size medium has a 26.75" body length (front and back), a 17.75" shoulder, a 41.5" chest, and a 25.5" sleeve length.',
    'Rib-knit mockneck. Quarter-zip placket with a suede zipper pull.',
    'Long sleeves with rib-knit cuffs.',
    'Rib-knit hem.',
    'Signature embroidered Pony at the left chest.',
    '90% wool, 10% cashmere.',
    'Hand wash. Imported.',
    'Model is 6\'1" (185 cm) and wears a size medium.',
  ];

  it('목록 전체가 아니라 혼용률 줄만 소재다. "Imported" 는 원산지가 아니다', () => {
    const d = readDisclosure([
      S('(혼용률·관리)', list.join(' ')),
      S('(상세) Details', list.join('\n')),
    ]);
    expect(d.material).toBe('90% wool, 10% cashmere');
    expect(d.care).toBe('Hand wash.');
    expect(d.origin).toBeNull();
  });

  it('홍보 문장 속 혼용률은 잡지 않는다', () => {
    const d = readDisclosure([
      S('Materials', "Designed to protect you in nature's most extreme conditions and cold climates, Arctic Tech® is an iconic heritage textile crafted from a blend of 84% polyester and 16% cotton. Containing cotton, a natural fibre, the fabric will develop a patina and build character over time."),
      S('Exterior', '84% Recycled polyester, 16% Organic cotton'),
    ]);
    expect(d.material).toBe('84% Recycled polyester, 16% Organic cotton');
  });
});

describe('readDisclosure — 2026-11-15 실측 보강', () => {
  it('상세 서랍의 MADE IN CANADA 도 원산지다', () => {
    const d = readDisclosure([
      S('(상세) Details', 'Removable down-filled hood\nReinforced elbows for durability\n-30°C & BELOW | TEI 5\nMADE IN CANADA'),
      S('Materials', '84% Recycled polyester, 16% Organic cotton'),
    ]);
    expect(d.origin?.toLowerCase()).toBe('canada');
  });

  it('상세 서랍이라도 나라가 아니면 원산지가 아니다 — Made in Europe', () => {
    const d = readDisclosure([S('(상세) Details', 'Rib-knit cuffs\nMADE IN EUROPE')]);
    expect(d.origin).toBeNull();
  });

  it('마침표 뒤 공백이 지워진 관리 문장을 가른다', () => {
    const d = readDisclosure([
      S('(혼용률·관리)', 'Signature embroidered Pony at the left chest.100% cotton.Machine washable or dry clean.Imported.Model is 5\'10" (178 cm) and wears a size small.'),
    ]);
    expect(d.care).toBe('Machine washable or dry clean.');
  });
});

describe('roundsBySlug — 같은 상품의 색상 페이지가 여럿', () => {
  it('앞 페이지의 원산지가 마지막 페이지에 덮이지 않는다', async () => {
    const { roundsBySlug, mergeRounds } = await import('../details/collect.ts');
    const capture = {
      url: 'x',
      title: 'x',
      jsonld: [],
      batch: [
        { url: 'a', slug: 'kids', title: '', jsonld: [], sections: [S('(원산지)', 'made in canada'), S('Exterior', '84% Recycled polyester, 16% Organic cotton')] },
        { url: 'b', slug: 'kids', title: '', jsonld: [], sections: [S('Exterior', '84% Recycled polyester, 16% Organic cotton')] },
      ],
    } as unknown as Parameters<typeof roundsBySlug>[0];
    const pages = roundsBySlug(capture).get('kids')!;
    expect(pages).toHaveLength(2);
    expect(mergeRounds(pages.map(readDisclosure)).origin?.toLowerCase()).toBe('canada');
  });
});

describe('지역만 적힌 원산지 (캐나다구스 MADE IN EUROPE, 2026-11-16)', () => {
  it('나라 코드로는 안 넣고 지역으로 남긴다', () => {
    const d = readDisclosure([
      { h: '(혼용률·관리)', t: '100% Extrafine baby merino wool' },
      { h: '(원산지)', t: 'made in europe' },
    ]);
    expect(d.origin).toBeNull();
    expect(d.region).toBe('Europe');
  });

  it('나라가 적혀 있으면 지역은 버린다', () => {
    const d = readDisclosure([
      { h: '(혼용률·관리)', t: '100% Wool' },
      { h: '(원산지)', t: 'Made in Italy' },
    ]);
    expect(d.origin).toBe('Italy');
    expect(d.region).toBeNull();
  });
});

/*
 * 실제 캡처에서 옮긴 세 사례 (2026-12-23). 부위가 여럿인 소재와 항목이 여럿인 취급을
 * 첫 줄 하나만 남기고 버리던 것을 고쳤다 — 고시 표는 전부를 적어야 한다.
 */
describe('부위·항목이 여럿인 소재와 취급 (2026-12-23)', () => {
  it('캐나다구스: 겉감과 충전재를 둘 다, 취급은 첫 문장(뒤집어서)부터', () => {
    const d = readDisclosure([
      S('(혼용률·관리)', '750 Fill Power Responsibly Sourced Down, 90% Down, 10% Feathers'),
      S('(혼용률·관리)', '100% Recycled polyamide'),
      S(
        '(혼용률·관리)',
        'Turn garment inside out. Machine wash cold (30°C) gentle cycle. Do not bleach. Tumble dry low. Do not iron. Do not dry clean.',
      ),
      // 포장 안내의 "100% recycled paper" 는 소재가 아니다
      S(
        '(혼용률·관리)',
        'Your Canada Goose order is packed in our signature black gift box, perfect for gift-giving. To ensure safe transit, your order is protected by an outer reusable corrugate delivery box made from 100% recycled paper.',
      ),
    ]);
    expect(d.material).toBe('100% Recycled polyamide / 충전재: 750 Fill Power Responsibly Sourced Down, 90% Down, 10% Feathers');
    expect(d.care).toBe(
      'Turn garment inside out. Machine wash cold (30°C) gentle cycle. Do not bleach. Tumble dry low. Do not iron. Do not dry clean.',
    );
  });

  it('룰루레몬: 붙어 버린 Materials & Care 에서 부위 전부와 세탁 항목 전부', () => {
    const d = readDisclosure([
      S('(혼용률·관리)', 'Body: 100% Nylon'),
      S('(혼용률·관리)', 'Lining: 52% Polyester (recycled), 48% Elastomultiester'),
      S('(혼용률·관리)', 'Hem Band: 78% Polyamide, 22% Elastane'),
      S('(혼용률·관리)', 'Machine Wash Cold Gentle'),
      S(
        'Materials & Care',
        'Body: 100% NylonLining: 52% Polyester (recycled), 48% ElastomultiesterHem Band: 78% Polyamide, 22% Elastane Machine Wash Cold GentleDo Not BleachLay Flat To DryDo Not IronDo Not Dry CleanWash Separately',
      ),
    ]);
    expect(d.material).toBe(
      'Body: 100% Nylon / Lining: 52% Polyester (recycled), 48% Elastomultiester / Hem Band: 78% Polyamide, 22% Elastane',
    );
    expect(d.care).toBe(
      'Machine Wash Cold Gentle, Do Not Bleach, Lay Flat To Dry, Do Not Iron, Do Not Dry Clean, Wash Separately',
    );
  });

  it('폴로: 취급이 상세 목록 한 줄에만 있어도 읽는다', () => {
    const d = readDisclosure([
      S('(혼용률·관리)', 'Shell and fill: 100% polyester. Lining: 100% nylon. Collar and cuffs: 100% cotton.'),
      S(
        '(상세) Details',
        'Double vent with snapped closures. Fully lined and filled.\nShell and fill: 100% polyester. Lining: 100% nylon. Collar and cuffs: 100% cotton.\nMachine washable. Imported.\nStyle Number: 625555',
      ),
    ]);
    expect(d.material).toBe('Shell and fill: 100% polyester. Lining: 100% nylon. Collar and cuffs: 100% cotton.');
    expect(d.care).toBe('Machine washable');
    expect(d.origin).toBeNull(); // "Imported." 는 원산지가 아니다
  });

  it('"100% of the …" 홍보 문장은 소재가 아니다', () => {
    const d = readDisclosure([
      S('(혼용률·관리)', '100% Polyester'),
      S('(혼용률·관리)', '100% of the polyester in this product is recycled.'),
    ]);
    expect(d.material).toBe('100% Polyester');
  });
});

describe('취급 문장 중복 (2026-12-23)', () => {
  it('같은 문장이 두 번 와도 한 번만 적는다', () => {
    const d = readDisclosure([S('(혼용률·관리)', '100% cotton.'), S('(혼용률·관리)', 'Machine washable. Machine washable.')]);
    expect(d.care).toBe('Machine washable.');
  });
});

describe('룰루레몬 다운·UV 표기 섞인 관리 목록 (2026-12-23)', () => {
  it('세탁 항목 9개 목록과 "100% of our down" 안내 문장이 붙어 와도 전부 읽는다', () => {
    const d = readDisclosure([
      S('(혼용률·관리)', 'Body: 100% Polyester (recycled)'),
      S(
        'Materials & Care',
        'Body: 100% Polyester (recycled)Filling: 80% White Goose Down, 20% White Goose FeatherLining: 100% Polyester Machine Wash ColdDo Not BleachTumble Dry LowDo Not IronDo Not Dry CleanContains Non-Textile Parts of Animal OriginTumble Dry Low With Clean Tennis BallsWash Inside Out With Zipper Fully ClosedWash With Like Colors 100% of our down is certified to the Responsible Down Standard (RDS) by IDFL (TE-00036202)',
      ),
    ]);
    expect(d.care).toBe(
      'Machine Wash Cold, Do Not Bleach, Tumble Dry Low, Do Not Iron, Do Not Dry Clean, Tumble Dry Low With Clean Tennis Balls, Wash Inside Out With Zipper Fully Closed, Wash With Like Colors',
    );
  });

  it('UV 인증 표기는 관리 항목이 아니다', () => {
    const d = readDisclosure([
      S(
        'Materials & Care',
        'Body: 80% Polyester (recycled), 20% ElastanePockets: 100% Polyester (recycled) Machine Wash ColdDo Not BleachTumble Dry LowDo Not IronDo Not Dry CleanEurope - UV ProtectionWash With Like Colors 100% of the polyester in this product is recycled (excluding trims)',
      ),
    ]);
    expect(d.care).toBe('Machine Wash Cold, Do Not Bleach, Tumble Dry Low, Do Not Iron, Do Not Dry Clean, Wash With Like Colors');
  });
});

describe('알로 FABRICATION 목록이 한 덩어리로 올 때 (2026-12-23)', () => {
  it('앞의 원단 설명은 떼고 혼용률과 세탁만 남긴다', () => {
    const d = readDisclosure([
      S(
        '(혼용률·관리)',
        'French terry that’s smooth on outside and fleecy on the inside 65% Cotton, 35% Polyester Machine wash separately on cold, gentle cycle. Tumble dry low, gentle cycle.',
      ),
    ]);
    expect(d.material).toBe('65% Cotton, 35% Polyester');
    expect(d.care).toBe('Machine wash separately on cold, gentle cycle. Tumble dry low, gentle cycle.');
  });

  it('숫자로 시작하는 충전재 줄은 설명으로 보지 않는다', () => {
    const d = readDisclosure([
      S('(혼용률·관리)', '750 Fill Power Responsibly Sourced Down, 90% Down, 10% Feathers'),
      S('(혼용률·관리)', '100% Recycled polyamide'),
    ]);
    expect(d.material).toBe('100% Recycled polyamide / 충전재: 750 Fill Power Responsibly Sourced Down, 90% Down, 10% Feathers');
  });
});
