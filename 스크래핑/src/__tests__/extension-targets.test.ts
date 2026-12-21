/**
 * 확장이 회차마다 targets.json 을 읽는가 — 관리자 화면에서 등록한 상품이
 * 크롬에서 확장을 다시 불러오지 않아도 다음 회차에 열리는지.
 *
 * (실제 크롬에서 압축해제 확장이 디스크의 바뀐 파일을 바로 읽는 것은 2026-10-09 에
 * Playwright Chromium 으로 따로 확인했다: 1 → 2.)
 */
import { describe, expect, it } from 'vitest';
import { AUTH_WALL_SOURCE } from '../extract/authwall.ts';
import { BACKGROUND_SOURCE } from '../extension/background.ts';
import { mergeCatalog } from '../stock/products.ts';
import { CATALOG } from '@app/lib/catalog.generated.ts';

const BAKED = 'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html';
const FRESH = 'https://www.canadagoose.com/en-ca/products/new-parka-9999m';
const OTHER_SITE = 'https://www.newbrand.com/p/thing';

function harness(opts: { targetsJson?: unknown; deny?: string[]; store?: Record<string, unknown> }) {
  const store: Record<string, unknown> = { ...opts.store };
  const opened: string[] = [];
  const saved: Array<{ targetsFp: string }> = [];
  const chrome = {
    runtime: {
      getURL: (p: string) => `chrome-extension://ricky/${p}`,
      onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener() {} },
    },
    alarms: { onAlarm: { addListener() {} }, create() {}, clear: async () => true },
    windows: { getAll: async () => [{ id: 1, focused: true }], get: async () => ({ id: 1 }), create: async () => ({ id: 2 }), remove: async () => {} },
    permissions: { contains: async (o: { origins: string[] }) => !(opts.deny ?? []).some((d) => o.origins[0]!.startsWith(d)) },
    storage: {
      local: {
        get: async (k: string) => ({ [k]: store[k] }),
        set: async (o: Record<string, unknown>) => { Object.assign(store, o); },
        remove: async () => {},
      },
    },
    downloads: {
      download: async (o: { url: string }) => {
        saved.push(JSON.parse(decodeURIComponent(o.url.split(',').slice(1).join(','))));
        return 1;
      },
      search: async () => [],
    },
    tabs: {
      create: async (o: { url: string }) => { opened.push(o.url); return { id: 7 }; },
      get: async () => ({ id: 7, url: opened.at(-1) }),
      remove: async () => {},
      onUpdated: { addListener() {}, removeListener() {} },
    },
    scripting: { executeScript: async () => { throw new Error('시험: 읽지 않는다'); } },
  };
  const fetchStub = async (u: string) => {
    if (u === 'chrome-extension://ricky/targets.json') {
      if (opts.targetsJson === undefined) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => opts.targetsJson };
    }
    return { status: 404, ok: false, text: async () => '' }; // robots.txt 없음
  };
  const src = BACKGROUND_SOURCE.replace('const RENDER_MS = 7000;', 'const RENDER_MS = 1;').replace('const GAP_MS = 4000;', 'const GAP_MS = 1;')
    // 사이트별 간격(룰루레몬 45초)도 시험에선 줄인다 — 순서만 본다
    .replace('minGapMs: 45000', 'minGapMs: 1');
  const runOnce = new Function(
    'chrome', 'fetch',
    `${AUTH_WALL_SOURCE}\nconst TARGETS=[{url:${JSON.stringify(BAKED)},slug:'langford'}];const CAPTURE_VERSION=2;const TARGETS_FP='baked';const CODE_FP='c';\n${src}\nreturn runOnce;`,
  )(chrome, fetchStub) as (why: string) => Promise<void>;
  return { runOnce, opened, saved };
}

describe('확장 — 대상 목록은 targets.json 에서 매 회차 읽는다', () => {
  it('파일이 있으면 그 목록을 연다 (확장을 다시 불러오지 않아도)', async () => {
    const h = harness({ targetsJson: { fp: 'fresh', targets: [{ url: FRESH, slug: 'new-parka' }] } });
    await h.runOnce('시험');
    expect(h.opened).toEqual([FRESH]);
    expect(h.saved[0]!.targetsFp).toBe('fresh');
  });

  it('파일을 못 읽으면 심어 둔 목록으로 돈다 — 멈추지 않는다', async () => {
    const h = harness({});
    await h.runOnce('시험');
    expect(h.opened).toEqual([BAKED]);
    expect(h.saved[0]!.targetsFp).toBe('baked');
  });

  it('권한 없는 새 사이트는 열지 않는다', async () => {
    const h = harness({
      targetsJson: { fp: 'f', targets: [{ url: OTHER_SITE, slug: 'x' }, { url: FRESH, slug: 'y' }] },
      deny: ['https://www.newbrand.com'],
    });
    await h.runOnce('시험');
    expect(h.opened).toEqual([FRESH]);
  });
});

