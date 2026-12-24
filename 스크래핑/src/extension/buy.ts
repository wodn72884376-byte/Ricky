/**
 * 매입 보조 — 관리자 「매입하기」가 부탁한 상품을 공식몰에서 열고 장바구니까지 담는다.
 *
 * 결제는 사람이 한다. 확장은 로그인·장바구니·결제 화면을 열지도 읽지도 않는다 (CLAUDE.md 규칙 8).
 * 담기 버튼은 **한 번만** 누르고, 누르기 직전에 색상·사이즈·가격을 화면에서 다시 읽어 맞을 때만 누른다.
 * 조금이라도 확실하지 않으면 누르지 않고 `needs_manual` 로 사람에게 넘긴다 — 추측해서 담지 않는다.
 *
 * ## 조각 넷
 * - `BUY_SOURCE`       판단만 하는 순수 함수. 배경과 상품 페이지가 **같은 것**을 쓴다.
 * - `BUY_PAGE_SOURCE`  상품 페이지에서 읽고 누르는 코드(buy-page.js). 격리된 세계에서 돈다.
 * - `BUY_BACKGROUND`   탭을 열고 순서를 진행하는 코드. background.js 뒤에 붙는다.
 * - `BUY_RELAY_SOURCE` 관리자 화면에 들어가는 전달 스크립트(admin-relay.js).
 *
 * ## 셀렉터
 * 아크테릭스 페이지 구조는 서버가 재고용으로 받아 둔 페이지 46건에서 확인했다 (2026-12-23).
 * 본몰과 아울렛이 같은 구조다. `data-testid`·`data-colour-value`·`data-size-value` 는 46건 모두에 있었다.
 * 카탈로그 색상명은 공식몰 표기에서 빗금을 뺀 것이라(`Mongoose / Bracken` → `Mongoose Bracken`)
 * 글자와 숫자만 남겨 비교한다. 그 외의 차이는 다른 색으로 본다.
 */
import { BRANDS, siteHosts } from '../config/brands.ts';

/** 담기까지 자동으로 하는 브랜드. 나머지는 페이지만 열고 사람에게 넘긴다. */
export const BUY_AUTO_BRANDS = ['arcteryx'] as const;

/** 관리자 화면. `/admin` 자체가 빠지면 대시보드로 들어와 주문으로 넘어간 화면에서 전달 스크립트가 없다. */
export const ADMIN_ORIGINS = ['https://rickyca.com', 'http://localhost:3000', 'http://localhost:3002'];
export const ADMIN_MATCHES = ADMIN_ORIGINS.flatMap((o) => [`${o}/admin`, `${o}/admin?*`, `${o}/admin/*`]);

export type BuyHost = { brand: string; labelKo: string; auto: boolean };

/** 매입 요청으로 열어도 되는 공식몰 호스트. 정확히 이 목록과 같은 호스트만 연다. */
export function buyHosts(): Record<string, BuyHost> {
  const out: Record<string, BuyHost> = {};
  for (const b of Object.values(BRANDS)) {
    const auto = (BUY_AUTO_BRANDS as readonly string[]).includes(b.key);
    for (const h of siteHosts(b.ca)) out[h] = { brand: b.key, labelKo: b.labelKo, auto };
  }
  return out;
}

/** 담기까지 하는 브랜드의 호스트 권한. 이 브랜드만 더한다 — 여는 것만으로는 권한이 필요 없다. */
export function buyHostPermissions(): string[] {
  return Object.entries(buyHosts())
    .filter(([, v]) => v.auto)
    .map(([h]) => `https://${h}/*`);
}

