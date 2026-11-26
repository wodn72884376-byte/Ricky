import { describe, expect, it } from 'vitest';
import { AUTH_WALL_SOURCE, AuthWallError, isAuthUrl, wentElsewhere } from '../extract/authwall.ts';
import { withBackoff } from '../core/politeness.ts';
import { batchBookmarkletSource } from '../stock/bookmarklet.ts';
import { BACKGROUND_SOURCE } from '../extension/background.ts';

/*
 * 실측 2026-10-05. 캐나다구스 상품 주소 19건이 전부 이 화면으로 넘어갔다.
 * 확장은 그 위에서 상품이 나타나기를 70초씩 기다렸다 — 19건이면 22분이고,
 * 그 22분 동안 우리는 로그인 화면에 머물러 있었다.
 */
const SHOPIFY_LOGIN =
  'https://shopify.com/authentication/76146868448/login?analytics_trace_id=0933f55c-94a2-45da-8f13-db2111d8fcdb&client_id=d9e3b2ae-7dd3-456e-9aba-19bf1e1f9b07&locale=en';

describe('isAuthUrl — 들어가면 안 되는 곳', () => {
  it('Shopify 고객계정 로그인을 잡는다', () => {
    expect(isAuthUrl(SHOPIFY_LOGIN)).toBe(true);
  });

  it('상점 도메인의 로그인·계정·결제 경로를 잡는다', () => {
    for (const u of [
      'https://www.canadagoose.com/ca/en/account/login',
      'https://ca.coach.com/en/checkout',
      'https://shop.lululemon.com/en-ca/cart',
      'https://www.ralphlauren.ca/my-account',
      'https://example.com/en/orders/1234',
    ]) {
      expect(isAuthUrl(u), u).toBe(true);
    }
  });

  it('로그인 전용 호스트를 잡는다', () => {
    expect(isAuthUrl('https://accounts.example.com/x')).toBe(true);
    expect(isAuthUrl('https://auth.example.com/x')).toBe(true);
  });

  it('멀쩡한 상품 주소를 로그인으로 보지 않는다', () => {
    /*
     * 여기가 이 함수의 진짜 위험이다. 부분 일치로 잡으면 상품이 **조용히** 빠진다.
     * `Everywhere-Belt-Bag` 안의 bag, `/products/` 안의 product 가 그 자리다.
     */
    for (const u of [
      'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html?Color=9061',
      'https://shop.lululemon.com/en-ca/p/bags/Everywhere-Belt-Bag/_/prod8900416?color=77471',
      'https://ca.coach.com/en/products/teri-shoulder-bag/CV934.html',
      'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-sweater/625239.html',
      'https://arcteryx.com/ca/en/shop/mens/beta-jacket-0511',
      'https://www.nobis.com/collections/mens-outerwear/products/alta',
    ]) {
      expect(isAuthUrl(u), u).toBe(false);
    }
  });

  it('주소가 아니면 거짓 — 판단 못 하는 것을 차단으로 만들지 않는다', () => {
    expect(isAuthUrl('')).toBe(false);
    expect(isAuthUrl('어쩌구')).toBe(false);
  });
});

describe('wentElsewhere — 열어 보니 다른 곳', () => {
  const PDP = 'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html';

  it('로그인으로 넘어갔으면 참', () => {
    expect(wentElsewhere(PDP, SHOPIFY_LOGIN)).toBe(true);
  });

  it('다른 오리진으로 넘어갔으면 참 — 거기서 읽은 값은 이 상품 것이 아니다', () => {
    expect(wentElsewhere(PDP, 'https://www.canadagoose.com.cn/x')).toBe(true);
  });

  it('같은 사이트 안에서 주소가 다듬어진 것은 괜찮다', () => {
    // 색상 쿼리가 붙거나 로케일이 정규화되는 건 흔하다. 이걸 막으면 전부 실패가 된다.
    expect(wentElsewhere(PDP, `${PDP}?Color=9061`)).toBe(false);
  });

  it('어디로 갔는지 모르면 막지 않는다', () => {
    expect(wentElsewhere(PDP, '')).toBe(false);
  });
});

