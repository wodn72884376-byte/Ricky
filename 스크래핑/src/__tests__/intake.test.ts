import { mkdtemp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  candidateUrls,
  genderDirOf,
  imageBaseOf,
  canadaGooseColourShots,
  discFromUrl,
  imageRenditions,
  looksTruncated,
  priceFileText,
  productFactsOf,
  stripDisc,
  targetFileName,
  VIEW_SUFFIXES,
} from '../details/intake.ts';

const CDN = 'https://images.arcteryx.com/details/1350x1710';

describe('genderDirOf', () => {
  it('캐나다구스 새 주소는 스타일 코드 접미 글자로 읽는다 — 주소에 성별 경로가 없다 (2026-11-09)', () => {
    const cg = (path: string) => genderDirOf(`https://www.canadagoose.com/en-ca/products/${path}?variant=1`);
    expect(cg('murray-parka-1741m')).toBe('남성');
    expect(cg('chilliwack-fleece-bomber-black-disc-7220mb')).toBe('남성');
    expect(cg('mystique-parka-3035w')).toBe('여성');
    expect(cg('louise-parka-black-disc-1720wb')).toBe('여성');
    // 끝에 숫자가 붙는 코드 (실측 2026-12-14)
    expect(cg('fallon-fleece-puffer-vest-1754w1')).toBe('여성');
    expect(cg('langford-wool-parka-2062m1')).toBe('남성');
    expect(cg('freestyle-vest-2836l')).toBe('여성');
    expect(cg('crofton-hoodie-5460k')).toBe('KIDS(2~7years)');
    expect(cg('youth-juniper-parka-4559y')).toBe('KIDS(6+years)');
    expect(genderDirOf('https://www.canadagoose.com/ca/en/pr/shelburne-parka-tonal-disc-3802WT.html')).toBe('여성');
  });
  it('캐나다구스가 아니면 접미 글자를 보지 않는다', () => {
    expect(genderDirOf('https://nobis.com/products/kato-1234m')).toBeNull();
  });
  it('URL 의 성별 경로를 폴더명으로 읽는다', () => {
    expect(genderDirOf('https://outlet.arcteryx.com/ca/en/shop/mens/beta-ar-jacket-9906')).toBe('남성');
    expect(genderDirOf('https://arcteryx.com/ca/en/shop/womens/atom-jacket-9855')).toBe('여성');
  });

  it('모르면 null 이다 — 이름으로 추측하지 않는다', () => {
    expect(genderDirOf('https://arcteryx.com/ca/en/shop/axios-10-backpack-0707')).toBeNull();
  });
  it('폴로 아동은 공식몰 분류(남아·여아·베이비)로 폴더를 고른다 — 상품명에 성별이 없다', () => {
    const RL = 'https://www.ralphlauren.ca';
    expect(genderDirOf(`${RL}/kids-boys/down-parka/100085589.html?cgid=kids-boys`, 'Down Parka')).toBe('KIDS(boys)');
    expect(genderDirOf(`${RL}/kids-girls/mini-cable-cotton-cardigan/658170.html?cgid=kids-girls`, 'Mini-Cable Cotton Cardigan')).toBe('KIDS(girls)');
    expect(genderDirOf(`${RL}/kids-baby/polo-bear-sweater/100093643.html?cgid=kids-baby`, 'Polo Bear Sweater')).toBe('KIDS(baby)');
    // 성인 폴로는 그대로
    expect(genderDirOf(`${RL}/men-clothing-sweaters/cable-knit-cotton-sweater/1.html`, 'Cable-Knit Cotton Sweater')).toBe('남성');
  });
});

