import { describe, expect, it } from 'vitest';

import type { IntakeResult } from '../details/intake.ts';
import { intakeMode, processIntakeQueue, type IntakeRequest, type QueueDeps } from '../details/queue.ts';

const result = (url: string, files = 2): IntakeResult => ({
  url, dir: '아크테릭스/남성/X', productName: 'X', productCode: null,
  colours: [{ label: 'Black', cad: 100, files: Array.from({ length: files }, (_, i) => `${i}.jpg`) }], skipped: [],
});

function fakeDeps(queued: IntakeRequest[], waiting: IntakeRequest[] = [], over: Partial<QueueDeps> = {}) {
  const calls: string[] = [];
  const drops: string[] = [];
  const deps: QueueDeps = {
    list: async (s) => (s === 'queued' ? queued : waiting),
    set: async (id, status, msg) => void calls.push(`set ${id} ${status} ${msg}`),
    done: async (id) => void calls.push(`done ${id}`),
    intakeServer: async (url) => result(url),
    intakeCaptures: async () => [],
    addToWishlist: async (urls) => void calls.push(`wish ${urls.join(',')}`),
    dropFromWishlist: async (urls) => void drops.push(...urls),
    recordUrls: async (rs) => void calls.push(`record ${rs.length}`),
    rebuild: async () => (calls.push('rebuild'), true),
    known: () => [],
    alreadyRegistered: async (id, slug) => void calls.push(`known ${id} ${slug}`),
    log: () => {},
    ...over,
  };
  return { deps, calls, drops };
}

describe('intakeMode — 브랜드마다 받는 길이 다르다', () => {
  it('서버·확장·북마클릿·미지원', () => {
    expect(intakeMode('https://outlet.arcteryx.com/ca/en/shop/mens/sabre-sv-jacket-9910')).toBe('server');
    expect(intakeMode('https://nobis.com/products/alta')).toBe('server');
    expect(intakeMode('https://www.canadagoose.com/ca/en/crofton-hoodie-2226M.html')).toBe('extension');
    expect(intakeMode('https://www.tumi.ca/en/search-backpack.html')).toBe('bookmarklet');
    expect(intakeMode('https://ca.coach.com/en/products/teri/CCU00.html')).toBe('server');
    expect(intakeMode('https://shop.lululemon.com/en-ca/p/x/_/prod1')).toBe('extension');
    expect(intakeMode('https://www.ralphlauren.ca/men-clothing-sweaters/x/100066198.html')).toBe('extension');
    expect(intakeMode('https://ca.tommy.com/en/x')).toBe('unsupported');
    expect(intakeMode('https://example.com/a')).toBe('unsupported');
  });
});