export const BUY_SOURCE = String.raw`
/** 색상 이름 비교용. 빗금·띄어쓰기·대소문자 차이만 지운다. */
function buyKey(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
}
/** 사이즈는 앞뒤 공백과 대소문자만 무시한다. */
function buySize(s) {
  return String(s == null ? '' : s).trim().toUpperCase();
}
function buyMoney(cents) {
  return 'CAD ' + (cents / 100).toFixed(2);
}

/** 요청 모양 확인. 아는 칸만 옮겨 담는다. 모양이 틀리면 null. */
function buyRequest(m) {
  if (!m || typeof m !== 'object' || m.v !== 1) return null;
  if (typeof m.requestId !== 'string' || !m.requestId || m.requestId.length > 100) return null;
  var it = m.item;
  if (!it || typeof it !== 'object') return null;
  var str = function (v) { return typeof v === 'string' && v.length <= 500 ? v.trim() : null; };
  var item = {
    brand: str(it.brand), slug: str(it.slug), url: str(it.url),
    colour: str(it.colour), size: str(it.size), sku: str(it.sku),
    qty: it.qty, expectedUnitCadCents: it.expectedUnitCadCents,
  };
  if (!item.brand || !item.url || !item.colour || !item.size) return null;
  if (!Number.isInteger(item.qty) || item.qty < 1) return null;
  var e = item.expectedUnitCadCents;
  if (e !== null && !(Number.isInteger(e) && e > 0)) return null;
  return { requestId: m.requestId, item: item };
}

/** 이 주소를 열어도 되는가. 등록된 공식몰의 https 주소이고 브랜드가 맞아야 한다. */
function buyHostFor(item, hosts) {
  var u;
  try { u = new URL(item.url); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
  if (isAuthUrl(item.url)) return null;
  var h = Object.prototype.hasOwnProperty.call(hosts, u.hostname) ? hosts[u.hostname] : null;
  return h && buyKey(h.brand) === buyKey(item.brand) ? h : null;
}

function buyPath(url) {
  try { var u = new URL(url); return (u.origin + u.pathname).replace(/\/+$/, '').toLowerCase(); } catch (e) { return ''; }
}

/** JSON-LD 문자열들에서 색상·사이즈별 가격·재고를 꺼낸다. */
function buyVariants(jsonld) {
  var out = [];
  (jsonld || []).forEach(function (raw) {
    var j;
    try { j = JSON.parse(raw); } catch (e) { return; }
    (Array.isArray(j) ? j : [j]).forEach(function (n) {
      if (!n || !Array.isArray(n.hasVariant)) return;
      n.hasVariant.forEach(function (v) {
        var o = v && (Array.isArray(v.offers) ? v.offers[0] : v.offers);
        if (!o || o.priceCurrency !== 'CAD') return;
        var p = Number(o.price);
        out.push({
          colour: v.color, size: v.size, sku: String(v.sku || ''),
          cents: Number.isFinite(p) && p > 0 ? Math.round(p * 100) : null,
          stock: String(o.availability || '').split('/').pop(),
        });
      });
    });
  });
  return out;
}

function buyManual(message, cents) {
  var r = { status: 'needs_manual', message: message };
  if (cents) r.unitCadCents = cents;
  return r;
}

/** 원가와 견준다. 싸거나 같으면 null. */
function buyPriceProblem(item, cents) {
  if (item.expectedUnitCadCents === null) {
    return buyManual('등록된 원가가 없어 가격을 비교하지 못했습니다. 지금 공식몰 가격은 ' + buyMoney(cents) + '입니다. 확인하고 직접 담아 주십시오.', cents);
  }
  if (cents > item.expectedUnitCadCents) {
    return { status: 'price_up', unitCadCents: cents,
      message: '공식몰 가격이 ' + buyMoney(cents) + '로 등록된 원가 ' + buyMoney(item.expectedUnitCadCents) + '보다 비쌉니다. 담지 않았습니다.' };
  }
  return null;
}

/**
 * 처음 읽은 페이지로 살 수 있는지 본다. 살 수 있으면 { ok, cents, colour, size }.
 * colour·size 는 화면 버튼에 적힌 표기 그대로다.
 */
function buyJudge(item, snap) {
  if (buyPath(snap.url) !== buyPath(item.url)) return buyManual('공식몰이 다른 페이지로 넘겼습니다. 같은 상품인지 확인하고 직접 담아 주십시오.');
  // 주소 끝 네 자리가 상품코드 끝자리다 (…-9556 → X000009556). 다른 상품의 값을 읽지 않는다.
  var code = (buyPath(item.url).match(/-(\d{4})$/) || [])[1];
  var mine = snap.variants.filter(function (v) { return code && v.sku.slice(0, 10).slice(-4) === code; });
  if (!mine.length) return buyManual('상품 정보를 읽지 못했습니다. 직접 확인하고 담아 주십시오.');

  var hit = mine.filter(function (v) { return buyKey(v.colour) === buyKey(item.colour) && buySize(v.size) === buySize(item.size); });
  var colours = snap.colours.filter(function (c) { return buyKey(c.value) === buyKey(item.colour); });
  var sizes = snap.sizes.filter(function (s) { return buySize(s.value) === buySize(item.size); });
  if (hit.length !== 1 || colours.length !== 1 || sizes.length !== 1) {
    return buyManual('공식몰에서 정확히 같은 색상과 사이즈를 찾지 못했습니다. 색상 ' + item.colour + ', 사이즈 ' + item.size + '. 직접 확인해 주십시오.');
  }
  var v = hit[0];
  if (v.stock === 'OutOfStock' || v.stock === 'SoldOut' || v.stock === 'Discontinued') {
    return { status: 'sold_out', message: '공식몰 품절입니다. 색상 ' + v.colour + ', 사이즈 ' + v.size + '.' };
  }
  if (v.stock !== 'InStock' && v.stock !== 'LimitedAvailability') return buyManual('재고 상태를 알 수 없습니다. 직접 확인해 주십시오.');
  if (!v.cents) return buyManual('가격을 읽지 못했습니다. 직접 확인해 주십시오.');
  return buyPriceProblem(item, v.cents) || { ok: true, cents: v.cents, colour: colours[0].value, size: sizes[0].value };
}

/** 지금 화면에서 고른 것이 정확히 이 색상·사이즈인가. */
function buyPicked(list, value) {
  var on = list.filter(function (x) { return x.checked; });
  return on.length === 1 && on[0].value === value;
}

/** 담기 직전 마지막 확인. { ok, cents } 일 때만 누른다. */
function buyFinal(item, snap) {
  var j = buyJudge(item, snap);
  if (!j.ok) return j;
  if (!buyPicked(snap.colours, j.colour) || !buyPicked(snap.sizes, j.size) || buyKey(snap.colourLabel) !== buyKey(j.colour)) {
    return buyManual('색상이나 사이즈가 화면에서 선택되지 않았습니다. 직접 골라 담아 주십시오.', j.cents);
  }
  if (snap.cta === 'notify') return { status: 'sold_out', message: '공식몰 품절입니다. 색상 ' + j.colour + ', 사이즈 ' + j.size + '.' };
  if (snap.cta !== 'add') return buyManual('담기 버튼을 찾지 못했습니다. 직접 담아 주십시오.', j.cents);
  if (!snap.shownCents) return buyManual('화면의 가격을 읽지 못했습니다. 직접 확인하고 담아 주십시오.', j.cents);
  var up = buyPriceProblem(item, snap.shownCents);
  if (up) return up;
  if (snap.shownCents !== j.cents) return buyManual('화면 가격과 상품 정보의 가격이 다릅니다. 직접 확인하고 담아 주십시오.', snap.shownCents);
  if (snap.bag === null) return buyManual('장바구니 수량 표시를 읽지 못해 담겼는지 확인할 수 없습니다. 직접 담아 주십시오.', j.cents);
  return { ok: true, cents: j.cents };
}

/** 담기를 누른 뒤의 장바구니 수량으로 판정한다. 정확히 하나 늘었을 때만 담긴 것이다. */
function buyOutcome(before, after, cents) {
  if (after !== before + 1) {
    return buyManual('담기를 눌렀지만 담겼는지 확인하지 못했습니다. 다시 누르지 않았습니다. 공식몰 장바구니를 직접 확인해 주십시오.', cents);
  }
  return { status: 'in_cart', unitCadCents: cents,
    message: '장바구니에 담았습니다. ' + buyMoney(cents) + '입니다.'
      + (before > 0 ? ' 장바구니에 먼저 담긴 상품이 ' + before + '개 있습니다.' : '') + ' 결제는 직접 진행해 주십시오.' };
}
`;

