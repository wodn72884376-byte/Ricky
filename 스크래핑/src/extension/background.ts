/**
 * 확장의 배경 스크립트(서비스 워커) 소스.
 *
 * 문자열로 들고 있는 이유는 북마클릿과 같다 — 번들러를 하나 더 들이지 않고
 * 추출 코드(`collectorSource()`)를 그대로 이어 붙이기 위해서다.
 *
 * ## 정중함 (CLAUDE.md 규칙 8)
 * - 상품 사이에 지연을 둔다. 한 번에 여는 탭은 **하나**다.
 * - **robots.txt 를 브라우저 안에서 직접 읽어** 막힌 경로는 건너뛴다.
 *   서버에서는 캐나다구스 robots.txt 가 429 라 읽지 못했다 — 브라우저 세션에서는
 *   읽힌다. 못 읽으면 그 호스트는 **건드리지 않는다**(모르면 안 하는 쪽).
 * - 로그인·결제 영역은 어떤 경우에도 열지 않는다. 대상은 카탈로그가 준 상품 URL 뿐이다.
 *
 * ## 왜 배경 탭인가
 * iframe 은 X-Frame-Options 로 막히는 사이트가 많고, fetch 는 화면 상태(품절 버튼)를
 * 알 수 없다. 실제 탭에서 렌더된 화면을 읽어야 북마클릿과 같은 결과가 나온다.
 */