describe('imageBaseOf', () => {
  it('아는 뷰 접미사를 떼어 낸다', () => {
    expect(imageBaseOf(`${CDN}/S26-X000009906-Beta-AR-Jacket-Stone-Red-Dk-Stone-Front-View.jpg`)).toEqual({
      base: `${CDN}/S26-X000009906-Beta-AR-Jacket-Stone-Red-Dk-Stone`,
      ext: '.jpg',
      known: true,
    });
  });

  it('접미사가 없으면 확장자만 뗀다', () => {
    expect(imageBaseOf(`${CDN}/F25-X000009910-Sabre-SV-Jacket-Black.jpg`)).toEqual({
      base: `${CDN}/F25-X000009910-Sabre-SV-Jacket-Black`,
      ext: '.jpg',
      known: false,
    });
  });
});

describe('candidateUrls', () => {
  it('뷰 접미사가 있으면 형제 뷰 전부를 후보로 삼는다', () => {
    const urls = candidateUrls(`${CDN}/S26-X000009906-Beta-AR-Jacket-Stone-Red-Dk-Stone-Front-View.jpg`);
    expect(urls).toHaveLength(VIEW_SUFFIXES.length);
    expect(urls[0]).toContain('-Front-View.jpg');
    expect(urls).toContain(`${CDN}/S26-X000009906-Beta-AR-Jacket-Stone-Red-Dk-Stone-Back-View.jpg`);
  });

  it('접미사가 없어도 형제 뷰를 붙여 본다 — 컷이 하나뿐이라는 뜻이 아니다', () => {
    const urls = candidateUrls(`${CDN}/F25-X000009910-Sabre-SV-Jacket-Black.jpg`);
    expect(urls[0]).toBe(`${CDN}/F25-X000009910-Sabre-SV-Jacket-Black.jpg`);
    expect(urls).toContain(`${CDN}/F25-X000009910-Sabre-SV-Jacket-Black-Hover.jpg`);
  });
});

describe('targetFileName', () => {
  /*
   * 실측: 아울렛 Alpha SV(X000009989)의 대표 이미지가 정가 상품 X000009899 의 컷이었다.
   * 파일명 SKU 로 재고를 붙이므로 그대로 두면 색상은 멀쩡한데 재고가 영영 안 붙는다.
   */
  it('CDN 파일명의 상품코드를 PDP 가 말한 코드로 바로잡는다', () => {
    expect(
      targetFileName(`${CDN}/S26-X000009899-Alpha-SV-Jacket-Mantis-Black-Front-View.jpg`, 'X000009989'),
    ).toBe('S26-X000009989-Alpha-SV-Jacket-Mantis-Black-Front-View.jpg');
  });

  it('코드를 모르면 CDN 이름을 그대로 둔다 — 지어내지 않는다', () => {
    expect(targetFileName(`${CDN}/S26-X000009899-Alpha-SV-Jacket-Mantis-Black-Hover.jpg`, null)).toBe(
      'S26-X000009899-Alpha-SV-Jacket-Mantis-Black-Hover.jpg',
    );
  });
});

describe('priceFileText', () => {
  it('색상 값이 모두 같으면 한 줄로 적는다', () => {
    const out = priceFileText([
      { label: 'Mars', cad: 630 },
      { label: 'Blaze', cad: 630 },
    ]);
    expect(out).toContain('630CAD');
    expect(out).not.toContain('Mars:');
  });

  it('색상마다 값이 다르면 색상별로 적는다', () => {
    const out = priceFileText([
      { label: 'Stone Red / Dk Stone', cad: 588 },
      { label: 'Olive Moss / Euphoria', cad: 420 },
    ]);
    expect(out).toContain('Stone Red / Dk Stone: 588CAD');
    expect(out).toContain('Olive Moss / Euphoria: 420CAD');
  });

  it('합치기면 값이 같아도 색상별로 적는다 — 기존 색상 값을 덮지 않기 위해서다', () => {
    const out = priceFileText([{ label: 'Stone Red', cad: 448 }], { perColour: true });
    expect(out).toContain('Stone Red: 448CAD');
  });

  it('이미 적힌 색상은 남긴다 — 손으로 고친 값이 조용히 사라지면 안 된다', () => {
    const out = priceFileText([{ label: 'Stone Red', cad: 448 }, { label: 'Vitality II', cad: 448 }], {
      perColour: true,
      existing: '# 머리말\nStone Red: 399CAD\n',
    });
    expect(out).toContain('Stone Red: 399CAD');
    expect(out).not.toContain('Stone Red: 448CAD');
    expect(out).toContain('Vitality II: 448CAD');
  });

  it('가격을 하나도 못 읽었으면 있던 파일을 그대로 둔다', () => {
    expect(priceFileText([{ label: 'Black', cad: null }], { existing: '448CAD\n' })).toBe('448CAD\n');
    expect(priceFileText([{ label: 'Black', cad: null }])).toBeNull();
  });
});