/** 아크테릭스 상품 페이지에서 읽고 누르는 코드. 셀렉터는 여기에만 둔다. */
export const BUY_PAGE_SOURCE = String.raw`
var RICKY_BUY = (function () {
  var S = {
    colour: '[data-testid="colour-selector"] button[data-colour-value]',
    colourLabel: '[data-testid="option-value-colour"]',
    size: '[data-testid="size-selector"] button[data-size-value]',
    add: 'button[data-testid="add-to-cart-button"]',
    notify: '[data-testid="notify-me-cta"]',
    bag: '[data-testid="main-nav-shopping-bag-icon"] a span',
    colourBox: '[data-testid="colour-selector"]',
    price: 'p[data-component="body4"]',
    pay: 'klarna-placement[data-purchase-amount]',
  };
  function all(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function text(e) { return ((e && e.textContent) || '').replace(/\s+/g, ' ').trim(); }
  function off(b) { return b.disabled || b.getAttribute('aria-disabled') === 'true' || b.getAttribute('aria-busy') === 'true'; }
  function options(sel, attr) {
    return all(sel).map(function (b) { return { value: b.getAttribute(attr), checked: b.getAttribute('aria-checked') === 'true' }; });
  }
  /** 머리글에 같은 표시가 둘 있다(PC·모바일). 서로 다르면 아직 바뀌는 중이다. */
  function bag() {
    var n = all(S.bag).map(text);
    return n.length && n.every(function (t) { return /^\d+$/.test(t) && t === n[0]; }) ? Number(n[0]) : null;
  }
  /**
   * 화면에 보이는 현재 가격(센트). 색상 고르는 칸 바로 위 가격 칸의 첫 금액이다(할인 상품은 그 뒤에 정가가 온다).
   * 할부 안내 요소에도 같은 값이 있는데 없는 페이지가 있다(46건 중 3건). 있으면 둘이 같아야 믿는다.
   */
  function amount() {
    var e = document.querySelector(S.colourBox);
    while (e && !e.querySelector(S.price)) e = e.previousElementSibling;
    var shown = e ? all(S.price).filter(function (p) { return e.contains(p); }).map(text) : [];
    if (!shown.length || !/^\$[\d,]+\.\d\d$/.test(shown[0])) return null;
    var cents = Math.round(Number(shown[0].replace(/[$,]/g, '')) * 100);
    return all(S.pay).every(function (k) { return Number(k.getAttribute('data-purchase-amount')) === cents; }) ? cents : null;
  }
  function addButtons() {
    return all(S.add).filter(function (b) { return !off(b) && /^add to (cart|bag)$/i.test(text(b)); });
  }
  function read() {
    return {
      url: location.href,
      title: document.title,
      loaded: document.readyState === 'complete',
      variants: buyVariants(all('script[type="application/ld+json"]').map(function (e) { return e.textContent || ''; })),
      colours: options(S.colour, 'data-colour-value'),
      sizes: options(S.size, 'data-size-value'),
      colourLabel: text(document.querySelector(S.colourLabel)),
      cta: addButtons().length === 1 ? 'add' : all(S.notify).length ? 'notify' : null,
      shownCents: amount(),
      bag: bag(),
    };
  }
  /** 색상·사이즈 고르기. 이미 골라져 있으면 누르지 않는다. */
  function pick(kind, value) {
    var attr = kind === 'colour' ? 'data-colour-value' : 'data-size-value';
    var b = all(S[kind]).filter(function (x) { return x.getAttribute(attr) === value; });
    if (b.length === 1 && b[0].getAttribute('aria-checked') !== 'true') b[0].click();
    return true;
  }
  /** 마지막 확인과 누르기를 한 번에 한다. 사이에 화면이 바뀔 틈을 두지 않는다. */
  function add(item) {
    var snap = read();
    var f = buyFinal(item, snap);
    if (!f.ok) return f;
    if (window.__rickyBuyAdded) return buyManual('이 페이지에서 이미 담기를 눌렀습니다. 공식몰 장바구니를 확인해 주십시오.', f.cents);
    window.__rickyBuyAdded = true;
    addButtons()[0].click();
    return { clicked: true, before: snap.bag, cents: f.cents };
  }
  return { read: read, pick: pick, add: add, bag: bag };
})();
`;