describe('브라우저에 실리는 규칙', () => {
  /*
   * 확장과 북마클릿은 페이지 안에서 같은 판정을 해야 한다. 규칙을 두 벌로 적어 두면
   * 한쪽만 고치고 모르게 되는데, 하필 이 규칙이 틀리면 로그인 화면에 머무르거나
   * 멀쩡한 상품이 조용히 빠진다. 그래서 같은 정규식을 꺼내 쓰고, 여기서 대조한다.
   */
  const browserIsAuthUrl = new Function(`${AUTH_WALL_SOURCE};return isAuthUrl;`)() as (
    u: string,
  ) => boolean;

  const CASES = [
    SHOPIFY_LOGIN,
    'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html?Color=9061',
    'https://shop.lululemon.com/en-ca/p/bags/Everywhere-Belt-Bag/_/prod8900416',
    'https://ca.coach.com/en/checkout',
    'https://ca.coach.com/en/products/teri-shoulder-bag/CV934.html',
    'https://accounts.example.com/a',
    'https://www.ralphlauren.ca/x/625239.html',
    '어쩌구',
  ];

  it('Node 판정과 글자 그대로 같은 답을 낸다', () => {
    for (const u of CASES) expect(browserIsAuthUrl(u), u).toBe(isAuthUrl(u));
  });

  it('목록수집 북마클릿이 규칙을 싣고 있다', () => {
    // 호출만 하고 정의를 빠뜨리면 ReferenceError 로 조용히 죽는다 — 실제로 겪었다.
    const src = batchBookmarkletSource({ 'www.canadagoose.com': ['2052M'] });
    expect(src).toContain('function isAuthUrl(');
    expect(src).toContain('function wentElsewhere(');
  });

  it('확장은 읽기 전에 어디에 왔는지 본다', () => {
    // 이걸 빠뜨리면 로그인 화면 위에서 70초씩 기다린다 — 19건이면 22분이다.
    expect(BACKGROUND_SOURCE).toContain('wentElsewhere(target.url, landed)');
    const inject = BACKGROUND_SOURCE.indexOf("files: ['collector.js']");
    expect(BACKGROUND_SOURCE.indexOf('wentElsewhere(target.url, landed)')).toBeLessThan(inject);
  });
});

describe('로그인 벽은 재시도하지 않는다', () => {
  it('withBackoff 가 즉시 포기한다', async () => {
    /*
     * 재시도하면 같은 화면을 반복해서 두드린다 — 얻는 것도 없고,
     * 로그인 영역을 되풀이해 누르는 꼴이 된다 (CLAUDE.md 8번).
     */
    let tries = 0;
    await expect(
      withBackoff('시험', async () => {
        tries += 1;
        throw new AuthWallError('https://shopify.com/authentication/1/login');
      }, 3),
    ).rejects.toThrow(AuthWallError);
    expect(tries).toBe(1);
  });

  it('평범한 오류는 그대로 재시도한다', async () => {
    let tries = 0;
    await expect(
      withBackoff('시험', async () => {
        tries += 1;
        throw new Error('일시 오류');
      }, 1),
    ).rejects.toThrow('일시 오류');
    expect(tries).toBe(2);
  });
});