describe('processIntakeQueue', () => {
  it('서버 브랜드는 바로 받아 카탈로그·DB 를 한 번 다시 만들고 연결한다', async () => {
    const { deps, calls } = fakeDeps([
      { id: 'a', url: 'https://outlet.arcteryx.com/ca/en/shop/mens/a-1', gender: null },
      { id: 'b', url: 'https://nobis.com/products/b', gender: 'men' },
    ]);
    const r = await processIntakeQueue(deps, { afterCollection: false });
    expect(r).toEqual({ done: 2, failed: 0, waiting: 0 });
    expect(calls).toEqual(['record 2', 'rebuild', 'done a', 'done b']);
  });

  it('확장 브랜드는 신규상품 목록에 넣고 기다린다 — 아직 아무것도 다시 만들지 않는다', async () => {
    const { deps, calls } = fakeDeps([{ id: 'c', url: 'https://www.canadagoose.com/ca/en/x-1.html', gender: null }]);
    const r = await processIntakeQueue(deps, { afterCollection: false });
    expect(r.waiting).toBe(1);
    expect(calls).toEqual([expect.stringMatching(/^set c waiting /), 'wish https://www.canadagoose.com/ca/en/x-1.html']);
  });

  it('수집 뒤에는 기다리던 건을 캡처에서 찾아 등록한다 — 못 찾은 건은 계속 기다린다', async () => {
    const waiting = [
      { id: 'c', url: 'https://www.canadagoose.com/ca/en/x-1.html', gender: null },
      { id: 'd', url: 'https://www.canadagoose.com/ca/en/y-2.html', gender: null },
    ] as IntakeRequest[];
    const { deps, calls } = fakeDeps([], waiting, {
      intakeCaptures: async () => [result('https://www.canadagoose.com/ca/en/x-1.html?color=1')],
    });
    const r = await processIntakeQueue(deps, { afterCollection: true });
    expect(r.done).toBe(1);
    expect(calls).toEqual(['record 1', 'rebuild', 'done c']);
  });

  it('캡처는 받았는데 등록에 실패한 건은 사유와 함께 실패로 둔다 — 대기로 남기지 않는다', async () => {
    const waiting = [
      { id: 'h', url: 'https://www.canadagoose.com/en-ca/products/murray-parka-1741m?variant=1', gender: null },
      { id: 'i', url: 'https://www.canadagoose.com/en-ca/products/never-captured-1234m?variant=2', gender: null },
    ] as IntakeRequest[];
    const { deps, calls } = fakeDeps([], waiting, {
      intakeCaptures: async () => [{ ...result('https://www.canadagoose.com/en-ca/products/murray-parka-1741m?variant=9'), error: '성별을 읽지 못했다' }],
    });
    const r = await processIntakeQueue(deps, { afterCollection: true });
    expect(r).toEqual({ done: 0, failed: 1, waiting: 0 });
    expect(calls).toEqual(['set h failed 받아 왔지만 등록하지 못했습니다: 성별을 읽지 못했다']);
  });

  it('지원하지 않는 브랜드·받기 실패는 이유를 적어 실패로 둔다', async () => {
    const { deps, calls } = fakeDeps(
      [
        { id: 'e', url: 'https://ca.tommy.com/en/x', gender: null },
        { id: 'f', url: 'https://outlet.arcteryx.com/ca/en/shop/mens/z-9', gender: null },
      ],
      [],
      { intakeServer: async (url) => ({ ...result(url), error: '상품 데이터를 얻지 못했다' }) },
    );
    const r = await processIntakeQueue(deps, { afterCollection: false });
    expect(r).toEqual({ done: 0, failed: 2, waiting: 0 });
    expect(calls).toEqual([
      'set e failed 이 브랜드는 아직 URL 등록을 지원하지 않습니다.',
      'set f failed 상품 데이터를 얻지 못했다',
    ]);
  });

  it('카탈로그·DB 반영이 실패하면 받아 온 건을 실패로 적는다 — 등록됐다고 하지 않는다', async () => {
    const { deps, calls } = fakeDeps([{ id: 'g', url: 'https://nobis.com/products/g', gender: null }], [], { rebuild: async () => false });
    const r = await processIntakeQueue(deps, { afterCollection: false });
    expect(r.done).toBe(0);
    expect(calls.at(-1)).toMatch(/^set g failed 받아 왔지만/);
  });
});

describe('코치·폴로·룰루레몬 폴더 규칙', async () => {
  const { coachColourFolder, coachViewUrls, imageRenditions, genderDirOf } = await import('../details/intake.ts');

  it('코치 색상 폴더는 하드웨어,색상 — 파서가 하드웨어를 뗀다', () => {
    expect(coachColourFolder('Brass/Maple')).toBe('Brass,Maple');
    expect(coachColourFolder('Silver/Black/White')).toBe('Silver,Black,White');
  });

  it('코치 대표 컷에서 뷰 주소를 만든다 — 1000px webp', () => {
    const v = coachViewUrls('https://coach.scene7.com/is/image/Coach/ccu00_b4mpl_a0');
    expect(v[0]).toEqual({ url: 'https://coach.scene7.com/is/image/Coach/ccu00_b4mpl_a0?fmt=webp&wid=1000', file: 'ccu00_b4mpl_a0.webp' });
    expect(v.map((x) => x.file)).toContain('ccu00_b4mpl_a99.webp');
  });

  it('룰루레몬은 크기 옵션을 떼고, 폴로는 4:5 로 받는다', () => {
    expect(imageRenditions('https://images.lululemon.com/is/image/lululemon/LW9FM3S_077005_1?size=750,750')).toEqual([
      'https://images.lululemon.com/is/image/lululemon/LW9FM3S_077005_1',
    ]);
    expect(imageRenditions('https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-AI710979114003_alternate1?$rl_4x5_pdp$')).toEqual([
      'https://dtcralphlauren.scene7.com/is/image/PoloGSI/s7-AI710979114003_alternate1?wid=1613&hei=2016&fit=crop,1',
    ]);
  });

  it('폴로 주소의 /men-clothing-… 에서 성별을 읽는다', () => {
    expect(genderDirOf('https://www.ralphlauren.ca/men-clothing-sweaters/x/1.html')).toBe('남성');
    expect(genderDirOf('https://www.ralphlauren.ca/women-clothing-sweaters/x/1.html')).toBe('여성');
  });
});