export const BACKGROUND_SOURCE = String.raw`
const ALARM = 'ricky-collect';

/** 기본 주기. 재고 신선도 임계(6시간)에 맞춘다 — 더 자주 돌 이유가 없다. */
const DEFAULT_HOURS = 6;
/** 상품 사이 간격(ms). 사람이 훑는 속도보다 느리게 둔다. */
const GAP_MS = 4000;
/** 페이지가 그려질 때까지 기다리는 시간(ms). */
const RENDER_MS = 7000;
/**
 * 한 상품에 쓸 수 있는 최대 시간.
 * 색상 순회(최대 45초) + 색상 전용 페이지 읽기(최대 80초, collector.js) 보다 크게 둔다.
 * 여기 걸리면 상품이 통째로 '시간 초과'가 되는데, 하필 사이즈를 그 길로만 알 수 있는
 * 상품에서 그렇게 된다. 보통 상품은 이 시간을 쓰지 않는다 — 상한일 뿐이다.
 */
const READ_TIMEOUT_MS = 140000;
/** 탭이 다시 '불러오는 중'이 된 뒤 수집기가 살아 있는지 보기까지 기다리는 시간(ms). */
const NAV_SETTLE_MS = 1500;
/** 그 확인 자체에 쓰는 시간 상한(ms). 넘어가는 중인 페이지는 응답을 안 할 수 있다. */
const PROBE_TIMEOUT_MS = 3000;
/**
 * 한 회차에 여는 페이지 수의 천장. 사고(목록이 비정상적으로 불어남)가 나도 피해가 제한되도록.
 *
 * 예전엔 80 고정이었다. 대상 목록 뒤쪽의 신규 상품이 회차마다 잘려 한 번도 열리지 않았고
 * (실측 2026-11-15: 148개 중 68개), 상품이 늘면 재고 페이지까지 잘릴 참이었다 —
 * 재고 페이지가 잘리면 신선도 게이트(규칙 6)에 걸려 결제가 막힌다.
 * 이제 **목록에 실린 것은 전부 연다.** 신규 상품 수는 빌드가 브랜드별로 이미 줄여서
 * 넣는다(NEW_PER_BRAND, build.ts) — 그 숫자는 targets.json 만 바뀌므로 확장을 다시 불러오지 않아도 된다.
 */
const MAX_PER_RUN_CEILING = 400;

/** 실패·중단된 회차를 다시 시도하는 일회성 알람. 주기 알람(ALARM)과 따로 둔다. */
const RETRY_ALARM = 'ricky-retry';
/** 사이트가 봇 차단 페이지(Access Denied)를 돌려줬다. 리포트 '수집 실패' 표에 실린다. */
const DENIED_REASON = '사이트가 접속을 막았다 (Access Denied)';
const DEAD_RUN = '회차가 중단됐다 (탭이 닫혔거나 확장이 재시작됨)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[RICKY]', ...a);

/**
 * n 번째 재시도까지 기다릴 분. 다 쓰면 null — 다음 주기 알람에 맡긴다.
 *
 * 실측(2026-11-07): PC 를 켜자 밀린 주기 알람이 바로 울렸는데 크롬이 아직 창 없이
 * 떠 있어 'No current window' 로 실패했고, 다시 시도하지 않아 3시간을 그냥 기다렸다.
 * 그 사이 전 상품이 6시간 신선도를 넘겨 판매가 닫혔다.
 */
function retryDelayMinutes(attempt) {
  const steps = [5, 15, 30];
  return attempt >= 0 && attempt < steps.length ? steps[attempt] : null;
}

async function scheduleRetry(why) {
  const { retries } = await chrome.storage.local.get('retries');
  const attempt = retries || 0;
  const delay = retryDelayMinutes(attempt);
  if (delay === null) {
    // 다 썼다. 횟수를 되돌려 두면 다음 주기 회차가 실패할 때 다시 세 번을 쓴다.
    await chrome.storage.local.set({ retries: 0 });
    await setState({ nextRetryAt: null });
    log('재시도를 다 썼다 — 다음 주기까지 기다린다', why);
    return;
  }
  await chrome.storage.local.set({ retries: attempt + 1 });
  chrome.alarms.create(RETRY_ALARM, { delayInMinutes: delay });
  await setState({ nextRetryAt: new Date(Date.now() + delay * 60000).toISOString() });
  log('재시도 예약', delay + '분 뒤', why);
}

async function clearRetry() {
  await chrome.alarms.clear(RETRY_ALARM);
  await chrome.storage.local.set({ retries: 0 });
  await setState({ nextRetryAt: null });
}

// ── 수집 창 ─────────────────────────────────────────────────────
/*
 * 탭을 열 창. 크롬은 창 없이도 떠 있을 수 있다(부팅 직후 백그라운드 실행, 창을 다 닫은 뒤).
 * 그때 windowId 없이 tabs.create 를 부르면 'No current window' 로 회차가 통째로 실패한다.
 * 창이 없으면 최소화된 창을 하나 만들고, 회차가 끝나면 그 창만 닫는다.
 */
let ownWindowId = null;

async function workWindowId() {
  if (ownWindowId !== null) {
    try { await chrome.windows.get(ownWindowId); return ownWindowId; } catch (e) { ownWindowId = null; }
  }
  const wins = await chrome.windows.getAll({ windowTypes: ['normal'] });
  if (wins.length > 0) return (wins.find((w) => w.focused) || wins[0]).id;
  const created = await chrome.windows.create({ focused: false, state: 'minimized' });
  ownWindowId = created.id;
  log('열린 창이 없어 최소화된 창을 만들었다');
  return ownWindowId;
}

async function closeOwnWindow() {
  if (ownWindowId === null) return;
  try { await chrome.windows.remove(ownWindowId); } catch (e) {}
  ownWindowId = null;
}

async function setState(patch) {
  const cur = (await chrome.storage.local.get('state')).state || {};
  await chrome.storage.local.set({ state: { ...cur, ...patch } });
}

// ── robots.txt ──────────────────────────────────────────────────
/*
 * 호스트마다 한 번 읽어 캐시한다. 못 읽으면 그 호스트는 통째로 건너뛴다 —
 * 무엇이 허용됐는지 모르는 채로 두드리지 않는다.
 */
const robotsCache = new Map();

function parseRobots(text) {
  const rules = [];
  let applies = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === 'user-agent') applies = value === '*';
    else if (applies && (field === 'disallow' || field === 'allow')) {
      if (value) rules.push({ allow: field === 'allow', path: value });
    }
  }
  return rules;
}

function pathMatches(pattern, path) {
  // robots 의 * 와 $ 만 다룬다. 나머지 문자는 그대로 맞춘다.
  const rx = new RegExp(
    '^' +
      pattern
        .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\$$/, '$'),
  );
  return rx.test(path);
}

/**
 * robots.txt 를 탭으로 연다.
 *
 * 서비스워커의 fetch 는 **페이지 이동이 아니다.** 캐나다구스는 그 요청에
 * 429 + Kasada 챌린지를 주고, 그래서 대상 14건이 전부 '모름'으로 건너뛰어졌다.
 * 진짜 탭으로 이동하면 브라우저가 챌린지를 정상으로 처리한다.
 *
 * robots.txt 를 읽으려고 여는 것이므로 이 이동 자체는 robots 대상이 아니다.
 */
async function robotsViaTab(origin) {
  const tab = await chrome.tabs.create({ windowId: await workWindowId(), url: origin + '/robots.txt', active: false });
  try {
    await sleep(RENDER_MS);
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => document.body ? document.body.innerText : '',
    });
    const text = (res && res.result) || '';
    /*
     * 챌린지 페이지도 200 으로 온다. robots 처럼 생겼을 때만 믿는다 —
     * 아니면 '모름'으로 두고 건너뛴다. 잘못 읽고 여는 것보다 안 여는 게 낫다.
     */
    return /^\s*(user-agent|sitemap|allow|disallow)\s*:/im.test(text) ? text : null;
  } catch (e) {
    return null;
  } finally {
    try { await chrome.tabs.remove(tab.id); } catch (e) {}
  }
}

async function robotsAllows(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    try {
      const res = await fetch(u.origin + '/robots.txt', { credentials: 'omit' });
      // 404 는 "규칙 없음" 이다.
      if (res.status === 404) robotsCache.set(u.origin, []);
      else if (res.ok) robotsCache.set(u.origin, parseRobots(await res.text()));
      else {
        // 봇 방어가 서비스워커 fetch 를 막는 곳이 있다 — 탭으로 한 번 더 본다.
        const text = await robotsViaTab(u.origin);
        robotsCache.set(u.origin, text === null ? null : parseRobots(text));
      }
    } catch (e) {
      const text = await robotsViaTab(u.origin).catch(() => null);
      robotsCache.set(u.origin, text === null ? null : parseRobots(text));
    }
  }
  const rules = robotsCache.get(u.origin);
  if (rules === null) return null; // 모름
  // 가장 긴 규칙이 이긴다 (robots 표준)
  let best = null;
  for (const r of rules) {
    if (!pathMatches(r.path, u.pathname)) continue;
    if (!best || r.path.length > best.path.length) best = r;
  }
  return best ? best.allow : true;
}

// ── 로그인 벽 기억 ──────────────────────────────────────────────
/**
 * 로그인으로 넘어간 주소는 **하루 동안 다시 열지 않는다.**
 *
 * 한 번 걸린 주소는 다음 회차에도 대개 걸린다. 그대로 두면 3시간마다 로그인 화면을
 * 열게 된다 (CLAUDE.md 8번: 로그인 영역에 접근하지 않는다). 영원히 막지는 않는다 —
 * 실측(캐나다구스 2026-10-05~06)처럼 사이트가 이전하는 동안만 걸리는 경우가 있어서,
 * 막아 두면 고쳐진 뒤에도 그 브랜드가 조용히 빠진다. 하루 뒤 한 번 다시 본다.
 */
const AUTH_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const WALL_KEY = 'authWalled';

async function loadWalls() {
  try {
    const got = await chrome.storage.local.get(WALL_KEY);
    return (got && got[WALL_KEY]) || {};
  } catch (e) {
    return {};
  }
}

async function saveWalls(walls) {
  try { await chrome.storage.local.set({ [WALL_KEY]: walls }); } catch (e) {}
}

/*
 * 페이지마다 마지막으로 **제대로 읽은** 시각 (url → ms). 회차마다 오래 못 읽은 것부터 연다.
 *
 * 사이트가 한 회차에 열어 주는 페이지 수에 한계가 있다. 실측(2026-11-16 룰루레몬): 13번째쯤부터
 * Access Denied 였고, 목록 순서가 늘 같아서 **뒤쪽 페이지는 회차마다 같은 자리에서 막혔다** —
 * 재고 페이지 16개 뒤에 붙은 신규 상품 6개는 한 번도 열리지 않았다.
 * 순서를 '오래 못 읽은 순' 으로 두면 한 번도 안 읽은 신규 상품이 먼저 오고, 막혀서 못 읽은 재고
 * 페이지는 다음 회차 앞으로 온다. 차단을 뚫는 게 아니다(규칙 8) — 여는 수는 그대로고 순서만 돈다.
 */
const READ_KEY = 'lastRead';

async function loadLastRead() {
  try {
    const got = await chrome.storage.local.get(READ_KEY);
    return (got && got[READ_KEY]) || {};
  } catch (e) {
    return {};
  }
}

async function saveLastRead(m) {
  try { await chrome.storage.local.set({ [READ_KEY]: m }); } catch (e) {}
}

/** 오래 못 읽은 것부터. 같은 시각(둘 다 처음 등)이면 목록 순서를 지킨다 — sort 는 안정 정렬이다. */
function oldestFirst(list, lastRead) {
  return list.slice().sort((a, b) => (lastRead[a.url] || 0) - (lastRead[b.url] || 0));
}

// ── 한 상품 읽기 ────────────────────────────────────────────────
/**
 * 수집기를 넣은 **뒤에** 탭이 다른 문서로 넘어가는지 지켜본다.
 *
 * 실측 2026-10-06: 캐나다구스 19건 중 18건이 70초 시간 초과, 1건이
 * "Frame with ID 0 was removed". 넣을 때는 상품 페이지였는데 수집하는 사이에
 * Shopify 로그인으로 넘어간 것이다. 문서가 바뀌면 넣어 둔 수집기도 함께 사라져서
 * 결과가 영영 오지 않는다 — 기다려 봐야 시간 초과뿐이고, 그동안 로그인 화면에 머문다.
 *
 * 같은 문서 안에서 주소만 바뀌는 사이트(SPA)도 있어서, '불러오는 중'만 보고
 * 끊지 않는다. 수집기가 아직 살아 있는지 물어보고, 사라졌을 때만 끝낸다.
 */
function watchNavigation(tabId) {
  let listener = null;
  const promise = new Promise((resolve) => {
    listener = (id, info) => {
      if (id !== tabId || info.status !== 'loading') return;
      setTimeout(async () => {
        const alive = await Promise.race([
          chrome.scripting.executeScript({
            target: { tabId },
            world: 'MAIN',
            func: () => typeof window.__rickyCollect,
          }).then((r) => !!(r && r[0] && r[0].result === 'function')).catch(() => false),
          sleep(PROBE_TIMEOUT_MS).then(() => false),
        ]);
        if (!alive) resolve({ navigated: true });
      }, NAV_SETTLE_MS);
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
  return { promise, stop: () => { try { chrome.tabs.onUpdated.removeListener(listener); } catch (e) {} } };
}

/** 탭이 지금 어디에 있나. 못 읽으면 빈 문자열이다. */
async function tabUrl(tabId) {
  try {
    const t = await chrome.tabs.get(tabId);
    return (t && (t.url || t.pendingUrl)) || '';
  } catch (e) {
    return '';
  }
}

/**
 * 한 상품을 읽는다. **반드시 끝난다.**
 *
 * 사람이 수집 중인 탭을 닫으면 색상 순회 promise 가 영영 결말이 나지 않는다 —
 * 실측: 16/29 에서 회차가 통째로 붙잡혀 정지도 안 먹고 버튼도 안 풀렸다.
 * 한 상품이 회차 전체를 볼모로 잡게 두지 않는다.
 */
async function readOne(target) {
  const tab = await chrome.tabs.create({ windowId: await workWindowId(), url: target.url, active: false });
  let timer = null;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), READ_TIMEOUT_MS);
  });
  let watch = null;
  try {
    await sleep(RENDER_MS);

    /*
     * **읽기 전에 어디에 와 있는지 본다.**
     *
     * 실측 2026-10-05: 캐나다구스 상품 19건이 전부 Shopify 로그인 화면으로 넘어갔다.
     * 그런데 주입한 수집기는 그 화면에서 상품이 나타나기를 기다렸고, 19건이 전부
     * 70초 시간 초과로 끝났다 — 22분이다. 그 22분 동안 **우리는 로그인 화면 위에
     * 있었다.** 느린 것보다 그게 문제다 (CLAUDE.md 8번: 로그인·결제 영역 접근 금지).
     *
     * 아무것도 주입하지 않고 물러난다. 로그인은 하지 않는다.
     */
    const landed = await tabUrl(tab.id);
    if (wentElsewhere(target.url, landed)) {
      return { url: target.url, slug: target.slug, jsonld: [],
        error: isAuthUrl(landed) ? AUTH_WALL_REASON : '다른 주소로 넘어갔다 — 읽지 않는다' };
    }

    /*
     * 두 번에 나눠 주입한다.
     *   1) collector.js 를 파일로 넣어 window.__rickyCollect 를 정의한다.
     *      추출 코드는 문자열이라 func 으로 못 넘기고, 페이지 CSP 가 eval 을 막는
     *      사이트가 많아 new Function 도 못 쓴다. 파일 주입은 둘 다 피한다.
     *   2) 그 함수를 불러 결과(Promise)를 받는다. func 이 돌려준 Promise 는
     *      executeScript 가 기다려 준다 — 색상 순회가 비동기라 이게 필요하다.
     * MAIN 세계에 넣어야 페이지의 JSON-LD·DOM 을 그대로 본다.
     */
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      files: ['collector.js'],
    });
    watch = watchNavigation(tab.id);
    const raced = await Promise.race([
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: (want, wantImages) => window.__rickyCollect(want, wantImages),
        args: [target.needsDetails === true, target.needsImages === true],
      }),
      deadline,
      watch.promise,
    ]);
    if (raced && raced.navigated) {
      const now = await tabUrl(tab.id);
      return { url: target.url, slug: target.slug, jsonld: [],
        error: isAuthUrl(now) ? AUTH_WALL_REASON : '수집하는 사이에 페이지가 넘어갔다 — 읽지 않는다' };
    }
    if (raced && raced.timedOut) {
      return { url: target.url, slug: target.slug, jsonld: [], error: '시간 초과 (탭이 닫혔거나 응답 없음)' };
    }

    const res = raced[0];
    const r = res && res.result;
    if (!r) return { url: target.url, slug: target.slug, jsonld: [], error: '읽기 실패' };
    return { url: target.url, slug: target.slug, title: r.title, jsonld: r.jsonld, dom: r.dom, sections: r.sections, gallery: r.gallery, colourUrls: r.colourUrls, colourJsonld: r.colourJsonld, sizeProbe: r.sizeProbe };
  } catch (e) {
    /*
     * 넣는 순간 문서가 바뀌면 크롬이 "Frame with ID 0 was removed" 로 끊는다.
     * 크롬 문장을 그대로 보여 주면 무슨 일인지 모른다 — 어디로 갔는지 보고 말해 준다.
     */
    const now = await tabUrl(tab.id);
    if (now && wentElsewhere(target.url, now)) {
      return { url: target.url, slug: target.slug, jsonld: [],
        error: isAuthUrl(now) ? AUTH_WALL_REASON : '다른 주소로 넘어갔다 — 읽지 않는다' };
    }
    return { url: target.url, slug: target.slug, jsonld: [], error: String(e).slice(0, 120) };
  } finally {
    clearTimeout(timer);
    if (watch) watch.stop();
    try { await chrome.tabs.remove(tab.id); } catch (e) {}
  }
}

// ── 회차 ────────────────────────────────────────────────────────
let running = false;
/*
 * 정지 요청. 회차 중간에 켜지면 **다음 상품부터** 열지 않는다.
 * 열려 있는 탭을 중간에 끊지는 않는다 — 그 페이지는 이미 열었으므로,
 * 읽던 것을 버리면 남의 사이트만 두드리고 얻는 게 없다.
 */
let cancelled = false;

/*
 * 대상 목록은 회차마다 **targets.json 을 다시 읽는다.**
 *
 * 압축해제로 설치한 확장은 파일을 디스크에서 바로 읽는다. 감시 서비스가 관리자 화면에서
 * 새로 등록된 상품을 이 파일에 적어 두면, 확장을 다시 불러오지 않아도 다음 회차에 연다.
 * 못 읽으면 빌드할 때 심어 둔 목록(TARGETS)으로 돈다 — 목록이 없어서 멈추는 일은 없게.
 */
async function loadTargets() {
  try {
    const res = await fetch(chrome.runtime.getURL('targets.json'), { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json();
      if (j && Array.isArray(j.targets)) {
        return { list: j.targets, fp: j.fp || TARGETS_FP, max: Math.min(j.targets.length, MAX_PER_RUN_CEILING) };
      }
    }
  } catch (e) { log('targets.json 을 못 읽었다 — 심어 둔 목록으로 돈다', e); }
  return { list: TARGETS, fp: TARGETS_FP, max: Math.min(TARGETS.length, MAX_PER_RUN_CEILING) };
}

/*
 * 권한이 없는 사이트는 열지 않는다. 새 브랜드(새 사이트)가 목록에 들어오면 확장을
 * 한 번 다시 불러와야 권한이 생긴다 — 그 전까지는 건너뛰고 몇 건인지 남긴다.
 */
async function permitted(url) {
  try {
    if (!chrome.permissions || !chrome.permissions.contains) return true;
    return await chrome.permissions.contains({ origins: [new URL(url).origin + '/*'] });
  } catch (e) { return false; }
}

async function runOnce(reason) {
  if (running) { log('이미 도는 중'); return; }
  running = true;
  cancelled = false;
  const startedAt = new Date().toISOString();
  const { list: targets, fp: targetsFp, max: maxPerRun } = await loadTargets();
  await setState({ running: true, startedAt, reason, done: 0, total: targets.length });

  const out = [];
  const skipped = { robots: 0, unknown: 0 };
  /*
   * 신규 상품 이미지는 **한 번만** 걷는다. 그래서 한 번 실패하면 다음 회차에도
   * 같은 자리에서 실패하는데, 세지 않으면 아무 표시가 없다 —
   * 실측: 캐나다구스 5건이 전부 0장으로 왔고 회차는 '완료 37건' 이라고 적혔다.
   */
  const images = { want: 0, got: 0 };
  let done = 0;

  try {
    const walls = await loadWalls();
    const lastRead = await loadLastRead();
    const deniedHosts = new Set();
    for (const t of oldestFirst(targets, lastRead).slice(0, maxPerRun)) {
      if (cancelled) { log('정지 요청 — 여기까지'); break; }
      if (!(await permitted(t.url))) { skipped.noPermission = (skipped.noPermission || 0) + 1; continue; }
      const allowed = await robotsAllows(t.url);
      if (allowed === null) { skipped.unknown += 1; continue; }
      if (allowed === false) { skipped.robots += 1; continue; }

      const until = walls[t.url] || 0;
      if (until > Date.now()) {
        // 열지 않고 사유만 남긴다 — 리포트의 '수집 실패' 표에 그대로 실린다
        out.push({ url: t.url, slug: t.slug, jsonld: [],
          error: AUTH_WALL_REASON + ' (하루 쉬는 중 — ' + new Date(until).toLocaleString() + ' 이후 다시 본다)' });
        skipped.walled = (skipped.walled || 0) + 1;
        continue;
      }

      let host = '';
      try { host = new URL(t.url).host; } catch (e) { /* 주소가 깨졌으면 아래 readOne 이 실패를 남긴다 */ }
      if (host && deniedHosts.has(host)) {
        // 이번 회차에 이미 막힌 사이트다 — 열지 않는다. 계속 두드리면 차단이 길어진다
        out.push({ url: t.url, slug: t.slug, jsonld: [], error: DENIED_REASON + ' — 이번 회차는 이 사이트를 더 열지 않는다' });
        skipped.denied = (skipped.denied || 0) + 1;
        continue;
      }

      const got = await readOne(t);
      /*
       * 사이트가 접속을 막았다. 실측(2026-11-16 룰루레몬): 신규 상품을 연달아 열자 10번째쯤부터
       * 제목이 'Access Denied' 인 페이지만 왔는데, 확장은 남은 10페이지를 끝까지 열었다.
       * 차단을 뚫지 않는다(CLAUDE.md 규칙 8) — 그 회차에서는 그 사이트를 그만 연다.
       */
      if (!got.error && host && /^\s*access denied\s*$/i.test(got.title || '')) {
        got.error = DENIED_REASON;
        deniedHosts.add(host);
        log('접속 차단 — 이번 회차는 더 열지 않는다', host);
      }
      if (got.error === AUTH_WALL_REASON) walls[t.url] = Date.now() + AUTH_COOLDOWN_MS;
      else if (!got.error) delete walls[t.url];
      await saveWalls(walls);
      if (!got.error) {
        lastRead[t.url] = Date.now();
        await saveLastRead(lastRead);
      }
      out.push(got);
      if (t.needsImages === true) {
        images.want += 1;
        if (got.gallery && got.gallery.length) images.got += 1;
      }
      done += 1;
      await setState({ done });
      if (cancelled) break;
      await sleep(GAP_MS);
    }

    /*
     * 멈췄어도 받은 것은 저장한다. 수집을 해놓고 결과를 잃는 것이 가장 나쁘다 —
     * 다음 회차에 어차피 다시 열 것이므로 버릴 이유가 없다.
     */
    if (out.length > 0) {
      const payload = {
        v: CAPTURE_VERSION,
        /*
         * catalogFp 는 싣지 않는다. 그건 '북마클릿에 심긴 상품 목록' 을 보는 값이고
         * CLI 는 전 브랜드로 계산하는데 확장은 막힌 브랜드만 담아 **영영 안 맞는다** —
         * 실측: 확장이 수집할 때마다 "북마클릿이 낡았다" 가 떴다. 확장의 검사는 targetsFp 다.
         */
        targetsFp,
        // 확장 코드의 지문. 크롬에 옛 확장이 남아 있으면 가져오기가 알려 준다.
        codeFp: CODE_FP,
        source: 'extension',
        url: 'chrome-extension://ricky',
        title: 'RICKY 확장 수집',
        capturedAt: new Date().toISOString(),
        jsonld: [],
        batch: out,
      };
      await save(payload);
    }

    await setState({
      running: false,
      finishedAt: new Date().toISOString(),
      collected: out.length,
      skippedRobots: skipped.robots,
      skippedUnknown: skipped.unknown,
      skippedNoPermission: skipped.noPermission || 0,
      imagesWanted: images.want,
      imagesGot: images.got,
      stopped: cancelled,
      lastError: null,
    });
    log(cancelled ? '정지' : '완료', out.length, '건 · robots 제외', skipped.robots, '· robots 못읽음', skipped.unknown, '· 신규 이미지', images.got + '/' + images.want);
    // 끝까지 돌았거나 사람이 멈췄다 — 어느 쪽이든 다시 시도할 이유가 없다
    await clearRetry();
  } catch (e) {
    await setState({ running: false, lastError: String(e).slice(0, 200) });
    log('실패', e);
    await scheduleRetry(String(e));
  } finally {
    running = false;
    await closeOwnWindow();
  }
}

// ── 저장 ────────────────────────────────────────────────────────
/*
 * 서비스 워커에는 URL.createObjectURL 이 없어 data: URL 로 내려받는다.
 * 그런데 이 경로는 크롬 버전·정책에 따라 막힐 수 있고, **막히면 조용히 아무것도
 * 남지 않는다** — 수집을 다 해놓고 결과를 잃는 것이 가장 나쁘다.
 *
 * 그래서 항상 storage 에 먼저 담아 두고, 내려받기가 실패하면 팝업이 저장 버튼을
 * 띄운다(팝업에는 DOM 이 있어 blob 을 만들 수 있다).
 */
async function save(payload) {
  /*
   * 다운로드 폴더 아래 재고수집/ 에 저장한다 (CAPTURE_SUBDIR). 크롬이 이 이름을 무시하는
   * 경우가 실제로 있었다(2026-10-14~ : 다른 확장이 다운로드 이름을 가로채 '다운로드 (5).json'
   * 으로 저장됨) — 그래도 감시가 파일 내용으로 알아보고 옮긴다 (stock/adopt.ts).
   */
  const filename = '재고수집/ricky-stock-' + Date.now() + '.json';
  const json = JSON.stringify(payload);
  await chrome.storage.local.set({ pending: { filename, json } });

  try {
    await chrome.downloads.download({
      url: 'data:application/json;charset=utf-8,' + encodeURIComponent(json),
      filename,
      saveAs: false,
    });
    await chrome.storage.local.remove('pending');
    await setState({ pendingSave: false });
  } catch (e) {
    log('내려받기 실패 — 팝업에서 저장할 수 있게 남긴다', e);
    await setState({ pendingSave: true });
  }
}

// ── 타이머 ──────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(async () => {
  const { hours } = await chrome.storage.local.get('hours');
  await schedule(hours || DEFAULT_HOURS);
});
chrome.runtime.onStartup.addListener(async () => {
  const { hours } = await chrome.storage.local.get('hours');
  await schedule(hours || DEFAULT_HOURS);
});

async function schedule(hours) {
  await chrome.storage.local.set({ hours });
  await chrome.alarms.clear(ALARM);
  chrome.alarms.create(ALARM, { periodInMinutes: hours * 60 });
  await setState({ hours });
  log('주기', hours, '시간');
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === ALARM) runOnce('타이머');
  else if (a.name === RETRY_ALARM) runOnce('재시도');
});

/*
 * 서비스워커가 새로 떴는데 저장된 상태가 '도는 중'이면 그 회차는 죽은 것이다 —
 * 회차는 워커 메모리에서만 돈다. 실측(2026-11-06 20:44): 6/34 에서 끊긴 뒤
 * 팝업을 열기 전까지 아무도 몰랐고 다음 주기까지 수집이 없었다.
 * 깨어난 이유가 주기 알람이면 runOnce 가 먼저 running 을 세우므로 여기서 건너뛴다.
 */
chrome.storage.local.get('state').then(async (s) => {
  const st = s.state || {};
  if (st.running && !running) {
    await setState({ running: false, stopped: true, lastError: DEAD_RUN });
    await scheduleRetry(DEAD_RUN);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type === 'run') { runOnce('수동'); reply({ ok: true }); }
  else if (msg.type === 'stop') {
    /*
     * 돌고 있으면 다음 상품부터 멈춘다. 돌지 않는데 저장된 상태만 "도는 중"이면
     * 죽은 회차이므로 **여기서 풀어 준다** — 그러지 않으면 정지 버튼이 유일한
     * 탈출구인데 아무 일도 하지 않는 상태가 된다.
     */
    if (running) { cancelled = true; log('정지 요청'); reply({ ok: true }); }
    else {
      setState({ running: false, stopped: true }).then(() => reply({ ok: true, recovered: true }));
      return true;
    }
  }
  else if (msg.type === 'schedule') { schedule(msg.hours).then(() => reply({ ok: true })); return true; }
  else if (msg.type === 'state') {
    /*
     * 저장된 상태와 메모리를 맞춘다.
     *
     * MV3 서비스워커는 쉬면 종료된다. 그러면 running 은 초기화되는데 저장된
     * 상태에는 running: true 가 남아 **버튼이 영영 안 풀린다** — 실측:
     * 수집 중 탭을 닫았더니 16/29 에서 멈춘 채 정지도 수집도 안 됐다.
     * 저장된 값이 "도는 중"인데 실제로 도는 게 없으면 그 회차는 죽은 것이다.
     */
    chrome.storage.local.get('state').then(async (s) => {
      const st = s.state || {};
      if (st.running && !running) {
        const dead = { running: false, stopped: true, lastError: DEAD_RUN };
        await setState(dead);
        reply({ ...st, ...dead });
        return;
      }
      reply(st);
    });
    return true;
  }
  else if (msg.type === 'pending') {
    chrome.storage.local.get('pending').then((s) => reply(s.pending || null));
    return true;
  }
  else if (msg.type === 'saved') {
    chrome.storage.local.remove('pending').then(() => setState({ pendingSave: false })).then(() => reply({ ok: true }));
    return true;
  }
});
`;