// ---------------------------------------------------------------------------

import { BRANDS, belongsToSite, siteHosts } from '../config/brands.ts';
import { brandFromUrl } from '../stock/import.ts';

describe('브랜드 호스트', () => {
  /*
   * 실측(2026-09-01): 아울렛 8건이 카탈로그에 있는데 재고 조회 대상이 0건이었다.
   * `startsWith(origin)` 으로 브랜드를 갈랐기 때문이다.
   */
  it('아크테릭스는 정가몰과 아울렛을 함께 담당한다', () => {
    expect(siteHosts(BRANDS.arcteryx.ca)).toEqual(['arcteryx.com', 'outlet.arcteryx.com']);
    expect(belongsToSite(BRANDS.arcteryx.ca, 'https://outlet.arcteryx.com/ca/en/shop/mens/sabre-sv-jacket-9910')).toBe(true);
    expect(brandFromUrl('https://outlet.arcteryx.com/ca/en/shop/mens/sabre-sv-jacket-9910')).toBe('arcteryx');
  });

  it('호스트가 정확히 같아야 한다 — 도메인이 겹친다고 넘겨주지 않는다', () => {
    expect(belongsToSite(BRANDS.arcteryx.ca, 'https://arcteryx.com.evil.example/x')).toBe(false);
    expect(belongsToSite(BRANDS.arcteryx.ca, 'not a url')).toBe(false);
    expect(brandFromUrl('https://example.com/x')).toBeNull();
  });
});


/*
 * 실측(2026-09-02, 캐나다구스): JSON-LD 의 name 이 중간에서 끊긴다.
 *   tonal-disc 페이지  "Canada Goose Shelburne Parka Black Disc (Women,"
 *   black-disc 페이지  "Canada Goose Shelburne Parka Black Disc (Women,"
 * 두 상품이 **같은 문자열**이라 그대로 쓰면 한 폴더로 합쳐진다 — 오류 없이 상품이 사라진다.
 */
describe('잘린 상품명', () => {
  const ld = (name: string) => [JSON.stringify({ '@type': 'Product', name })];

  it('괄호가 안 닫힌 이름은 버리고 문서 제목을 쓴다', () => {
    const facts = productFactsOf(
      ld('Canada Goose Shelburne Parka Black Disc (Women,'),
      'Shelburne Parka Tonal Disc | Canada Goose',
    );
    expect(facts.name).toBe('Shelburne Parka Tonal Disc');
  });

  it('두 상품이 서로 다른 폴더가 된다', () => {
    const a = productFactsOf(ld('Canada Goose Shelburne Parka Black Disc (Women,'), 'Shelburne Parka Tonal Disc | Canada Goose');
    const b = productFactsOf(ld('Canada Goose Shelburne Parka Black Disc (Women,'), 'Shelburne Parka Black Disc | Canada Goose');
    expect(a.name).not.toBe(b.name);
  });

  it('멀쩡한 이름은 그대로 쓴다 — 제목보다 JSON-LD 가 정확하다', () => {
    const facts = productFactsOf(ld('Alta Performance Shell Jacket'), 'Alta | Nobis');
    expect(facts.name).toBe('Alta Performance Shell Jacket');
  });

  it('괄호가 짝을 이루면 잘린 게 아니다', () => {
    expect(looksTruncated('Freestyle Vest (Women, Black)')).toBe(false);
    expect(looksTruncated('Freestyle Vest (Women,')).toBe(true);
    expect(looksTruncated('Search Backpack')).toBe(false);
  });
});