describe('ProductGroup 가격 — 옵션에 있는 가격도 읽는다', async () => {
  const { productFactsOf } = await import('../details/intake.ts');
  it('그룹에 offers 가 없으면 hasVariant 의 CAD 가격을 쓴다', () => {
    const group = JSON.stringify({
      '@type': 'ProductGroup', name: 'Cable-Knit Cotton Cardigan', productGroupID: '100066198',
      hasVariant: [{ '@type': 'Product', offers: { '@type': 'Offer', price: 228, priceCurrency: 'CAD' } }],
    });
    expect(productFactsOf([group], '')).toMatchObject({ name: 'Cable-Knit Cotton Cardigan', cad: 228, code: '100066198' });
  });
  it('CAD 가 아닌 가격은 쓰지 않는다', () => {
    const group = JSON.stringify({ '@type': 'ProductGroup', name: 'X', hasVariant: [{ offers: { price: 100, priceCurrency: 'USD' } }] });
    expect(productFactsOf([group], '').cad).toBeNull();
  });
});

describe('이미 등록된 상품 — 다시 받지 않는다', () => {
  const polo = {
    slug: 'polo-cable-knit-cotton-full-zip-sweater-men',
    brandSlug: 'polo',
    name: 'Cable-Knit Cotton Full-Zip Sweater',
    gender: 'men',
    officialUrl: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-full-zip-sweater/634135.html',
    variants: [{ sku: '634135-FAWN-GREY-HEATHER', color: 'Fawn Grey Heather' }],
  };
  const cg = {
    slug: 'canada-goose-garson-vest-men',
    brandSlug: 'canada-goose',
    name: 'Garson Vest',
    gender: 'men',
    officialUrl: 'https://www.canadagoose.com/en-ca/products/garson-vest-black-disc-2081mb?variant=1',
    variants: [{ sku: '2081MB-BLACK', color: 'Black' }],
  };

  it('같은 코드면 주소가 달라도 받지 않고 그 상품에 연결한다 — 검색 결과 주소', async () => {
    const { deps, calls } = fakeDeps(
      [{ id: 'r1', url: 'https://www.ralphlauren.ca/men/other-slug/634135.html#lang=en_CA&q=x', gender: null }],
      [],
      { known: () => [polo] },
    );
    const r = await processIntakeQueue(deps, { afterCollection: false });
    expect(calls).toEqual([`known r1 ${polo.slug}`]);
    expect(r).toEqual({ done: 0, failed: 0, waiting: 0 });
  });

  it('주소가 색상을 고르면 같은 코드라도 받는다 — 새 색상일 수 있다', async () => {
    const { deps, calls } = fakeDeps(
      [{ id: 'r2', url: 'https://www.canadagoose.com/en-ca/products/garson-vest-2081m?variant=999', gender: null }],
      [],
      { known: () => [cg] },
    );
    await processIntakeQueue(deps, { afterCollection: false });
    expect(calls.some((c) => c.startsWith('known'))).toBe(false);
    expect(calls.some((c) => c.startsWith('wish'))).toBe(true);
  });
});

