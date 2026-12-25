/*
 * 세레나마켓 · 찰스월드 스마트스토어 — 사장님이 보고 있는 목록 화면의 상품가와 배송비를 적어 둔다.
 * 우리 배송비표(src/lib/shipping competitorShippingKrw)의 근거 자료다.
 *
 * - content.js 와 같은 원칙: 페이지를 열거나, 넘기거나, 클릭하지 않는다. 이미 받은 화면만 읽는다.
 * - 저장 키가 `s:` 라서 관리자 「시세」 화면(bridge.js)으로는 가지 않는다. 이 스토어들의 카드에는
 *   `해외` 표시가 없을 수 있어, 섞이면 할인 전 가격이 한국 정발가로 읽힌다.
 * - 배지 숫자는 **배송비까지 읽은 상품 수**다. 상품은 있는데 배송비가 없으면 0 이 뜬다.
 */
(() => {
  const PRICE = /\d{1,3}(?:,\d{3})+\s*원/;
  const FEE = /배송비\s*:?\s*(?:무료|\d{1,3}(?:,\d{3})*\s*원)|무료\s*배송/;
  const MAX_TEXT = 1500;
  const idOf = (href) => (String(href).match(/\/products\/(\d+)/) || [])[1] || null;
  const storeOf = () => location.pathname.split('/')[1];

  /** 상품 링크에서 위로 넓혀 그 상품만 들어 있는 가장 큰 상자를 찾는다. */
  function boxOf(a, id) {
    let el = a;
    for (let i = 0; i < 12; i++) {
      const up = el.parentElement;
      if (!up || up === document.body || (up.innerText || '').length > MAX_TEXT) break;
      if ([...up.querySelectorAll('a[href*="/products/"]')].some((x) => (idOf(x.href) || id) !== id)) break;
      el = up;
    }
    return PRICE.test(el.innerText || '') ? el : null;
  }

  function fromScreen() {
    const out = new Map();
    for (const a of document.querySelectorAll('a[href*="/products/"]')) {
      const id = idOf(a.href);
      if (!id || out.has(id)) continue;
      const box = boxOf(a, id);
      if (!box) continue;
      const alt = [...box.querySelectorAll('img[alt]')].map((i) => i.alt).find(Boolean) || '';
      out.set(id, { text: (box.innerText || '').trim().slice(0, MAX_TEXT), alt });
    }
    return out;
  }

  /** 페이지가 받아 온 상품 데이터 (store-tap.js). 번호를 눌러 넘긴 페이지 것도 여기로 온다. */
  const data = new Map();
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.type !== 'ricky-store:products' || !Array.isArray(e.data.rows)) return;
    for (const r of e.data.rows) if (r && /^\d+$/.test(String(r.id))) data.set(String(r.id), r);
    schedule();
  });

  async function scan() {
    const store = storeOf();
    const base = { store, page: location.href, capturedAt: new Date().toISOString() };
    const screen = fromScreen();
    const put = {};
    let withFee = 0;
    for (const id of new Set([...screen.keys(), ...data.keys()])) {
      const s = screen.get(id);
      const d = data.get(id);
      // 화면 글자와 데이터를 다른 키에 둔다 — 다른 페이지에서 한쪽만 다시 읽어도 나머지를 지우지 않는다.
      if (s) put[`s:t:${store}:${id}`] = { ...base, id, ...s };
      if (d) put[`s:d:${store}:${id}`] = { ...base, id, ...d };
      const free = d?.feeType === 'FREE';
      if (screen.has(id) && (free || Number.isFinite(d?.baseFee) || FEE.test(s.text))) withFee++;
    }
    // 배송비를 못 읽은 상품이 있으면 첫 상자의 뼈대를 남긴다 — 페이지 모양을 보고 고치기 위한 것.
    if (withFee < screen.size) {
      const id = [...screen.keys()].find((x) => !Number.isFinite(data.get(x)?.baseFee) && data.get(x)?.feeType !== 'FREE');
      const a = id && document.querySelector(`a[href*="/products/${id}"]`);
      const box = a && boxOf(a, id);
      if (box) put[`h:store:${location.pathname}${location.search}`] = { page: location.href, capturedAt: base.capturedAt, cards: screen.size, html: box.outerHTML.slice(0, 20_000) };
    }
    if (Object.keys(put).length) await chrome.storage.local.set(put);
    try { chrome.runtime.sendMessage({ type: 'scanned', store: true, cards: withFee, seen: screen.size })?.catch?.(() => {}); } catch (e) {}
  }

  let last = 0;
  let timer = null;
  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; last = Date.now(); scan().catch(() => {}); }, Math.max(0, 2000 - (Date.now() - last)));
  };
  window.postMessage({ type: 'ricky-store:hello' }, location.origin);
  setTimeout(schedule, 1000);
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  addEventListener('scroll', schedule, { passive: true });
})();