describe('확장 — 수집하는 사이에 페이지가 넘어가면', () => {
  /*
   * 실측 2026-10-06: 캐나다구스 19건 중 18건이 70초 시간 초과, 1건이
   * "Frame with ID 0 was removed". 넣을 때는 상품 페이지였는데 수집하는 사이에
   * Shopify 로그인으로 넘어갔다. 지난번 수정은 넣기 **전**에 한 번만 봐서 이걸 못 잡았다.
   *
   * 실제 background 코드를 모의 크롬 위에서 그대로 돌린다.
   */
  const TARGET = 'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html';

  function harness(opts: { probe: 'gone' | 'alive'; collectResult?: unknown; collectAfterMs?: number }) {
    let url = TARGET;
    let onUpdated: ((id: number, info: { status?: string }) => void) | null = null;
    const chrome = {
      runtime: { onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener() {} } },
      alarms: { onAlarm: { addListener() {} }, create() {}, clear: async () => true },
      windows: { getAll: async () => [{ id: 1, focused: true }], get: async () => ({ id: 1 }), create: async () => ({ id: 2 }), remove: async () => {} },
      storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
      tabs: {
        create: async () => ({ id: 7 }),
        get: async () => ({ id: 7, url }),
        remove: async () => {},
        onUpdated: {
          addListener: (f: typeof onUpdated) => { onUpdated = f; },
          removeListener: () => { onUpdated = null; },
        },
      },
      scripting: {
        executeScript: async (o: { files?: string[]; args?: unknown[] }) => {
          if (o.files) return [];
          if (o.args) {
            // 수집기 본체. 문서가 바뀌면 결과가 영영 안 온다 — 실측한 그대로다.
            if (opts.collectAfterMs === undefined) return new Promise(() => {});
            await new Promise((r) => setTimeout(r, opts.collectAfterMs));
            return [{ result: opts.collectResult }];
          }
          // 살아 있나 묻는 탐침
          if (opts.probe === 'gone') throw new Error('Cannot access contents of the page');
          return [{ result: 'function' }];
        },
      },
    };
    const src = BACKGROUND_SOURCE.replace('const RENDER_MS = 7000;', 'const RENDER_MS = 5;')
      .replace('const NAV_SETTLE_MS = 1500;', 'const NAV_SETTLE_MS = 5;')
      .replace('const READ_TIMEOUT_MS = 140000;', 'const READ_TIMEOUT_MS = 4000;');
    // 치환이 조용히 빗나가면 시험이 7초·140초짜리 진짜 값으로 돈다 — 그건 시험이 아니다.
    for (const c of ['RENDER_MS = 5;', 'NAV_SETTLE_MS = 5;', 'READ_TIMEOUT_MS = 4000;']) {
      if (!src.includes(c)) throw new Error(`시험용 상수 치환 실패: ${c}`);
    }
    const readOne = new Function(
      'chrome',
      `${AUTH_WALL_SOURCE}\nconst TARGETS=[];const CAPTURE_VERSION=2;const TARGETS_FP='x';\n${src}\nreturn readOne;`,
    )(chrome) as (t: { url: string; slug: string }) => Promise<{ error?: string; jsonld: unknown[] }>;
    const navigate = (to: string) => { url = to; onUpdated?.(7, { status: 'loading' }); };
    return { readOne, navigate };
  }

  it('로그인으로 넘어가면 시간 초과를 기다리지 않고 사유를 남긴다', async () => {
    const h = harness({ probe: 'gone' });
    const started = Date.now();
    const pending = h.readOne({ url: TARGET, slug: 'langford' });
    setTimeout(() => h.navigate('https://shopify.com/authentication/76146868448/login?x=1'), 60);
    const out = await pending;
    expect(out.error).toBe('로그인 화면으로 넘어갔다 — 들어가지 않는다');
    expect(Date.now() - started).toBeLessThan(2000); // 시간 초과(4초)보다 훨씬 먼저
  });

  it('같은 문서 안에서 주소만 바뀐 것(SPA)이면 끊지 않고 결과를 받는다', async () => {
    const h = harness({ probe: 'alive', collectAfterMs: 300, collectResult: { title: 'ok', jsonld: ['{}'], dom: {} } });
    const pending = h.readOne({ url: TARGET, slug: 'langford' });
    setTimeout(() => h.navigate(`${TARGET}?Color=9061`), 60);
    const out = await pending;
    expect(out.error).toBeUndefined();
    expect(out.jsonld).toEqual(['{}']);
  });
});

describe('목록수집 북마클릿 — 어디인지 못 읽는 것과 다른 곳에 와 있는 것', () => {
  const src = batchBookmarkletSource({ 'www.canadagoose.com': ['2052M'] });

  it('못 읽는다고 로그인으로 단정하지 않는다 — iframe 을 거부하는 사이트의 JSON-LD 구조 길을 막지 않는다', () => {
    /*
     * 지난번 수정은 "어디인지 못 읽음"을 전부 로그인 벽으로 처리했다. 그러면 X-Frame-Options 로
     * iframe 을 거부하는 사이트가 통째로 '로그인 화면' 사유로 실패하고, 원래 있던 fetch 구조 길도 막힌다.
     */
    expect(src).not.toContain('if(!at||wentElsewhere');
  });

  it('구조 길(fetch)도 도착한 주소를 본다 — 따라간 끝이 로그인이면 본문을 읽지 않는다', () => {
    expect(src).toContain('if(res.url&&wentElsewhere(url,res.url))');
  });
});

