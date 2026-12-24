import { describe, expect, it } from 'vitest';
import { AUTH_WALL_SOURCE } from '../extract/authwall.ts';
import { BACKGROUND_SOURCE } from '../extension/background.ts';
import { COLLECTOR_TAIL } from '../extension/collector.ts';
import { collectorSource } from '../stock/bookmarklet.ts';
import { manifest } from '../extension/manifest.ts';
import { POPUP_JS } from '../extension/popup.ts';
import { pendingIntakeUrls, splitByAutomation, withinBrandShare } from '../extension/build.ts';
import { targetsFingerprint } from '../stock/bookmarklet.ts';
import { BRANDS } from '../config/brands.ts';

/** 배경 스크립트에 심긴 함수를 그대로 꺼내 돌린다 — 사본을 만들면 시험한 게 아니다. */
function extract<T>(name: string): T {
  const src = BACKGROUND_SOURCE;
  const start = src.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`${name} 을 찾지 못했다`);
  // 함수 하나를 통째로 잘라 낸다 (다음 최상위 선언 직전까지)
  const after = src.slice(start);
  const end = after.search(/\n(?:function |const |async function |\/\/ ──)/);
  const body = end === -1 ? after : after.slice(0, end);
  return new Function(`${body}; return ${name};`)() as T;
}

describe('robots.txt 파싱 — 무엇을 열어도 되는지 정하는 자리', () => {
  const parseRobots = extract<(t: string) => { allow: boolean; path: string }[]>('parseRobots');
  const pathMatches = extract<(p: string, path: string) => boolean>('pathMatches');

  it('User-agent: * 그룹만 읽는다', () => {
    const rules = parseRobots(
      ['User-agent: Googlebot', 'Disallow: /only-google', 'User-agent: *', 'Disallow: /search'].join('\n'),
    );
    expect(rules).toEqual([{ allow: false, path: '/search' }]);
  });

  it('Allow 와 Disallow 를 구분해 담는다', () => {
    const rules = parseRobots(['User-agent: *', 'Disallow: /p/', 'Allow: /p/public'].join('\n'));
    expect(rules).toEqual([
      { allow: false, path: '/p/' },
      { allow: true, path: '/p/public' },
    ]);
  });

  it('주석과 빈 줄을 무시한다', () => {
    expect(parseRobots(['# 주석', '', 'User-agent: *', 'Disallow: /x # 꼬리주석'].join('\n'))).toEqual([
      { allow: false, path: '/x' },
    ]);
  });

  it('빈 Disallow 는 규칙이 아니다 — 전체 허용을 뜻한다', () => {
    expect(parseRobots(['User-agent: *', 'Disallow:'].join('\n'))).toEqual([]);
  });

  it('* 와 $ 를 robots 규칙대로 해석한다', () => {
    expect(pathMatches('/*/search', '/en/search')).toBe(true);
    expect(pathMatches('/a$', '/a')).toBe(true);
    expect(pathMatches('/a$', '/ab')).toBe(false);
  });

  it('정규식 특수문자가 든 경로를 문자 그대로 맞춘다', () => {
    // `/p/equipment/...` 처럼 점·괄호가 든 실제 경로에서 오작동하면 안 된다
    expect(pathMatches('/a.b', '/a.b')).toBe(true);
    expect(pathMatches('/a.b', '/axb')).toBe(false);
  });

  it('실제 룰루레몬 상품 경로를 막지 않는다', () => {
    const rules = parseRobots(['User-agent: *', 'Disallow: /*/cart', 'Disallow: /*/checkout'].join('\n'));
    const path = '/en-ca/p/equipment/Mens-Fast-and-Free-Trail-Running-Vest/_/prod11890040';
    expect(rules.some((r) => pathMatches(r.path, path))).toBe(false);
  });
});