describe('확장 — 오래 못 읽은 페이지부터 연다', () => {
  // 실측(2026-11-16 룰루레몬): 13번째쯤부터 Access Denied. 순서가 늘 같으면 뒤쪽 신규 상품은 영영 안 열린다.
  const STOCK_A = 'https://shop.lululemon.com/en-ca/p/a/prod1';
  const STOCK_B = 'https://shop.lululemon.com/en-ca/p/b/prod2';
  const NEW = 'https://shop.lululemon.com/en-ca/p/new/prod3';
  const targetsJson = { fp: 'f', targets: [{ url: STOCK_A, slug: 'a' }, { url: STOCK_B, slug: 'b' }, { url: NEW, slug: '', needsImages: true }] };

  it('한 번도 안 읽은 신규 상품이 먼저, 그다음 오래 전에 읽은 재고 페이지', async () => {
    const h = harness({ targetsJson, store: { lastRead: { [STOCK_A]: 2000, [STOCK_B]: 1000 } } });
    await h.runOnce('시험');
    expect(h.opened).toEqual([NEW, STOCK_B, STOCK_A]);
  });

  it('기록이 없으면 목록 순서 그대로', async () => {
    const h = harness({ targetsJson });
    await h.runOnce('시험');
    expect(h.opened).toEqual([STOCK_A, STOCK_B, NEW]);
  });
});

describe('확장 — 컴퓨터마다 맡을 브랜드를 나눈다 (2026-12-20)', () => {
  const LULU = 'https://shop.lululemon.com/en-ca/p/a/prod1';
  const targetsJson = {
    fp: 'f',
    targets: [{ url: LULU, slug: 'a', brand: 'lululemon' }, { url: FRESH, slug: 'b', brand: 'canadagoose' }],
  };

  it('끈 브랜드는 열지 않고, 실패로도 남기지 않는다', async () => {
    const h = harness({ targetsJson, store: { brandsOff: ['lululemon'] } });
    await h.runOnce('시험');
    expect(h.opened).toEqual([FRESH]);
    const saved = h.saved[0] as unknown as { brandsOff: string[]; batch: Array<{ url: string }> };
    expect(saved.batch.map((b) => b.url)).toEqual([FRESH]);
    // 가져오기가 '미수집' 으로 세지 않도록 캡처에 적는다
    expect(saved.brandsOff).toEqual(['lululemon']);
  });

  it('설정이 없으면 전부 연다', async () => {
    const h = harness({ targetsJson });
    await h.runOnce('시험');
    expect(h.opened.sort()).toEqual([FRESH, LULU].sort());
    expect((h.saved[0] as unknown as { brandsOff: string[] }).brandsOff).toEqual([]);
  });
});

describe('mergeCatalog — 관리자 화면 상품을 카탈로그에 더한다', () => {
  const dbProduct = {
    slug: 'arcteryx-beta-insulated-jacket-0866-men', brandSlug: 'arcteryx', name: 'Beta Insulated Jacket',
    gender: 'men' as const, category: 'outerwear', originCountry: null, material: null, care: null,
    officialUrl: 'https://arcteryx.com/ca/en/shop/mens/beta-insulated-jacket-0866',
    sizes: ['M', 'L'], variants: [{ color: 'Black', sku: 'DB-X-BLACK', officialUrl: null }],
  };

  it('카탈로그에 없는 상품을 더한다', () => {
    const m = mergeCatalog(CATALOG, { generatedAt: '', products: [dbProduct], officialUrls: {} });
    expect(m).toHaveLength(CATALOG.length + 1);
    expect(m.at(-1)!.officialUrl).toBe(dbProduct.officialUrl);
  });

  it('같은 slug 면 카탈로그가 이긴다', () => {
    const slug = CATALOG[0]!.slug;
    const m = mergeCatalog(CATALOG, { generatedAt: '', products: [{ ...dbProduct, slug }], officialUrls: {} });
    expect(m).toHaveLength(CATALOG.length);
  });

  it('관리자 화면에서 바꾼 공식몰 주소는 받는다', () => {
    const slug = CATALOG[0]!.slug;
    const m = mergeCatalog(CATALOG, { generatedAt: '', products: [], officialUrls: { [slug]: 'https://arcteryx.com/ca/en/shop/mens/moved-0001' } });
    expect(m[0]!.officialUrl).toBe('https://arcteryx.com/ca/en/shop/mens/moved-0001');
  });

  it('보관한 카탈로그 상품은 수집하지 않는다 (실측 2026-12-15 룰루레몬 클로 클립)', () => {
    const slug = CATALOG[0]!.slug;
    const m = mergeCatalog(CATALOG, { generatedAt: '', products: [], officialUrls: {}, archived: [slug] });
    expect(m).toHaveLength(CATALOG.length - 1);
    expect(m.some((p) => p.slug === slug)).toBe(false);
  });

  it('파일이 없으면 카탈로그 그대로', () => {
    expect(mergeCatalog(CATALOG, null)).toHaveLength(CATALOG.length);
  });
});