describe('확장 — 로그인으로 넘어간 주소는 하루 쉰다', () => {
  /*
   * 한 번 걸린 주소는 다음 회차에도 대개 걸린다. 그대로 두면 3시간마다 로그인 화면을
   * 연다(CLAUDE.md 8번). 실제 회차 코드(runOnce)를 모의 크롬 위에서 두 번 돌린다.
   */
  const TARGET = 'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html';

  function harness() {
    const store: Record<string, unknown> = {};
    let url = TARGET;
    let opened = 0;
    let onUpdated: ((id: number, info: { status?: string }) => void) | null = null;
    const saved: Array<{ batch: Array<{ error?: string }> }> = [];
    const chrome = {
      runtime: { onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener() {} } },
      alarms: { onAlarm: { addListener() {} }, create() {}, clear: async () => true },
      windows: { getAll: async () => [{ id: 1, focused: true }], get: async () => ({ id: 1 }), create: async () => ({ id: 2 }), remove: async () => {} },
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
        create: async () => { opened += 1; url = TARGET; return { id: 7 }; },
        get: async () => ({ id: 7, url }),
        remove: async () => {},
        onUpdated: {
          addListener: (f: typeof onUpdated) => { onUpdated = f; },
          removeListener: () => { onUpdated = null; },
        },
      },
      scripting: {
        executeScript: async (o: { files?: string[]; args?: unknown[] }) => {
          if (o.files) {
            // 수집기를 넣자마자 로그인으로 넘어간다 — 실측한 그대로
            setTimeout(() => { url = 'https://shopify.com/authentication/1/login'; onUpdated?.(7, { status: 'loading' }); }, 10);
            return [];
          }
          if (o.args) return new Promise(() => {});
          throw new Error('Cannot access contents of the page');
        },
      },
    };
    const fetchStub = async () => ({ status: 404, ok: false, text: async () => '' });
    const src = BACKGROUND_SOURCE.replace('const RENDER_MS = 7000;', 'const RENDER_MS = 5;')
      .replace('const NAV_SETTLE_MS = 1500;', 'const NAV_SETTLE_MS = 5;')
      .replace('const GAP_MS = 4000;', 'const GAP_MS = 1;')
      .replace('const READ_TIMEOUT_MS = 140000;', 'const READ_TIMEOUT_MS = 4000;');
    for (const c of ['RENDER_MS = 5;', 'NAV_SETTLE_MS = 5;', 'GAP_MS = 1;']) {
      if (!src.includes(c)) throw new Error(`시험용 상수 치환 실패: ${c}`);
    }
    const runOnce = new Function(
      'chrome',
      'fetch',
      `${AUTH_WALL_SOURCE}\nconst TARGETS=[{url:${JSON.stringify(TARGET)},slug:'langford'}];const CAPTURE_VERSION=2;const TARGETS_FP='x';const CODE_FP='c';\n${src}\nreturn runOnce;`,
    )(chrome, fetchStub) as (why: string) => Promise<void>;
    return { runOnce, saved, opened: () => opened };
  }

  it('첫 회차에 걸리면, 다음 회차엔 탭을 열지 않고 사유만 남긴다', async () => {
    const h = harness();
    await h.runOnce('시험 1');
    expect(h.opened()).toBe(1);
    expect(h.saved[0]!.batch[0]!.error).toBe('로그인 화면으로 넘어갔다 — 들어가지 않는다');

    await h.runOnce('시험 2');
    expect(h.opened()).toBe(1); // 두 번째 회차엔 열지 않았다
    expect(h.saved[1]!.batch[0]!.error).toContain('하루 쉬는 중');
  });
});