describe('Murray Parka — 새 주소로 다시 요청한 기존 상품 (2026-11-11 실측)', () => {
  const murray = {
    slug: 'canada-goose-murray-parka-men',
    brandSlug: 'canada-goose',
    name: 'Murray Parka',
    gender: 'men',
    officialUrl: 'https://www.canadagoose.com/ca/en/pr/murray-parka-1741M.html?Color=9061',
    variants: [
      { sku: '1741M-BLACK', color: 'Black' },
      { sku: '1741M-MILITARY-TAN', color: 'Military Tan' },
    ],
  };
  const url = 'https://www.canadagoose.com/en-ca/products/murray-parka-1741m?variant=53274590347488';

  it('받아 온 색상이 전부 이미 있던 것이면 실패가 아니라 "이미 등록된 상품" 이다', async () => {
    const { deps, calls } = fakeDeps([], [{ id: 'w1', url, gender: null }], {
      known: () => [murray],
      intakeCaptures: async () => [
        {
          url, dir: '캐나다구스/남성/Murray Parka', productName: 'Murray Parka', productCode: '1741M',
          colours: [{ label: 'Military Tan', cad: 1695, files: ['a.jpg'] }],
          skipped: ['Military Tan: 이미 사진이 있는 색상이라 다시 받지 않았다'],
        },
      ],
    });
    await processIntakeQueue(deps, { afterCollection: true });
    expect(calls).toEqual([`known w1 ${murray.slug}`]);
  });

  it('새 색상을 받았으면 코드로 찾은 상품에 연결한다 — 주소로는 못 찾는다', async () => {
    const linked: string[] = [];
    const { deps } = fakeDeps([], [{ id: 'w2', url, gender: null }], {
      known: () => [murray],
      intakeCaptures: async () => [
        {
          url, dir: '캐나다구스/남성/Murray Parka', productName: 'Murray Parka', productCode: '1741M',
          colours: [{ label: 'Nocturne', cad: 1695, files: ['n.jpg'] }], skipped: [],
        },
      ],
      done: async (id, _u, slug) => void linked.push(`${id} ${slug}`),
    });
    await processIntakeQueue(deps, { afterCollection: true });
    expect(linked).toEqual([`w2 ${murray.slug}`]);
  });
});

describe('끝난 요청은 신규상품 목록에서 뺀다 (2026-11-15 실측)', () => {
  const polo = {
    slug: 'polo-cable-knit-wool-cashmere-sweater-men',
    brandSlug: 'polo',
    name: 'Cable-Knit Wool-Cashmere Sweater',
    gender: 'men',
    officialUrl: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-sweater/100066187.html',
    variants: [{ sku: '100066187-NAVY', color: 'Navy' }],
  };
  const waitingUrl = 'https://www.ralphlauren.ca/men-clothing/cable-knit-wool-cashmere-sweater/100066187.html?cgid=men-clothing';

  it('기다리던 요청이 그 사이 등록된 상품이면 수집을 기다리지 않고 연결한다 — 수집 직후가 아니어도', async () => {
    const { deps, calls, drops } = fakeDeps([], [{ id: 'p1', url: waitingUrl, gender: null }], { known: () => [polo] });
    await processIntakeQueue(deps, { afterCollection: false });
    expect(calls).toEqual([`known p1 ${polo.slug}`]);
    expect(drops).toEqual([waitingUrl]);
  });

  it('아직 새 상품인 대기 요청은 그대로 둔다 — 목록에서도 빼지 않는다', async () => {
    const url = 'https://shop.lululemon.com/en-ca/p/flannel-jacket/fzed06nf3n?color=79451';
    const { deps, calls, drops } = fakeDeps([], [{ id: 'l1', url, gender: null }], { known: () => [polo] });
    await processIntakeQueue(deps, { afterCollection: false });
    expect(calls).toEqual([]);
    expect(drops).toEqual([]);
  });

  it('캡처에서 등록된 건·실패한 건 모두 목록에서 빠진다', async () => {
    const ok = 'https://www.canadagoose.com/ca/en/x-1.html';
    const bad = 'https://www.canadagoose.com/ca/en/y-2.html';
    const { deps, drops } = fakeDeps([], [
      { id: 'c', url: ok, gender: null },
      { id: 'd', url: bad, gender: null },
    ], {
      intakeCaptures: async () => [result(ok), { ...result(bad), error: '성별을 읽지 못했다' }],
    });
    await processIntakeQueue(deps, { afterCollection: true });
    expect(drops.sort()).toEqual([ok, bad].sort());
  });
});