/*
 * TUMI 는 Scene7 을 쓴다. 갤러리에 걸린 주소는 480x583·32KB 라 상세에 못 쓰고,
 * 곁뷰는 200px 미만 썸네일이라 아예 걷히지 않는다 — 상품당 1장으로 끝났다.
 */
describe('Scene7 렌디션', () => {
  const S7 = 'https://tumi.scene7.com/is/image/Tumi/1619209641_main';

  it('원본 크기를 요구하고 비율을 깨는 값을 뗀다', () => {
    const [first] = imageRenditions(`${S7}?wid=480&hei=582&qlt=75&fmt=webp`);
    expect(first).toBe(`${S7}?wid=2000`);
  });

  it('_main 옆의 곁뷰를 함께 시도한다 — 없는 뷰는 403 이고 오류가 아니다', () => {
    const out = imageRenditions(`${S7}?wid=480`);
    expect(out).toHaveLength(7);
    expect(out[1]).toBe('https://tumi.scene7.com/is/image/Tumi/1619209641_alt1?wid=2000');
    expect(out[6]).toBe('https://tumi.scene7.com/is/image/Tumi/1619209641_alt6?wid=2000');
  });

  it('Scene7 이 아니면 손대지 않는다', () => {
    const u = 'https://images.canadagoose.com/image/upload/v1/product-image/3802WT_9394_a.jpg';
    expect(imageRenditions(u)).toEqual([u]);
  });
});


/*
 * 실측(캐나다구스): 갤러리 주소가 문서 기준 상대 경로라 그대로 절대주소를 만들면
 * 상품 페이지 밑으로 붙는다. 5건 전부 "이미지를 하나도 못 받았다" 로 끝났다.
 */
describe('캐나다구스 이미지 주소 바로잡기', () => {
  const WRONG =
    'https://www.canadagoose.com/ca/en/pr/q_auto/v1753385213/product-image/3802WT_9394_fsph.jpg';
  const RIGHT =
    'https://images.canadagoose.com/image/upload/q_auto/v1753385213/product-image/3802WT_9394_fsph.jpg';

  it('상품 페이지 밑에 붙은 주소를 이미지 CDN 으로 옮긴다', () => {
    expect(imageRenditions(WRONG)).toEqual([RIGHT]);
  });

  it('이미 올바른 주소는 그대로다', () => {
    expect(imageRenditions(RIGHT)).toEqual([RIGHT]);
  });

  it('파일 이름은 손대지 않는다 — 임포터가 여기서 SKU·색상·뷰를 읽는다', () => {
    expect(imageRenditions(WRONG)[0]!.endsWith('3802WT_9394_fsph.jpg')).toBe(true);
  });

  it('상품 이미지가 아닌 주소는 옮기지 않는다', () => {
    const nav = 'https://www.canadagoose.com/on/demandware.static/nav-sprite.svg';
    expect(imageRenditions(nav)).toEqual([nav]);
  });
});


/*
 * 이미지를 다시 받으면 1.jpg 부터 덮어쓴다. 이번에 덜 받으면 지난 회차의 뒷번호가
 * 그대로 남는다 — 실측: 자리표시를 거르게 고친 뒤에도 TUMI 폴더에 7.jpg (깨진 그림)가
 * 남아 상세 마지막 컷으로 들어갔다.
 */
describe('다시 받을 때 남는 파일', () => {
  it('우리가 붙인 번호 파일만 지우고 사람이 넣은 파일은 둔다', async () => {
    const { clearNumberedForTest } = await import('../details/intake.ts');
    const dir = await mkdtemp(join(tmpdir(), 'ricky-intake-'));
    await mkdir(dir, { recursive: true });
    for (const n of ['1.jpg', '7.jpg', '2.png', '실측-라벨.jpg', 'notes.txt']) {
      await writeFile(join(dir, n), 'x');
    }

    await clearNumberedForTest(dir);

    expect((await readdir(dir)).sort()).toEqual(['notes.txt', '실측-라벨.jpg']);
  });
});