/** background.js 뒤에 붙는 진행 코드. `buying`·`readingPage`·`sleep`·`permitted`·`ownTabIds` 는 background.ts 에 있다. */
export const BUY_BACKGROUND = String.raw`
// ── 매입 보조 ───────────────────────────────────────────────────
const BUY_SEEN_KEY = 'buySeen';
const BUY_LOAD_MS = 40000;
const BUY_PICK_MS = 12000;
const BUY_CONFIRM_MS = 20000;
/** 장바구니 수량은 페이지가 뜬 뒤 늦게 채워질 수 있다. 이만큼 그대로일 때만 기준으로 삼는다. */
const BUY_BAG_STEADY_MS = 5000;
const buySeen = new Set();
/** 지금 처리 중인 요청 번호. 같은 요청이 겹쳐 오면 접수 답만 다시 준다. */
let buyNow = null;

/** 관리자 화면의 전달 스크립트가 보낸 것인가. */
function buySenderOk(sender) {
  if (!sender || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0) return false;
  let u;
  try { u = new URL(sender.url || ''); } catch (e) { return false; }
  return ADMIN_ORIGINS.includes(u.origin) && /^\/admin(\/|$)/.test(u.pathname);
}

/** 같은 요청을 두 번 하지 않는다. 워커가 꺼졌다 켜져도 기억한다. */
async function buyFirstTime(id) {
  if (buySeen.has(id)) return false;
  buySeen.add(id);
  const got = await chrome.storage.local.get(BUY_SEEN_KEY);
  const seen = Array.isArray(got[BUY_SEEN_KEY]) ? got[BUY_SEEN_KEY] : [];
  if (seen.includes(id)) return false;
  await chrome.storage.local.set({ [BUY_SEEN_KEY]: [...seen, id].slice(-100) });
  return true;
}

class BuyStop extends Error {
  constructor(result) { super(result.message); this.result = result; }
}

/**
 * 상품 페이지 안의 함수를 부른다. 부르기 전에 매번 어디에 있는지 본다 —
 * 로그인·장바구니·결제 화면으로 넘어갔으면 아무것도 넣지 않고 멈춘다.
 */
async function buyInPage(tabId, item, name, args) {
  let tab;
  try { tab = await chrome.tabs.get(tabId); } catch (e) {
    throw new BuyStop({ status: 'error', message: '공식몰 탭이 닫혔습니다.' });
  }
  // 막 연 탭은 주소가 비어 있거나 about:blank 다. 닫힌 것도, 다른 곳으로 간 것도 아니다 — 기다린다.
  const now = tab.url || '';
  if (!now || now === 'about:blank') return null;
  if (wentElsewhere(item.url, now)) {
    throw new BuyStop(buyManual('로그인이나 장바구니 등 다른 화면으로 넘어갔습니다. 확장은 그 화면을 읽지 않습니다. 직접 진행해 주십시오.'));
  }
  const call = (async () => {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['buy-page.js'] });
    const [r] = await chrome.scripting.executeScript({
      target: { tabId }, func: (n, a) => RICKY_BUY[n](...a), args: [name, args || []],
    });
    return r && r.result;
  })().catch(() => null);
  return Promise.race([call, sleep(8000).then(() => null)]);
}

async function buyUntil(ms, step) {
  const end = Date.now() + ms;
  for (;;) {
    const got = await step();
    if (got) return got;
    if (Date.now() > end) return null;
    await sleep(700);
  }
}

async function buyArcteryx(tabId, item) {
  let first = null;
  const snap = await buyUntil(BUY_LOAD_MS, async () => {
    const s = await buyInPage(tabId, item, 'read');
    if (s && /access denied|not found|\b404\b/i.test(s.title || '')) {
      throw new BuyStop(buyManual('공식몰 상품 페이지가 열리지 않았습니다. 직접 확인해 주십시오.'));
    }
    if (!s || !s.loaded || !s.variants.length || !s.colours.length || !s.sizes.length) return null;
    if (first === null || first.bag !== s.bag) first = { bag: s.bag, at: Date.now() };
    return s;
  });
  if (!snap) return buyManual('공식몰 페이지를 제때 읽지 못했습니다. 직접 확인하고 담아 주십시오.');

  const j = buyJudge(item, snap);
  if (!j.ok) return j;

  // 고르기는 여러 번 눌러도 같은 결과다. 화면이 아직 준비 중이면 첫 클릭이 사라지므로 될 때까지 본다.
  for (const [kind, list, value] of [['colour', 'colours', j.colour], ['size', 'sizes', j.size]]) {
    const ok = await buyUntil(BUY_PICK_MS, async () => {
      const s = await buyInPage(tabId, item, 'read');
      if (s && buyPicked(s[list], value)) return true;
      await buyInPage(tabId, item, 'pick', [kind, value]);
      return null;
    });
    if (!ok) return buyManual((kind === 'colour' ? '색상을' : '사이즈를') + ' 고르지 못했습니다. ' + value + '. 직접 골라 담아 주십시오.', j.cents);
  }

  const steady = await buyUntil(BUY_LOAD_MS, async () => {
    const n = await buyInPage(tabId, item, 'bag');
    if (first.bag !== n) first = { bag: n, at: Date.now() };
    return Date.now() - first.at >= BUY_BAG_STEADY_MS;
  });
  if (!steady) return buyManual('장바구니 수량 표시가 계속 바뀝니다. 직접 담아 주십시오.', j.cents);

  const pressed = await buyInPage(tabId, item, 'add', [item]);
  if (pressed && !pressed.clicked) return pressed;
  // 답이 없으면 눌렸는지 모른다. 다시 누르지 않고 사람에게 넘긴다.
  if (!pressed) return buyOutcome(0, null, j.cents);

  let after = null;
  try {
    await buyUntil(BUY_CONFIRM_MS, async () => {
      after = await buyInPage(tabId, item, 'bag');
      return after !== null && after !== pressed.before;
    });
  } catch (e) {
    after = null; // 담은 뒤 장바구니로 넘어갔거나 탭이 닫혔다. 읽지 않는다.
  }
  return buyOutcome(pressed.before, after, pressed.cents);
}

async function buyRun(item, host, adminTab) {
  // 읽던 재고 페이지가 있으면 끝날 때까지 기다린다. 회차는 buying 이 풀릴 때까지 다음 페이지를 열지 않는다.
  while (readingPage) await sleep(500);
  const tab = await chrome.tabs.create({ windowId: adminTab.windowId, url: item.url, active: true });
  ownTabIds.add(tab.id);
  try {
    try { await chrome.windows.update(tab.windowId, { focused: true }); } catch (e) {}
    const pick = '색상 ' + item.colour + ', 사이즈 ' + item.size;
    if (!host.auto) return buyManual('이 브랜드(' + host.labelKo + ')는 페이지만 엽니다. ' + pick + ', ' + item.qty + '개. 재고와 가격을 확인하고 직접 담아 주십시오.');
    if (item.qty > 1) return buyManual('수량이 ' + item.qty + '개라 자동으로 담지 않습니다. ' + pick + '. 직접 담아 주십시오.');
    if (!(await permitted(item.url))) return buyManual('이 사이트의 권한이 없습니다. 확장을 다시 불러온 뒤 이용해 주십시오. 페이지는 열어 두었습니다.');
    return await buyArcteryx(tab.id, item);
  } catch (e) {
    if (e instanceof BuyStop) return e.result;
    throw e;
  } finally {
    ownTabIds.delete(tab.id);
  }
}

/** 요청을 받는다. 돌려주는 값은 접수 답이고, 결과는 buyStatus 로 따로 보낸다. */
async function onAdminBuy(msg, sender) {
  const req = buyRequest(msg);
  if (!req || !buySenderOk(sender)) return { status: 'error', message: '매입 요청을 읽지 못했습니다.' };
  const host = buyHostFor(req.item, BUY_HOSTS);
  if (!host) return { status: 'error', message: '등록된 공식몰의 상품 주소가 아니라서 열지 않았습니다.' };
  if (buying && buyNow === req.requestId) return { status: 'opened', message: '이미 진행 중인 요청입니다.' };
  if (buying) return { status: 'error', message: '다른 상품을 담는 중입니다. 끝난 뒤 다시 눌러 주십시오.' };
  buying = true;
  buyNow = req.requestId;
  let handedOver = false;
  try {
    if (!(await buyFirstTime(req.requestId))) return { status: 'error', message: '이미 처리한 요청입니다. 다시 누르려면 화면을 새로고침해 주십시오.' };
    handedOver = true;
  } finally {
    if (!handedOver) buying = false;
  }
  (async () => {
    let result;
    try {
      result = await buyRun(req.item, host, sender.tab);
    } catch (e) {
      log('매입 보조 실패', e);
      result = { status: 'error', message: '공식몰 페이지를 여는 중 오류가 났습니다. 장바구니를 확인한 뒤 직접 진행해 주십시오.' };
    } finally {
      buying = false;
    }
    try {
      await chrome.tabs.sendMessage(sender.tab.id, { type: 'buyStatus', requestId: req.requestId, ...result }, { frameId: 0 });
    } catch (e) { log('관리자 화면에 결과를 못 보냈다', e); }
  })();
  return { status: 'opened', message: readingPage ? '재고 수집이 읽던 페이지를 마치는 대로 공식몰을 엽니다.' : '공식몰 페이지를 엽니다.' };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== 'adminBuy') return;
  onAdminBuy(msg, sender).then(reply, () => reply({ status: 'error', message: '매입 보조가 시작되지 않았습니다.' }));
  return true;
});
`;