describe('확장 산출물', () => {
  it('추출 규칙은 북마클릿과 같은 소스에서 온다', () => {
    /*
     * 두 벌로 두면 결과가 조용히 갈리고 사고 났을 때 한쪽만 고치게 된다.
     * 이 프로젝트에서 잡은 사고는 전부 추출 규칙에 있었다.
     */
    const js = `${collectorSource()}\n${COLLECTOR_TAIL}`;
    expect(js).toContain('function readDoc(');
    expect(js).toContain('function readColours(');
    expect(js).toContain('window.__rickyCollect');
  });

  it('생성된 collector 가 실행 가능한 JS 다', () => {
    expect(() => new Function(`${collectorSource()}\n${COLLECTOR_TAIL}`)).not.toThrow();
  });

  it('배경 스크립트가 실행 가능한 JS 다', () => {
    const js = ['const TARGETS=[];', 'const CAPTURE_VERSION=2;', 'const CATALOG_FP="x";', BACKGROUND_SOURCE].join('\n');
    expect(() => new Function(js)).not.toThrow();
  });

  it('탭은 항상 창을 지정해 연다 — 창 없는 크롬에서 No current window 로 죽지 않게', () => {
    const creates = BACKGROUND_SOURCE.match(/chrome\.tabs\.create\(\{[^}]*\}/g) ?? [];
    expect(creates.length).toBeGreaterThan(0);
    for (const c of creates) expect(c).toContain('windowId: await workWindowId()');
  });

  it('실패한 회차는 재시도를 예약하고, 끝까지 돈 회차는 재시도를 지운다', () => {
    expect(BACKGROUND_SOURCE).toMatch(/log\('실패', e\);\s*await scheduleRetry\(/);
    expect(BACKGROUND_SOURCE).toContain('await clearRetry();');
    expect(BACKGROUND_SOURCE).toContain("a.name === RETRY_ALARM) runOnce('재시도')");
  });

  it('재시도는 5·15·30분 뒤 세 번까지 — 그다음은 주기 알람에 맡긴다', () => {
    const retryDelayMinutes = extract<(n: number) => number | null>('retryDelayMinutes');
    expect([0, 1, 2].map(retryDelayMinutes)).toEqual([5, 15, 30]);
    expect(retryDelayMinutes(3)).toBeNull();
    expect(retryDelayMinutes(-1)).toBeNull();
  });

  it('호스트 권한은 준 것만 적는다 — <all_urls> 를 요구하지 않는다', () => {
    const m = JSON.parse(manifest({ hosts: ['https://arcteryx.com/*'], version: '1.0.0.0' }));
    expect(m.host_permissions).toEqual(['https://arcteryx.com/*']);
    expect(JSON.stringify(m)).not.toContain('<all_urls>');
  });

  it('로그인·결제에 필요한 권한을 요구하지 않는다', () => {
    const m = JSON.parse(manifest({ hosts: [], version: '1.0.0.0' }));
    for (const forbidden of ['cookies', 'webRequest', 'history', 'browsingData']) {
      expect(m.permissions).not.toContain(forbidden);
    }
  });
});

describe('splitByAutomation', () => {
  /*
   * 확장은 사용자의 진짜 브라우저로 남의 사이트를 연다. 서버에서 이미 받아지는
   * 아크테릭스·코치를 또 여는 건 같은 페이지를 두 번 긁는 것일 뿐이다.
   */
  const all = [
    { brand: 'arcteryx' as const },
    { brand: 'coach' as const },
    { brand: 'polo' as const },
    { brand: 'lululemon' as const },
    { brand: 'canadagoose' as const },
    { brand: 'tumi' as const },
  ];

  it('서버에서 받아지는 브랜드는 확장에 넣지 않는다', () => {
    const { kept } = splitByAutomation(all, false);
    expect(kept.map((t) => t.brand)).toEqual(['polo', 'lululemon', 'canadagoose']);
  });

  it('뺀 브랜드를 이름으로 알려 준다 — 조용히 사라지면 안 된다', () => {
    const { skipped } = splitByAutomation(all, false);
    expect(skipped).toEqual([BRANDS.arcteryx.labelKo, BRANDS.coach.labelKo].sort());
  });

  it('--all-brands 는 서버가 받는 브랜드까지 넣는다', () => {
    const openable = all.filter((t) => BRANDS[t.brand].ca.automation !== 'manual');
    const { kept, skipped } = splitByAutomation(all, true);
    expect(kept).toHaveLength(openable.length);
    expect(skipped).toEqual([]);
  });

  it('막힌 브랜드는 automation 표시가 있어야 한다 — 없으면 확장에서 빠진다', () => {
    for (const key of ['polo', 'lululemon', 'canadagoose', 'tumi'] as const) {
      expect(BRANDS[key].ca.automation).not.toBeUndefined();
      expect(BRANDS[key].ca.automation).not.toBe('auto');
    }
  });

  /*
   * 확장이 스스로 연 탭도 막히는 곳이 있다(실측: ca.tumi.com 3건 전부 '읽기 실패').
   * 대상에 넣어 두면 회차마다 열고 회차마다 실패하는데, 실패가 로그에만 남아 안 보인다.
   */
  it('확장도 못 여는 브랜드는 --all-brands 로도 넣지 않는다', () => {
    expect(BRANDS.tumi.ca.automation).toBe('manual');
    for (const includeAuto of [false, true]) {
      const { kept, manual } = splitByAutomation(all, includeAuto);
      expect(kept.some((t) => t.brand === 'tumi')).toBe(false);
      expect(manual).toContain(BRANDS.tumi.labelKo);
    }
  });
});

describe('확장이 낡았는지 — 대상 목록 지문', () => {
  /*
   * 실측 사고: 캐나다구스 URL 을 카탈로그에 채워 확장 대상이 15 → 29페이지가 됐는데,
   * 등록 상품 목록은 그대로라 카탈로그 지문이 변하지 않았다. 크롬에 옛 확장이 얹힌
   * 채로 캐나다구스 8건이 통째로 빠졌고 아무 경고도 뜨지 않았다.
   */
  it('대상이 늘면 지문이 달라진다 — 카탈로그 지문만으로는 못 잡는다', () => {
    const before = ['https://a.com/1', 'https://a.com/2'];
    const after = [...before, 'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html'];
    expect(targetsFingerprint(after)).not.toBe(targetsFingerprint(before));
  });

  it('순서가 달라도 같은 목록이면 같은 지문 — 빌드 순서로 늑대소년이 되지 않는다', () => {
    expect(targetsFingerprint(['https://a/1', 'https://a/2'])).toBe(
      targetsFingerprint(['https://a/2', 'https://a/1']),
    );
  });

  it('확장이 지문을 캡처에 싣는다', () => {
    expect(BACKGROUND_SOURCE).toContain('targetsFp,');
    expect(BACKGROUND_SOURCE).toContain("source: 'extension'");
  });
});

describe('robots 를 못 읽을 때', () => {
  /*
   * 실측: 캐나다구스는 서비스워커 fetch 에 429 + Kasada 챌린지를 준다.
   * 그래서 대상 14건이 전부 '모름'으로 건너뛰어졌는데, 팝업은 그것을
   * "robots 로 제외" 한 줄로 보여 줘 막힌 것처럼 읽혔다.
   */
  it('fetch 가 실패하면 탭으로 한 번 더 읽는다', () => {
    expect(BACKGROUND_SOURCE).toContain('robotsViaTab');
    expect(BACKGROUND_SOURCE).toContain("'/robots.txt'");
  });

  it('robots 처럼 생겼을 때만 믿는다 — 챌린지 페이지도 200 으로 온다', () => {
    expect(BACKGROUND_SOURCE).toMatch(/user-agent\|sitemap\|allow\|disallow/i);
  });

  it('읽은 뒤에도 모르면 건너뛴다 — 모르는 채로 열지 않는다', () => {
    expect(BACKGROUND_SOURCE).toContain('text === null ? null : parseRobots(text)');
  });

  it('팝업이 막힌 것과 못 읽은 것을 나눠 센다 — 고치는 방법이 정반대다', () => {
    expect(POPUP_JS).toContain("$('blocked')");
    expect(POPUP_JS).toContain("$('unknown')");
    expect(POPUP_JS).not.toContain('skippedRobots || 0) + (s.skippedUnknown');
  });
});

describe('확장 캡처는 북마클릿 경고를 울리지 않는다', () => {
  /*
   * 실측: 확장이 수집할 때마다 "북마클릿이 낡았다" 가 떴다. 확장은 막힌 브랜드만
   * 담는데 CLI 는 전 브랜드로 카탈로그 지문을 계산하니 **영영 안 맞는다.**
   * 늘 뜨는 경고는 아무도 안 읽는다.
   */
  it('확장은 catalogFp 를 싣지 않는다', () => {
    expect(BACKGROUND_SOURCE).not.toContain('catalogFp:');
  });

  it('확장이 보는 값은 대상 목록 지문이다', () => {
    expect(BACKGROUND_SOURCE).toContain('targetsFp,');
  });
});

describe('고시 항목은 한 번만 걷는다', () => {
  /*
   * 재고는 6시간마다 바뀌지만 소재·취급주의는 안 바뀐다. 매 회차 구획을 걷으면
   * 캡처 파일만 커지고 같은 값을 다시 읽는다.
   */
  it('필요한 대상에만 플래그를 켠다', () => {
    const all = [
      { brand: 'polo' as const, slug: 'a', needsDetails: true as const },
      { brand: 'polo' as const, slug: 'b' },
    ];
    expect(all.filter((t) => t.needsDetails)).toHaveLength(1);
  });

  it('확장이 그 플래그를 수집기에 넘긴다', () => {
    expect(BACKGROUND_SOURCE).toContain('window.__rickyCollect(want, wantImages)');
    expect(BACKGROUND_SOURCE).toContain(
      'args: [target.needsDetails === true, target.needsImages === true]',
    );
  });

  it('플래그가 꺼져 있으면 구획을 걷지 않는다', () => {
    expect(COLLECTOR_TAIL).toContain('want && typeof readSections');
  });

  it('수집기는 해석하지 않는다 — 제목·본문을 원문 그대로 담는다', () => {
    expect(collectorSource()).toContain('function readSections(doc)');
    // 무엇이 소재이고 취급주의인지는 서버가 정한다
    expect(collectorSource()).not.toMatch(/material\s*[:=]/i);
  });
});

/*
 * 이미지도 한 번만 걷는다.
 *
 * 재고는 6시간마다 바뀌지만 상품 사진은 안 바뀐다. 매 회차 걷으면 캡처 파일만 커지고
 * 같은 주소를 다시 읽는다 — 고시 항목과 같은 이유로, 아직 등록되지 않은 상품
 * (신규상품.txt)에서만 켠다.
 */
describe('이미지는 한 번만 걷는다', () => {
  const known = ['https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html'];

  it('이미 카탈로그에 있는 주소는 목록에서 스스로 빠진다', () => {
    const lines = [
      '# 주석',
      'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html',
      'https://www.canadagoose.com/ca/en/pr/mystique-parka-3035W.html',
    ];
    expect(pendingIntakeUrls(lines, known)).toEqual([
      'https://www.canadagoose.com/ca/en/pr/mystique-parka-3035W.html',
    ]);
  });

  /*
   * 예전엔 이 주소를 "같은 페이지" 로 보고 걸렀다. 틀린 판단이었다 —
   * 캐나다구스는 **쿼리가 곧 색상**이라(`?Color=61`), 그러면 한 색상만 등록된 상품의
   * 나머지 색상 주소가 전부 걸러진다. 목록에 적어도 확장이 열지 않는다.
   * official-urls.json 도 색상마다 주소를 따로 들고 있다 — 그게 이 사이트의 사실이다.
   */
  it('쿼리가 다르면 다른 색상 페이지다', () => {
    const lines = ['https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html?Color=61'];
    expect(pendingIntakeUrls(lines, known)).toEqual(lines);
  });

  it('해시만 붙은 것은 같은 페이지다', () => {
    const lines = ['https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html#reviews'];
    expect(pendingIntakeUrls(lines, known)).toEqual([]);
  });

  /*
   * 실측: TUMI 3건이 카탈로그에 등록된 뒤에도 목록에 남았다. 등록된 주소를
   * `resolved`(확장이 맡은 브랜드)에서만 모았기 때문이다 — 확장이 안 맡는
   * 브랜드는 등록돼도 '아직 등록 안 됨'으로 남아 영영 안 빠진다.
   */
  /*
   * 실측 위험: `신규상품.txt` 의 열쇠가 쿼리를 떼고 있었다. 캐나다구스는 쿼리가 곧
   * 색상이라(`?Color=9339`), 한 색상만 등록된 상품의 **나머지 색상 주소가 전부
   * '이미 아는 것' 으로 걸러졌다.** 목록에 적어도 확장이 열지 않는다.
   */
  it('색상만 다른 주소는 새 주소다 — 쿼리를 떼면 안 된다', () => {
    const have = 'https://www.canadagoose.com/ca/en/pr/shelburne-parka-tonal-disc-3802WT.html';
    const other = `${have}?Color=9339`;
    expect(pendingIntakeUrls([other], [have])).toEqual([other]);
  });

  it('해시만 다른 주소는 같은 주소다', () => {
    const u = 'https://www.canadagoose.com/ca/en/pr/mystique-parka-3035W.html';
    expect(pendingIntakeUrls([`${u}#reviews`], [u])).toEqual([]);
  });

  it('확장이 맡지 않는 브랜드도 등록됐으면 목록에서 빠진다', () => {
    const u = 'https://ca.tumi.com/en/p/search-backpack-01424801041/';
    expect(pendingIntakeUrls([u], [u])).toEqual([]);
  });

  it('같은 주소가 두 번 적혀 있어도 한 번만 연다', () => {
    const u = 'https://ca.tumi.com/en/p/search-backpack-01424801041/';
    expect(pendingIntakeUrls([u, u], [])).toEqual([u]);
  });

  it('주소가 아닌 줄은 버린다', () => {
    expect(pendingIntakeUrls(['# 캐나다구스', '', '그냥 글자'], [])).toEqual([]);
  });

  it('플래그가 꺼져 있으면 갤러리를 걷지 않는다', () => {
    expect(COLLECTOR_TAIL).toContain("wantImages && typeof readGallery === 'function'");
  });

  it('수집기는 이미지 주소만 담는다 — 파일을 담으면 캡처가 수 MB 가 된다', () => {
    expect(collectorSource()).toContain('function readGallery(doc,win)');
    expect(collectorSource()).toContain("u.indexOf('data:')!==0");
  });
});

/*
 * 수집 코드는 문자열로 들고 다닌다. 보통 템플릿 리터럴에서 `\s` 는 **s 로 먹힌다** —
 * 코드가 멀쩡해 보이는데 정규식만 조용히 달라진다. 실측: readGallery 의
 * `/\s+/` 가 `/s+/` 로, `(\d+)` 가 `(d+)` 로 나가서 srcset 파싱이 통째로 틀렸다.
 * 그래서 문자열을 보는 게 아니라 **꺼내서 돌린다.**
 */
type FakeEl = Record<string, unknown>;

function img(
  src: string,
  opts: { w?: number; h?: number; srcset?: string; dataSrc?: string } = {},
): FakeEl {
  const attrs: Record<string, string> = {};
  if (opts.srcset) attrs.srcset = opts.srcset;
  if (opts.dataSrc) attrs['data-src'] = opts.dataSrc;
  return {
    src,
    currentSrc: '',
    naturalWidth: opts.w ?? 0,
    naturalHeight: opts.h ?? 0,
    getAttribute: (k: string) => attrs[k] ?? null,
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
    parentElement: null,
  };
}

/** 큰 이미지들을 한 상자에 담는다 — 갤러리 조상 찾기가 볼 것이다. */
function boxed(...els: FakeEl[]): FakeEl {
  const box: FakeEl = { parentElement: null, contains: (n: FakeEl) => els.includes(n) };
  for (const e of els) e.parentElement = box;
  return box;
}

function fakeDoc(images: FakeEl[], metas: FakeEl[] = []) {
  return {
    title: 'Canada Goose Shelburne Parka',
    images,
    querySelectorAll: (sel: string) => (sel.indexOf('meta[') === 0 ? metas : []),
    querySelector: () => null,
    body: { textContent: '' },
  };
}

function meta(content: string): FakeEl {
  return { getAttribute: (k: string) => (k === 'content' ? content : null) };
}

const PAGE = 'https://www.canadagoose.com/ca/en/pr/shelburne-parka-3802W.html';

function readGallery(doc: unknown): string[] {
  const fn = new Function(`${collectorSource()}; return readGallery;`)() as (
    d: unknown,
    w: unknown,
  ) => string[];
  return fn(doc, { location: { href: PAGE } });
}

const CDN = 'https://images.canadagoose.com/image/upload';

describe('갤러리 읽기', () => {
  it('srcset 에서 가장 큰 컷을 고른다 — 카드용으로 다시 줄일 것이라 원본이 클수록 좋다', () => {
    const hero = img(`${CDN}/a.jpg`, {
      w: 800,
      h: 800,
      srcset: `${CDN}/a_400.jpg 400w, ${CDN}/a_1600.jpg 1600w`,
    });
    boxed(hero, img(`${CDN}/b.jpg`, { w: 800, h: 800 }));
    expect(readGallery(fakeDoc([hero]))[0]).toBe(`${CDN}/a_1600.jpg`);
  });

  it('큰 이미지가 모인 상자 밖은 버린다 — 추천 상품 캐러셀이 갤러리로 들어오면 안 된다', () => {
    const a = img(`${CDN}/a.jpg`, { w: 900, h: 900 });
    const b = img(`${CDN}/b.jpg`, { w: 900, h: 900 });
    boxed(a, b);
    const far = img(`${CDN}/recommended.jpg`, { w: 900, h: 900 });
    boxed(far);
    expect(readGallery(fakeDoc([a, b, far]))).toEqual([`${CDN}/a.jpg`, `${CDN}/b.jpg`]);
  });

  /*
   * 확장은 탭을 active:false 로 연다. 배치가 그려지지 않으면 rect 도 naturalWidth 도
   * 0 이라 크기로는 한 장도 못 고른다 — 실측: 캐나다구스 5건이 전부 0장으로 왔다.
   */
  it('크기를 못 읽는 배경 탭에서도 상품 컷을 고른다', () => {
    const doc = fakeDoc([
      img('https://www.canadagoose.com/on/demandware.static/nav-sprite.svg'),
      img(`${CDN}/3802W_front.jpg`),
      img(`${CDN}/3802W_back.jpg`),
      img('https://cdn.trustpilot.com/stars-4.png'),
    ]);
    expect(readGallery(doc)).toEqual([`${CDN}/3802W_front.jpg`, `${CDN}/3802W_back.jpg`]);
  });

  it('로고·결제배지는 크기가 커도 버린다', () => {
    const logo = img('https://www.canadagoose.com/static/logo-wordmark.png', { w: 900, h: 900 });
    const a = img(`${CDN}/a.jpg`, { w: 900, h: 900 });
    const b = img(`${CDN}/b.jpg`, { w: 900, h: 900 });
    boxed(logo, a, b);
    expect(readGallery(fakeDoc([logo, a, b]))).toEqual([`${CDN}/a.jpg`, `${CDN}/b.jpg`]);
  });

  /*
   * 실측(TUMI): 갤러리에 "이미지 없음" 자리표시가 상품 컷과 나란히 걸려 있어
   * 2장 중 1장이 깨진 그림이었다. 상품 폴더에 들어가면 그대로 상세에 뜬다.
   */
  it('"이미지 없음" 자리표시는 버린다', () => {
    const real = img(`${CDN}/1619209641_main.jpg`);
    const stub = img(
      'https://ca.tumi.com/on/demandware.static/Sites-tumi-ca-Site/-/default/dw979fadf7/images/product-image-not-found-plp-carousel.jpg',
    );
    expect(readGallery(fakeDoc([real, stub]))).toEqual([`${CDN}/1619209641_main.jpg`]);
  });

  it('아무것도 못 고르면 대표 이미지 한 장이라도 남긴다', () => {
    expect(readGallery(fakeDoc([], [meta(`${CDN}/og.jpg`)]))).toEqual([`${CDN}/og.jpg`]);
  });

  it('data: 인라인 이미지는 담지 않는다 — 캡처가 수 MB 가 된다', () => {
    const inline = img('data:image/png;base64,AAAA', { w: 900, h: 900 });
    expect(readGallery(fakeDoc([inline]))).toEqual([]);
  });
});

/*
 * 실측 사고: 캐나다구스 색상 페이지는 스와치가 하나뿐이라 색상 순회가 곧바로
 * 빈손으로 돌아온다. 갤러리를 담는 자리가 순회 안에만 있어서 5건이 전부
 * 이미지 0장으로 왔고, **오류는 하나도 나지 않았다.**
 */
describe('색상을 못 도는 페이지', () => {
  it('순회가 빈손이어도 지금 화면의 이미지는 담는다', async () => {
    const a = img(`${CDN}/3802W_front.jpg`, { w: 900, h: 900 });
    const b = img(`${CDN}/3802W_back.jpg`, { w: 900, h: 900 });
    boxed(a, b);
    const doc = fakeDoc([a, b]);
    const win = { location: { href: PAGE, pathname: '/ca/en/pr/shelburne-parka-3802W.html' } };
    const collect = new Function(
      'window',
      'document',
      `${collectorSource()}\n${COLLECTOR_TAIL}\nreturn window.__rickyCollect;`,
    )(win, doc) as (want: boolean, wantImages: boolean) => Promise<{ gallery?: unknown[] }>;

    const out = await collect(false, true);
    expect(out.gallery).toEqual([
      { colour: null, images: [`${CDN}/3802W_front.jpg`, `${CDN}/3802W_back.jpg`] },
    ]);
  });

  it('이미지를 안 걷는 회차에는 갤러리가 없다 — 등록된 상품은 재고만 본다', async () => {
    const a = img(`${CDN}/3802W_front.jpg`, { w: 900, h: 900 });
    boxed(a);
    const win = { location: { href: PAGE, pathname: '/ca/en/pr/shelburne-parka-3802W.html' } };
    const collect = new Function(
      'window',
      'document',
      `${collectorSource()}\n${COLLECTOR_TAIL}\nreturn window.__rickyCollect;`,
    )(win, fakeDoc([a])) as (w: boolean, i: boolean) => Promise<{ gallery?: unknown[] }>;

    expect((await collect(false, false)).gallery).toBeUndefined();
  });
});

describe('정지', () => {
  it('돌지 않을 때 누르면 아무 일도 하지 않는다 — 다음 회차를 미리 죽이지 않는다', () => {
    expect(BACKGROUND_SOURCE).toContain("if (running) { cancelled = true;");
  });

  it('회차를 시작할 때 정지 요청을 지운다', () => {
    const run = BACKGROUND_SOURCE.slice(BACKGROUND_SOURCE.indexOf('async function runOnce'));
    expect(run.slice(0, 300)).toContain('cancelled = false');
  });

  /*
   * 멈춰도 받은 것은 저장한다. 수집을 해놓고 결과를 잃는 것이 가장 나쁘다.
   */
  it('멈춰도 그때까지 받은 것을 저장한다', () => {
    const run = BACKGROUND_SOURCE.slice(BACKGROUND_SOURCE.indexOf('async function runOnce'));
    const brk = run.indexOf("if (cancelled) { log('정지 요청");
    const save = run.indexOf('await save(payload)');
    expect(brk).toBeGreaterThan(0);
    expect(save).toBeGreaterThan(brk);
  });

  it('열어 둔 탭은 끝까지 읽는다 — 중간에 끊으면 헛되이 두드린 셈이다', () => {
    const run = BACKGROUND_SOURCE.slice(BACKGROUND_SOURCE.indexOf('async function runOnce'));
    const read = run.indexOf('out.push(await readOne(t))');
    const check = run.indexOf('if (cancelled) break;');
    expect(check).toBeGreaterThan(read);
  });

  it('멈춘 회차를 완료라고 적지 않는다', () => {
    expect(POPUP_JS).toContain("s.stopped ? '정지됨'");
  });

  it('정지 버튼은 도는 중에만 보인다', () => {
    expect(POPUP_JS).toContain("$('stop').hidden = !s.running");
  });
});

describe('회차가 붙잡히지 않게', () => {
  /*
   * 실측: 수집 중인 탭을 사람이 닫았더니 16/29 에서 회차가 통째로 멈췄다.
   * 정지도 안 먹고 '지금 수집' 도 안 풀렸다 — 나가는 문이 없었다.
   *
   * 원인이 둘이다.
   *   1) 닫힌 탭에서 색상 순회 promise 가 결말나지 않는다
   *   2) MV3 서비스워커가 종료되면 메모리의 running 은 사라지는데
   *      저장된 상태에는 running: true 가 남는다
   */
  it('한 상품에 시한을 건다 — 회차 전체를 볼모로 잡지 못하게', () => {
    expect(BACKGROUND_SOURCE).toContain('READ_TIMEOUT_MS');
    expect(BACKGROUND_SOURCE).toContain('Promise.race');
  });

  it('시한은 색상 순회 상한보다 넉넉해야 한다 — 정상 수집을 자르면 안 된다', () => {
    const cap = /READ_TIMEOUT_MS = (\d+)/.exec(BACKGROUND_SOURCE);
    expect(Number(cap![1])).toBeGreaterThan(45_000);
  });

  it('시간이 지나도 그 상품만 실패로 남기고 넘어간다', () => {
    expect(BACKGROUND_SOURCE).toContain('시간 초과');
  });

  it('저장된 상태가 도는 중인데 실제로 안 돌면 죽은 회차로 푼다', () => {
    expect(BACKGROUND_SOURCE).toContain('if (st.running && !running)');
  });

  it('정지는 죽은 회차도 푼다 — 유일한 탈출구가 아무 일도 안 하면 안 된다', () => {
    const stop = BACKGROUND_SOURCE.slice(BACKGROUND_SOURCE.indexOf("msg.type === 'stop'"));
    expect(stop.slice(0, 600)).toContain('recovered: true');
  });
});


/*
 * 실측(TUMI 백팩): 목록 페이저의 5·6 이 신발 치수로 읽혀 **가방에 사이즈 5, 6 이
 * 생겼다.** 없는 재고를 만드는 쪽이라 품절 오판보다 나쁘다.
 *   <li class="tt-o-page-list__number"><a aria-label="Go to Page 5" rel="nofollow">5</a>
 */
describe('사이즈로 오인하는 것들', () => {
  function readDoc(doc: unknown) {
    const fn = new Function(`${collectorSource()}; return readDoc;`)() as (
      d: unknown,
      w: unknown,
    ) => { dom: { sizes: { label: string }[] } };
    return fn(doc, { location: { href: PAGE } });
  }

  function el(html: string, text: string, cls = '', aria: string | null = null, rel: string | null = null) {
    const attrs: Record<string, string | null> = { 'aria-label': aria, rel };
    const node: Record<string, unknown> = {
      tagName: 'A',
      className: cls,
      textContent: text,
      outerHTML: html,
      getAttribute: (k: string) => attrs[k] ?? null,
      querySelector: () => null,
      querySelectorAll: () => [],
      parentElement: null,
    };
    return node;
  }

  function docWith(nodes: unknown[]) {
    return {
      title: 'Dynamic Backpack',
      images: [],
      body: { textContent: '' },
      querySelector: () => null,
      querySelectorAll: (sel: string) =>
        sel.startsWith('button,') ? nodes : [],
    };
  }

  it('페이지 번호는 사이즈가 아니다', () => {
    const pager = el('<a>5</a>', '5', 'tt-o-page-list__link', 'Go to Page 5', 'nofollow');
    expect(readDoc(docWith([pager])).dom.sizes).toEqual([]);
  });

  it('진짜 신발 치수는 그대로 읽는다 — 페이저만 골라 뺀다', () => {
    const size = el('<a>9</a>', '9', 'chakra-button', '9');
    expect(readDoc(docWith([size])).dom.sizes.map((x) => x.label)).toEqual(['9']);
  });
});

/*
 * 캐나다구스·TUMI 는 색상이 화면 안의 선택지가 아니라 **각자 다른 주소**다.
 * 주소 하나를 주면 색상 하나만 온다 — 실측: 6상품이 전부 색상 1개로 들어왔다.
 */
describe('색상 주소 걷기', () => {
  function readColourLinks(doc: unknown) {
    const fn = new Function(`${collectorSource()}; return readColourLinks;`)() as (
      d: unknown,
      w: unknown,
    ) => { label: string | null; url: string }[];
    return fn(doc, { location: { href: PAGE, origin: 'https://www.canadagoose.com' } });
  }

  function link(href: string, label = '', marker = '') {
    const attrs: Record<string, string> = { 'aria-label': label, 'data-id': marker };
    return {
      href,
      className: '',
      textContent: label,
      getAttribute: (k: string) => attrs[k] ?? null,
    };
  }

  function docOf(links: unknown[]) {
    return { querySelectorAll: (sel: string) => (sel === 'a[href]' ? links : []) };
  }

  it('?Color= 가 붙은 같은 상품 주소를 걷는다', () => {
    const other = 'https://www.canadagoose.com/ca/en/pr/shelburne-parka-3802W.html?Color=9061';
    expect(readColourLinks(docOf([link(other, 'Black')]))).toEqual([
      { label: 'Black', url: other },
    ]);
  });

  it('지금 보고 있는 주소는 빼고 남의 사이트도 뺀다', () => {
    const links = [link(PAGE, 'Taupe Grey'), link('https://example.com/x?Color=1', 'Other')];
    expect(readColourLinks(docOf(links))).toEqual([]);
  });

  it('색상과 무관한 링크는 걷지 않는다 — 목록이 쓰레기가 되면 아무도 안 본다', () => {
    const nav = 'https://www.canadagoose.com/ca/en/c/womens';
    expect(readColourLinks(docOf([link(nav, 'Women')]))).toEqual([]);
  });
});


/*
 * 실측(캐나다구스): 고시 항목이 8상품에서 통째로 비었다. 페이지에는 분명히 적혀
 * 있는데, 아코디언이 접혀 있어 본문이 DOM 에 없었기 때문이다. 그러면 제목의 다음
 * 형제가 **옆 항목 제목**이라, 소재로 "Size & Fit Shipping & Returns Product Warranty"
 * 가 저장됐다. 게시되면 그게 그대로 고객에게 보인다.
 */
describe('접힌 아코디언', () => {
  function readSections(doc: unknown) {
    const fn = new Function(`${collectorSource()}; return readSections;`)() as (
      d: unknown,
    ) => { h: string; t: string }[];
    return fn(doc);
  }

  function node(tag: string, text: string, sel: string[] = []) {
    const self: Record<string, unknown> = {
      tagName: tag.toUpperCase(),
      textContent: text,
      nextElementSibling: null,
      parentElement: null,
      matches: (q: string) => sel.some((x) => q.includes(x)),
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    return self;
  }

  it('본문 자리에 옆 항목 제목이 오면 담지 않는다', () => {
    const care = node('h3', 'Materials & Care', ['h3']);
    const fit = node('h3', 'Size & Fit', ['h3']);
    care.nextElementSibling = fit;
    const doc = {
      querySelectorAll: (q: string) => (q.includes('h2,h3') ? [care, fit] : []),
    };
    expect(readSections(doc)).toEqual([]);
  });

  it('진짜 본문은 담는다', () => {
    const care = node('h3', 'Materials & Care', ['h3']);
    const body = node('div', '나일론 100%. 단독 세탁.');
    care.nextElementSibling = body;
    const doc = {
      querySelectorAll: (q: string) => (q.includes('h2,h3') ? [care] : []),
    };
    expect(readSections(doc)).toEqual([{ h: 'Materials & Care', t: '나일론 100%. 단독 세탁.' }]);
  });

  it('펼치기 버튼만 누른다 — 장바구니·검색은 건드리지 않는다', () => {
    const clicked: string[] = [];
    const btn = (label: string) => ({
      getAttribute: (k: string) => (k === 'aria-label' ? label : null),
      textContent: label,
      click: () => clicked.push(label),
    });
    const fn = new Function(`${collectorSource()}; return expandSections;`)() as (
      d: unknown,
    ) => Promise<void>;
    fn({
      querySelectorAll: () => [btn('Materials & Care'), btn('Open cart'), btn('Search')],
    });
    expect(clicked).toEqual(['Materials & Care']);
  });
});


/*
 * 실측 2026-09-04: 캐나다구스 435행·폴로 439행이 **품절 0건**으로 들어왔다.
 * 공식몰에서 품절인 사이즈까지 재고 있음으로 기록된 것이다 — 없는 재고를 파는 쪽이라
 * 가장 나쁘다. 캐나다구스는 품절을 이 속성 하나로만 말한다:
 *   <a data-id="Size-swatch" aria-label="S" data-orderable="false" role="radio">
 * disabled 도 aria-disabled 도 없고 클래스는 emotion 해시(css-19sd6l6)라 뜻이 없다.
 */
describe('품절 판정', () => {
  function readDoc(nodes: unknown[]) {
    const fn = new Function(`${collectorSource()}; return readDoc;`)() as (
      d: unknown,
      w: unknown,
    ) => { dom: { sizes: { label: string; available: boolean }[] } };
    return fn(
      {
        title: '',
        images: [],
        body: { textContent: '' },
        querySelector: () => null,
        querySelectorAll: (sel: string) => (sel.startsWith('button,') ? nodes : []),
      },
      { location: { href: PAGE } },
    );
  }

  const size = (label: string, orderable: string) => {
    const attrs: Record<string, string> = {
      'aria-label': label,
      'data-orderable': orderable,
      role: 'radio',
    };
    return {
      tagName: 'A',
      className: 'chakra-button css-epaelk',
      textContent: label,
      outerHTML: `<a data-orderable="${orderable}">${label}</a>`,
      getAttribute: (k: string) => attrs[k] ?? null,
      querySelector: () => null,
      querySelectorAll: () => [],
      parentElement: null,
    };
  };

  it('data-orderable="false" 는 품절이다', () => {
    const out = readDoc([size('XS', 'true'), size('S', 'false'), size('M', 'true')]);
    expect(out.dom.sizes).toEqual([
      { label: 'XS', available: true, selected: false },
      { label: 'S', available: false, selected: false },
      { label: 'M', available: true, selected: false },
    ]);
  });

  it('3XL 처럼 표기가 다른 사이즈도 같은 규칙이다', () => {
    const out = readDoc([size('3XL', 'false')]);
    expect(out.dom.sizes[0]).toMatchObject({ label: 'XXXL', available: false });
  });
});

describe('확장 — 화면에서 사이즈를 못 읽으면 색상 전용 페이지를 읽는다', () => {
  /*
   * 실측 2026-10-06. 랄프로렌 대표 페이지는 색상이 많으면 JSON-LD 에서 사이즈를 빼고,
   * 화면 읽기도 랄프로렌에서 사이즈 0개다. 남은 출처가 색상 전용 주소인데, 처음엔
   * 이 길을 목록수집 북마클릿에만 넣었다. 3시간마다 실제로 도는 건 확장이라
   * 고친 뒤에도 세 스웨터가 그대로 사이즈 없이 들어왔다.
   */
  const SELF = 'https://www.ralphlauren.ca/x/625239.html';
  const parent = JSON.stringify({
    '@type': 'ProductGroup',
    name: 'Cable-Knit Wool-Cashmere Sweater',
    hasVariant: [
      { color: 'Polo Black', url: 'https://www.ralphlauren.ca/x/0045952611.html' },
      { color: 'Hunter Navy', url: 'https://www.ralphlauren.ca/x/0045952678.html' },
    ],
  });
  const doc = {
    title: 'Cable-Knit Wool-Cashmere Sweater',
    querySelectorAll: (sel: string) => (sel.indexOf('ld+json') >= 0 ? [{ textContent: parent }] : []),
    querySelector: () => null,
    body: { textContent: '' },
  };
  const win = { location: { href: SELF, pathname: '/x/625239.html' } };

  it('색상 페이지의 JSON-LD 를 결과에 싣는다', async () => {
    const opened: string[] = [];
    const collect = new Function(
      'window',
      'document',
      '__opened',
      `${collectorSource()}\n${COLLECTOR_TAIL}
       ldFromFrame = function (url, cb) { __opened.push(url); cb(['{"@type":"Product"}']); };
       COLOUR_GAP_MS = 0;
       return window.__rickyCollect;`,
    )(win, doc, opened) as (w: boolean, i: boolean) => Promise<{ colourJsonld?: Array<{ colour: string }> }>;

    const out = await collect(false, false);
    expect(opened).toEqual([
      'https://www.ralphlauren.ca/x/0045952611.html',
      'https://www.ralphlauren.ca/x/0045952678.html',
    ]);
    expect(out.colourJsonld?.map((c) => c.colour)).toEqual(['Polo Black', 'Hunter Navy']);
  });

  it('background 가 결과를 버리지 않고 넘긴다', () => {
    // 수집기가 담아도 여기서 빠뜨리면 캡처 파일에 안 실린다. 실제로 probe 가 그렇게 빠져 있다.
    expect(BACKGROUND_SOURCE).toContain('colourJsonld: r.colourJsonld');
  });
});

describe('ldHasSizes — 색상을 눌러 볼 필요가 있나', () => {
  /*
   * 템플릿 문자열 안의 정규식은 `\d` 가 `d` 로 먹혀도 **문법은 멀쩡하다.** 실제로 이번에
   * `\/` 와 `\d` 가 먹혔고, 문법 오류로 드러났기에 망정이지 뜻만 틀어졌으면 조용히 지나갔다.
   * 그래서 문법이 아니라 판정을 시험한다.
   */
  const ldHasSizes = new Function(`${collectorSource()}; return ldHasSizes;`)() as (l: string[]) => boolean;
  const group = (variants: object[]) => [JSON.stringify({ '@type': 'ProductGroup', name: 'X', hasVariant: variants })];

  it('캐나다구스 Shopify 이름에 사이즈가 있으면 참 — 색상을 누르지 않는다', () => {
    expect(ldHasSizes(group([{ name: 'Langford Parka - Atlantic Nvy 63 / XS', offers: {} }]))).toBe(true);
    expect(ldHasSizes(group([{ name: 'Freestyle Crew Vest - Graphite 66 / 3XL', offers: {} }]))).toBe(true);
    expect(ldHasSizes(group([{ name: 'Lodge Hoody - Black 61 / 10', offers: {} }]))).toBe(true);
  });

  it('랄프로렌처럼 색상만 오면 거짓 — 그때는 눌러 봐야 한다', () => {
    expect(ldHasSizes(group([{ color: 'Polo Black', url: 'u' }, { color: 'Hunter Navy', url: 'v' }]))).toBe(false);
  });

  it('color·size 칸이 있으면 참', () => {
    expect(ldHasSizes(group([{ color: 'Black', size: 'M' }]))).toBe(true);
  });

  it('이름에 슬래시가 있어도 끝이 사이즈가 아니면 거짓', () => {
    expect(ldHasSizes(group([{ name: 'Tote - Brass / Black', offers: {} }]))).toBe(false);
  });
});

describe('withinBrandShare — 신규 상품은 브랜드별로 회차마다 정해진 몫만 연다', () => {
  it('브랜드마다 따로 센다', () => {
    const used = new Map<string, number>();
    const take = (b: string) => withinBrandShare(used, b, 2);
    expect([take('lululemon'), take('lululemon'), take('lululemon')]).toEqual([true, true, false]);
    expect(take('polo')).toBe(true);
  });
});

describe('사이트별 한도 — 룰루레몬을 연달아 열지 않는다 (2026-12-14)', () => {
  type T = { url: string };
  const host = (u: string) => new URL(u).host;
  const capPerHost = extract<(l: T[], lim: Record<string, { maxPerRun: number }>, h: typeof host) => T[]>('capPerHost');
  const interleaveByHost = extract<(l: T[], h: typeof host) => T[]>('interleaveByHost');
  const lulu = (i: number) => ({ url: `https://shop.lululemon.com/p/${i}` });
  const cg = (i: number) => ({ url: `https://www.canadagoose.com/p/${i}` });

  it('한도를 넘는 것은 뒤쪽(최근에 읽은 것)부터 뺀다', () => {
    const list = [lulu(1), cg(1), lulu(2), lulu(3), cg(2)];
    const out = capPerHost(list, { 'shop.lululemon.com': { maxPerRun: 2 } }, host);
    expect(out.map((t) => t.url)).toEqual([lulu(1), cg(1), lulu(2), cg(2)].map((t) => t.url));
  });

  it('한도가 없는 사이트는 건드리지 않는다', () => {
    const list = [cg(1), cg(2), cg(3)];
    expect(capPerHost(list, {}, host)).toEqual(list);
  });

  it('사이트를 번갈아 세우고, 사이트 안의 순서는 지킨다', () => {
    const out = interleaveByHost([lulu(1), lulu(2), lulu(3), cg(1), cg(2)], host);
    expect(out.map((t) => t.url)).toEqual([lulu(1), cg(1), lulu(2), cg(2), lulu(3)].map((t) => t.url));
  });

  it('상품 JSON-LD 없이 열린 페이지는 실패로 올리되 404 화면은 빼 둔다 (2026-12-22)', () => {
    expect(BACKGROUND_SOURCE).toContain('if (!got.error && !notFound && !hasProductJsonld(got.jsonld)) got.error = NO_PRODUCT_REASON;');
    // 가져오기가 '차단' 이라는 말로 사이트 차단을 가른다 — 이 사유에 들어가면 안 된다
    const reason = /const NO_PRODUCT_REASON = '([^']+)'/.exec(BACKGROUND_SOURCE)?.[1] ?? '';
    expect(reason).not.toBe('');
    expect(/막았다|access denied|차단/i.test(reason)).toBe(false);
  });

  it('룰루레몬 한도가 배경 스크립트에 실제로 걸려 있다', () => {
    expect(BACKGROUND_SOURCE).toMatch(/'shop\.lululemon\.com': \{ maxPerRun: 10, minGapMs: 45000 \}/);
    expect(BACKGROUND_SOURCE).toContain('interleaveByHost(capped, hostOf)');
  });
});