/*
 * 실측(캐나다구스): JSON-LD 에 sku 가 없어 5건 전부 "코드 없음" 으로 들어갔고,
 * 임포터가 "재고 조회 대상에서 빠진다" 고 경고했다 — 상품은 올라가는데 재고가
 * 영영 안 붙는, 조용한 쪽의 사고다. 규칙은 어댑터가 이미 들고 있다.
 */
describe('주소에서 읽는 상품코드', () => {
  it('캐나다구스 주소 끝의 코드를 읽는다', async () => {
    const { BRANDS } = await import('../config/brands.ts');
    const read = BRANDS.canadagoose.ca.productCodeFromUrl!;
    expect(read('https://www.canadagoose.com/ca/en/pr/shelburne-parka-tonal-disc-3802WT.html')).toBe('3802WT');
    expect(read('https://www.canadagoose.com/ca/en/pr/mystique-parka-3035W.html')).toBe('3035W');
    expect(read('https://www.canadagoose.com/ca/en/pr/freestyle-vest-2836L.html')).toBe('2836L');
  });

  it('JSON-LD 에 코드가 있으면 그쪽이 이긴다 — 공식몰이 말한 값이 우선이다', () => {
    const facts = productFactsOf(
      [JSON.stringify({ '@type': 'Product', name: 'Search Backpack', sku: '01424801041' })],
      'Search Backpack | TUMI',
    );
    expect(facts.code).toBe('01424801041');
  });
});


/*
 * 캐나다구스는 같은 파카를 가슴 디스크만 바꿔 따로 판다. 상품 폴더를 따로 두면
 * 상품명이 같아 슬러그가 겹친다 — 실측: canada-goose-shelburne-parka-women 이
 * 카탈로그에 두 번 들어갔고, 둘 중 하나가 조용히 사라질 자리였다.
 */
describe('캐나다구스 디스크', () => {
  it('주소가 디스크를 말한다 — 말이 없으면 Classic 이다', () => {
    const pr = 'https://www.canadagoose.com/ca/en/pr';
    expect(discFromUrl(`${pr}/shelburne-parka-tonal-disc-3802WT.html`)).toBe('Tonal Disc');
    expect(discFromUrl(`${pr}/shelburne-parka-black-disc-3802WB.html`)).toBe('Black Disc');
    expect(discFromUrl(`${pr}/freestyle-vest-2836L.html`)).toBe('Classic Disc');
  });

  it('Shopify 주소는 디스크 말이 없으면 스타일 코드 꼬리로 읽는다', () => {
    const p = 'https://www.canadagoose.com/en-ca/products';
    expect(discFromUrl(`${p}/mystique-puffer-3044wt?variant=53273934528736`)).toBe('Tonal Disc');
    expect(discFromUrl(`${p}/murray-parka-black-disc-1741mb?variant=1`)).toBe('Black Disc');
    expect(discFromUrl(`${p}/simcoe-zip-up-fleece-jacket-white-disc-1101ww`)).toBe('White Disc');
    expect(discFromUrl(`${p}/murray-parka-1741m?variant=53274590150880`)).toBe('Classic Disc');
    expect(discFromUrl(`${p}/freestyle-vest-2836l?variant=1`)).toBe('Classic Disc');
    expect(discFromUrl(`${p}/kids-vanier-vest-4554k?variant=1`)).toBe('Classic Disc');
  });

  it('상품명에서 디스크를 떼면 두 SKU 가 같은 상품이 된다', () => {
    expect(stripDisc('Shelburne Parka Tonal Disc')).toBe('Shelburne Parka');
    expect(stripDisc('Shelburne Parka Black Disc')).toBe('Shelburne Parka');
    expect(stripDisc('Mystique Parka')).toBe('Mystique Parka');
  });

  it('상품명 안쪽의 말은 건드리지 않는다 — 끝에 붙은 표기만 뗀다', () => {
    expect(stripDisc('Freestyle Crew Vest')).toBe('Freestyle Crew Vest');
  });
});