/** 관리자 화면과 확장 사이의 전달만 한다. 판단하지 않는다. */
export const BUY_RELAY_SOURCE = String.raw`
(function () {
  if (window.top !== window) return;
  function post(requestId, r) {
    var out = { source: 'ricky-ext', type: 'buy-status', v: 1, requestId: requestId, status: r.status, message: r.message };
    if (typeof r.unitCadCents === 'number') out.unitCadCents = r.unitCadCents;
    window.postMessage(out, location.origin);
  }
  window.addEventListener('message', function (event) {
    if (event.source !== window || event.origin !== location.origin) return;
    if (!/^\/admin(\/|$)/.test(location.pathname)) return;
    var d = event.data;
    if (!d || d.source !== 'ricky-admin' || d.type !== 'buy') return;
    var id = typeof d.requestId === 'string' ? d.requestId.slice(0, 100) : '';
    var req = buyRequest(d);
    if (!req) { post(id, { status: 'error', message: '매입 요청을 읽지 못했습니다.' }); return; }
    var lost = { status: 'error', message: '확장이 새로 설치되었습니다. 이 화면을 새로고침한 뒤 다시 눌러 주십시오.' };
    try {
      chrome.runtime.sendMessage({ type: 'adminBuy', v: 1, requestId: req.requestId, item: req.item }, function (r) {
        post(req.requestId, chrome.runtime.lastError || !r ? lost : r);
      });
    } catch (e) { post(req.requestId, lost); }
  });
  chrome.runtime.onMessage.addListener(function (m, sender) {
    if (sender.id === chrome.runtime.id && m && m.type === 'buyStatus') post(m.requestId, m);
  });
})();
`;