describe('패시브 수집 모드 — 직접 연 공식몰 상품 페이지 자동 수집', () => {
  const isPassiveUrl = new Function(
    `${AUTH_WALL_SOURCE}\n${BACKGROUND_SOURCE.slice(BACKGROUND_SOURCE.indexOf('function isPassiveUrl('), BACKGROUND_SOURCE.indexOf('\n/** JSON-LD 블록'))}\nreturn isPassiveUrl;`,
  )() as (url: string) => boolean;
  const hasProductJsonld = extract<(j: string[]) => boolean>('hasProductJsonld');
  const upsertPassiveBuffer = new Function(
    `${BACKGROUND_SOURCE.slice(BACKGROUND_SOURCE.indexOf('function canonicalPathKey('), BACKGROUND_SOURCE.indexOf('\nasync function isPassiveEnabled('))}\nreturn upsertPassiveBuffer;`,
  )() as <T extends { url: string; dom?: { selectedColour?: string | null } }>(buf: T[], item: T) => T[];

  it('공식몰 상품 상세 경로만 통과시키고, 카테고리·로그인·결제·외부 사이트는 걸러 낸다', () => {
    expect(isPassiveUrl('https://shop.lululemon.com/en-ca/p/define-jacket-nulu/hnsjuvo8dn?color=71917')).toBe(true);
    expect(isPassiveUrl('https://www.ralphlauren.ca/women-clothing/cable-knit/100058330.html')).toBe(true);
    expect(isPassiveUrl('https://www.canadagoose.com/en-ca/products/langford-parka-2052m?variant=123')).toBe(true);
    expect(isPassiveUrl('https://ca.tumi.com/en/p/brief-pack-01173471041/')).toBe(true);
    // 카테고리·검색·로그인·결제·외부 사이트는 차단 (규칙 8)
    expect(isPassiveUrl('https://shop.lululemon.com/en-ca/c/womens-leggings')).toBe(false);
    expect(isPassiveUrl('https://shop.lululemon.com/en-ca/checkout')).toBe(false);
    expect(isPassiveUrl('https://shop.lululemon.com/en-ca/p/login/prod123')).toBe(false);
    expect(isPassiveUrl('https://www.google.com/search?q=lululemon')).toBe(false);
    expect(isPassiveUrl('chrome://extensions')).toBe(false);
  });

  it('Product 또는 ProductGroup JSON-LD 가 있을 때만 유효한 상품 페이지로 인정한다', () => {
    expect(hasProductJsonld([JSON.stringify({ '@type': 'Product', name: 'Define Jacket' })])).toBe(true);
    expect(hasProductJsonld([JSON.stringify({ '@graph': [{ '@type': 'ProductGroup', name: 'Align' }] })])).toBe(true);
    expect(hasProductJsonld([JSON.stringify({ '@type': 'Organization', name: 'lululemon' })])).toBe(false);
    expect(hasProductJsonld([])).toBe(false);
    expect(hasProductJsonld(['{broken'])).toBe(false);
  });

  it('같은 상품이라도 색상을 바꿔 열면 둘 다 남기고, 같은 색상은 최신 값으로 덮어쓴다', () => {
    const a = { url: 'https://shop.lululemon.com/en-ca/p/define/prod1?color=0001', title: 'v1', dom: { selectedColour: 'Black' } };
    const b = { url: 'https://shop.lululemon.com/en-ca/p/define/prod1?color=0002', title: 'v1', dom: { selectedColour: 'Navy' } };
    const a2 = { url: 'https://shop.lululemon.com/en-ca/p/define/prod1?color=0001', title: 'v2', dom: { selectedColour: 'Black' } };
    const s1 = upsertPassiveBuffer([], a);
    const s2 = upsertPassiveBuffer(s1, b);
    const s3 = upsertPassiveBuffer(s2, a2);
    expect(s3).toHaveLength(2);
    expect(s3[0]!.title).toBe('v2');
    expect(s3[1]!.dom?.selectedColour).toBe('Navy');
  });

  it('패시브 수집기는 읽기 전용 함수(__rickyCollectPassive)를 제공한다', () => {
    const js = `${collectorSource()}\n${COLLECTOR_TAIL}`;
    expect(js).toContain('window.__rickyCollectPassive');
    // 패시브 함수 본문 안에는 색상 클릭(readColours)·아코디언 펼치기(expandSections)가 없다
    const passiveBody = COLLECTOR_TAIL.slice(COLLECTOR_TAIL.indexOf('window.__rickyCollectPassive'));
    expect(passiveBody).not.toContain('readColours');
    expect(passiveBody).not.toContain('expandSections');
    expect(passiveBody).not.toContain('readColourPages');
  });

  it('직접 연 탭을 패시브로 모아 저장하면 확장 봉투 형식으로 내려받고 배지·lastRead 를 갱신한다', async () => {
    const url = 'https://shop.lululemon.com/en-ca/p/define-jacket-nulu/hnsjuvo8dn?color=71917';
    const store: Record<string, unknown> = {};
    const badges: string[] = [];
    const alarms: string[] = [];
    const saved: Array<{ source: string; targetsFp: string; codeFp: string; batch: Array<{ url: string; slug: string }> }> = [];

    const chrome = {
      runtime: {
        getURL: (p: string) => `chrome-extension://ricky/${p}`,
        onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener() {} },
      },
      alarms: {
        onAlarm: { addListener() {} },
        create: (name: string) => { alarms.push(name); },
        clear: async () => true,
      },
      action: {
        setBadgeText: async (o: { text: string }) => { badges.push(o.text); },
        setBadgeBackgroundColor: async () => {},
      },
      windows: { getAll: async () => [{ id: 1, focused: true }], get: async () => ({ id: 1 }), create: async () => ({ id: 2 }), remove: async () => {} },
      permissions: { contains: async () => true },
      storage: {
        local: {
          get: async (k: string) => ({ [k]: store[k] }),
          set: async (o: Record<string, unknown>) => { Object.assign(store, o); },
          remove: async (k: string) => { delete store[k]; },
        },
      },
      downloads: {
        download: async (o: { url: string }) => {
          saved.push(JSON.parse(decodeURIComponent(o.url.split(',').slice(1).join(','))));
          return 1;
        },
      },
      tabs: {
        create: async () => ({ id: 99 }),
        get: async () => ({ id: 42, url }),
        remove: async () => {},
        onUpdated: { addListener() {}, removeListener() {} },
      },
      scripting: {
        executeScript: async (o: { files?: string[] }) => {
          if (o.files) return [{ result: undefined }];
          return [{
            result: {
              title: 'Define Jacket *Nulu | lululemon Canada',
              jsonld: [JSON.stringify({ '@type': 'Product', name: 'Define Jacket *Nulu' })],
              dom: { selectedColour: 'Black', sizes: [{ label: '4', available: true, selected: false }] },
            },
          }];
        },
      },
    };
    const fetchStub = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ fp: 'tfp-1', targets: [{ url, slug: 'lululemon-define-jacket-nulu' }] }),
    });
    const api = new Function(
      'chrome', 'fetch',
      `${AUTH_WALL_SOURCE}\nconst BUY_ONLY_HOSTS=[];const TARGETS=[];const CAPTURE_VERSION=2;const TARGETS_FP='baked';const CODE_FP='cfp-1';\n${BACKGROUND_SOURCE}\nreturn { capturePassiveTab, flushPassive };`,
    )(chrome, fetchStub) as {
      capturePassiveTab: (tabId: number, expectedUrl: string) => Promise<void>;
      flushPassive: (why: string) => Promise<{ ok: boolean; count: number }>;
    };

    await api.capturePassiveTab(42, url);
    expect(badges.at(-1)).toBe('1');
    expect(alarms).toContain('ricky-passive-flush');
    expect((store.lastRead as Record<string, number>)[url]).toBeGreaterThan(0);

    const flushed = await api.flushPassive('수동');
    expect(flushed).toEqual({ ok: true, count: 1 });
    expect(badges.at(-1)).toBe('');
    expect(saved).toHaveLength(1);
    expect(saved[0]!.source).toBe('extension');
    expect(saved[0]!.targetsFp).toBe('tfp-1');
    expect(saved[0]!.codeFp).toBe('cfp-1');
    expect(saved[0]!.batch[0]!.slug).toBe('lululemon-define-jacket-nulu');
  });

  it('팝업에 패시브 토글과 즉시 저장 버튼이 있다', () => {
    expect(POPUP_JS).toContain("type: 'passiveToggle'");
    expect(POPUP_JS).toContain("type: 'passiveFlush'");
  });

  it('실패 상품은 직접 열기 큐에 쌓이고 알림을 띄우며, 패시브 수집되면 자동으로 빠진다', async () => {
    const urlA = 'https://shop.lululemon.com/en-ca/p/define-jacket-nulu/hnsjuvo8dn?color=71917';
    const urlB = 'https://shop.lululemon.com/en-ca/p/align-pant-2/i4goprzy85?color=79705';
    const store: Record<string, unknown> = {};
    const badges: Array<{ text: string; color?: string }> = [];
    const notifications: Array<{ id: string; title: string; message: string; iconUrl: string }> = [];
    const openedUserTabs: string[] = [];
    let notifyClickHandler: ((id: string) => Promise<void>) | null = null;
    let currentTabUrl = urlA;
    let tabCounter = 10;

    const chrome = {
      runtime: {
        getURL: (p: string) => `chrome-extension://ricky/${p}`,
        onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener() {} },
      },
      alarms: { onAlarm: { addListener() {} }, create() {}, clear: async () => true },
      action: {
        setBadgeText: async (o: { text: string }) => { badges.push({ text: o.text }); },
        setBadgeBackgroundColor: async (o: { color: string }) => {
          if (badges.length) badges[badges.length - 1]!.color = o.color;
        },
      },
      notifications: {
        create: async (id: string, opts: { title: string; message: string; iconUrl: string }) => {
          notifications.push({ id, ...opts });
        },
        clear: async () => true,
        onClicked: { addListener(fn: (id: string) => Promise<void>) { notifyClickHandler = fn; } },
      },
      windows: {
        getAll: async () => [{ id: 1, focused: true }],
        get: async () => ({ id: 1 }),
        create: async () => ({ id: 2 }),
        update: async () => {},
        remove: async () => {},
      },
      permissions: { contains: async () => true },
      storage: {
        local: {
          get: async (k: string) => ({ [k]: store[k] }),
          set: async (o: Record<string, unknown>) => { Object.assign(store, o); },
          remove: async (k: string) => { delete store[k]; },
        },
      },
      downloads: { download: async () => 1 },
      tabs: {
        create: async (o: { url: string; active: boolean }) => {
          if (o.active) openedUserTabs.push(o.url);
          currentTabUrl = o.url;
          tabCounter += 1;
          return { id: tabCounter };
        },
        get: async () => ({ id: tabCounter, url: currentTabUrl }),
        remove: async () => {},
        onUpdated: { addListener() {}, removeListener() {} },
      },
      scripting: {
        executeScript: async (o: { files?: string[]; func?: () => unknown }) => {
          if (o.files) return [{ result: undefined }];
          // runOnce 에서는 Access Denied 를 돌려주고, 패시브 수집에서는 정상 상품을 돌려준다
          const fnSrc = String(o.func || '');
          if (fnSrc.includes('__rickyCollectPassive')) {
            return [{
              result: {
                title: 'Define Jacket *Nulu | lululemon Canada',
                jsonld: [JSON.stringify({ '@type': 'Product', name: 'Define Jacket *Nulu' })],
                dom: { selectedColour: 'Black', sizes: [] },
              },
            }];
          }
          return [{ result: { title: 'Access Denied', jsonld: [], dom: { sizes: [] } } }];
        },
      },
    };
    const fetchStub = async (u: string) => {
      if (u.endsWith('targets.json')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            fp: 'tfp-2',
            targets: [
              { url: urlA, slug: 'define', brand: 'lululemon', name: 'Define Jacket' },
              { url: urlB, slug: 'align', brand: 'lululemon', name: 'Align Pant' },
            ],
          }),
        };
      }
      return { ok: false, status: 404, text: async () => '' };
    };
    const src = BACKGROUND_SOURCE
      .replace('const RENDER_MS = 7000;', 'const RENDER_MS = 1;')
      .replace('const GAP_MS = 4000;', 'const GAP_MS = 1;')
      .replace('minGapMs: 45000', 'minGapMs: 1');
    const api = new Function(
      'chrome', 'fetch',
      `${AUTH_WALL_SOURCE}\nconst BUY_ONLY_HOSTS=[];const TARGETS=[];const CAPTURE_VERSION=2;const TARGETS_FP='baked';const CODE_FP='cfp-2';\n${src}\nreturn { runOnce, capturePassiveTab };`,
    )(chrome, fetchStub) as {
      runOnce: (why: string) => Promise<void>;
      capturePassiveTab: (tabId: number, expectedUrl: string) => Promise<void>;
    };

    // 1) 자동 수집이 Access Denied 로 막히면 두 상품 모두 직접 열기 큐에 들어가고 알림이 뜬다
    await api.runOnce('시험');
    const q1 = store.manualQueue as Array<{ url: string; name: string }>;
    expect(q1.map((x) => x.url)).toEqual([urlA, urlB]);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.message).toContain('룰루레몬 2건');
    expect(notifications[0]!.iconUrl).toBe('chrome-extension://ricky/icon-128.png');
    expect(badges.at(-1)).toEqual({ text: '2', color: '#e8005d' });

    // 2) 데스크톱 알림을 클릭하면 첫 실패 상품이 활성 탭으로 열린다
    expect(notifyClickHandler).not.toBeNull();
    await notifyClickHandler!('ricky-manual-needed');
    expect(openedUserTabs).toEqual([urlA]);

    // 3) 열린 탭에서 패시브 수집이 성공하면 첫 상품은 실패 큐에서 자동으로 빠진다
    currentTabUrl = urlA;
    await api.capturePassiveTab(999, urlA);
    const q2 = store.manualQueue as Array<{ url: string }>;
    expect(q2.map((x) => x.url)).toEqual([urlB]);
  });

  it('직접 열기로 연 상품이 새 주소로 넘어가도 목록에서 빠지고 목록 주소로 저장된다 (룰루레몬 2026-12-16)', async () => {
    const oldUrl = 'https://shop.lululemon.com/en-ca/p/hair-accessories/Extra-Large-Claw-Hair-Clip/_/prod11440065';
    const newUrl = 'https://shop.lululemon.com/en-ca/p/extra-large-claw-hair-clip/swhqhnqjwm';
    const otherUrl = 'https://shop.lululemon.com/en-ca/p/some-other-thing/abcdefghij';
    const store: Record<string, unknown> = {
      manualQueue: [{ url: oldUrl, slug: 'clip', brand: 'lululemon', name: 'Extra Large Claw Hair Clip', reason: 'x', at: '2026-12-16T00:00:00Z' }],
    };
    let currentTabUrl = '';
    const chrome = {
      runtime: { getURL: (p: string) => `chrome-extension://ricky/${p}`, onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener() {} } },
      alarms: { onAlarm: { addListener() {} }, create() {}, clear: async () => true },
      action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
      notifications: { create: async () => {}, clear: async () => true, onClicked: { addListener() {} } },
      windows: { getAll: async () => [{ id: 1, focused: true }], get: async () => ({ id: 1 }), create: async () => ({ id: 2 }), update: async () => {}, remove: async () => {} },
      permissions: { contains: async () => true },
      storage: { local: {
        get: async (k: string) => ({ [k]: store[k] }),
        set: async (o: Record<string, unknown>) => { Object.assign(store, o); },
        remove: async (k: string) => { delete store[k]; },
      } },
      downloads: { download: async () => 1 },
      tabs: {
        create: async (o: { url: string }) => { currentTabUrl = o.url; return { id: 42, windowId: 1 }; },
        get: async () => ({ id: 42, url: currentTabUrl }),
        remove: async () => {},
        onUpdated: { addListener() {}, removeListener() {} },
      },
      scripting: {
        executeScript: async (o: { files?: string[] }) => o.files ? [{ result: undefined }] : [{
          result: { title: 'Extra Large Claw Hair Clip | lululemon Canada', jsonld: [JSON.stringify({ '@type': 'ProductGroup', name: 'Extra Large Claw Hair Clip' })], dom: { sizes: [] } },
        }],
      },
    };
    const fetchStub = async (u: string) => u.endsWith('targets.json')
      ? { ok: true, status: 200, json: async () => ({ fp: 'tfp-3', targets: [{ url: oldUrl, slug: 'clip', brand: 'lululemon', name: 'Extra Large Claw Hair Clip' }] }) }
      : { ok: false, status: 404, text: async () => '' };
    const api = new Function(
      'chrome', 'fetch',
      `${AUTH_WALL_SOURCE}\nconst BUY_ONLY_HOSTS=[];const TARGETS=[];const CAPTURE_VERSION=2;const TARGETS_FP='baked';const CODE_FP='cfp-3';\n${BACKGROUND_SOURCE}\nreturn { capturePassiveTab, openUserTab };`,
    )(chrome, fetchStub) as { capturePassiveTab: (id: number, u: string) => Promise<void>; openUserTab: (u: string) => Promise<void> };

    await api.openUserTab(oldUrl);
    currentTabUrl = newUrl; // 공식몰이 301 로 새 주소로 넘긴다
    await api.capturePassiveTab(42, newUrl);
    expect(store.manualQueue).toEqual([]);
    const buf = store.passiveBuffer as Array<{ url: string; slug: string }>;
    expect(buf.map((b) => [b.url, b.slug])).toEqual([[oldUrl, 'clip']]);

    // 같은 탭에서 다른 상품으로 옮겨 가면 목록 주소를 붙이지 않는다
    currentTabUrl = otherUrl;
    await api.capturePassiveTab(42, otherUrl);
    const buf2 = store.passiveBuffer as Array<{ url: string; slug: string }>;
    expect(buf2.find((b) => b.url === otherUrl)?.slug).toBe('');
  });

  it('팝업에 직접 열기 목록과 알림 권한이 들어 있다', () => {
    expect(POPUP_JS).toContain("type: 'openManualUrl'");
    expect(POPUP_JS).toContain("type: 'clearManualQueue'");
    const m = JSON.parse(manifest({ hosts: ['https://shop.lululemon.com/*'], version: '1.0.0.0' }));
    expect(m.permissions).toContain('notifications');
  });
});