describe('isFlatProductDir — 기존 상품 폴더 모양을 따른다', () => {
  it('색상 폴더가 바로 있으면 디스크 층 없는 상품이다 (Murray Parka/Military Tan)', async () => {
    const { mkdtemp, mkdir } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { isFlatProductDir } = await import('../details/intake.ts');
    const root = await mkdtemp(join(tmpdir(), 'flat-'));
    await mkdir(join(root, 'flat', 'Military Tan'), { recursive: true });
    await mkdir(join(root, 'disc', 'Classic Disc', 'Black'), { recursive: true });
    await mkdir(join(root, 'disc', 'Black Disc'), { recursive: true });
    await mkdir(join(root, 'spelled', 'Disk Classic'), { recursive: true });
    expect(await isFlatProductDir(join(root, 'flat'))).toBe(true);
    expect(await isFlatProductDir(join(root, 'disc'))).toBe(false);
    expect(await isFlatProductDir(join(root, 'spelled'))).toBe(false);
    expect(await isFlatProductDir(join(root, 'missing'))).toBe(false);
  });
});

describe('캐나다구스 Shopify — 한 주소에서 색상 전부', () => {
  const variant = (colour: string, no: string, size: string, id: number, stock: boolean) => ({
    '@type': 'Product',
    name: `Grandview Cropped Jacket - ${colour} ${no} / ${size}`,
    image: `https://www.canadagoose.com/cdn/shop/files/2266WT_${no}_on_front_01.jpg?v=1&width=1920`,
    offers: {
      '@type': 'Offer',
      availability: stock ? 'http://schema.org/InStock' : 'http://schema.org/OutOfStock',
      price: '1225.00',
      priceCurrency: 'CAD',
      url: `https://www.canadagoose.com/en-ca/products/grandview-cropped-jacket-tonal-disc-2266wt?variant=${id}`,
    },
  });
  const ld = [
    JSON.stringify({
      '@type': 'ProductGroup',
      hasVariant: [
        variant('Carmine Red', '9839', 'XS', 1, true),
        variant('Burnt Vermillion', '9601', 'XS', 2, false),
        variant('Burnt Vermillion', '9601', 'S', 3, true),
        variant('Sold Out', '9000', 'XS', 4, false),
      ],
    }),
  ];
  const page = [
    {
      colour: 'Burnt Vermillion',
      images: [
        'https://www.canadagoose.com/cdn/shop/files/2266WT_9601_on_front_01.jpg?v=1794557145&width=1280',
        'https://www.canadagoose.com/cdn/shop/files/2266WT_9601_on_back_01.jpg?v=1794557144&width=1280',
        'https://www.canadagoose.com/cdn/shop/files/legal_guarantee_en.png',
      ],
    },
  ];

  it('재고 있는 색상마다 한 벌 — 품절뿐인 색상은 뺀다', () => {
    const shots = canadaGooseColourShots(ld, '2266WT', page);
    expect(shots.map((s) => s.colour)).toEqual(['Carmine Red', 'Burnt Vermillion']);
  });

  it('다른 색상의 사진은 열린 색상 파일명에서 번호만 바꾼다', () => {
    const red = canadaGooseColourShots(ld, '2266WT', page).find((s) => s.colour === 'Carmine Red')!;
    expect(red.images.map((u) => u.split('/').pop())).toEqual([
      '2266WT_9839_on_front_01.jpg?width=1280',
      '2266WT_9839_on_back_01.jpg?width=1280',
    ]);
    expect(red.images.some((u) => u.includes('legal_guarantee'))).toBe(false);
  });

  it('색상마다 그 색상의 재고 있는 주소를 쓴다', () => {
    const shots = canadaGooseColourShots(ld, '2266WT', page);
    expect(shots.find((s) => s.colour === 'Burnt Vermillion')!.url).toMatch(/variant=3$/);
    expect(shots.find((s) => s.colour === 'Carmine Red')!.url).toMatch(/variant=1$/);
  });
});
