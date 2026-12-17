/*
 * RICKY 시세수집 — 사장님이 보고 있는 네이버 쇼핑 화면의 상품 카드를 그대로 적어 둔다.
 *
 * - 페이지를 열거나, 넘기거나, 클릭하지 않는다. 화면에 이미 그려진 것만 읽는다.
 *   (네이버 robots.txt 가 봇을 막는다 — 자동 순회는 하지 않는다. CLAUDE.md 규칙 8)
 * - 해석은 여기서 하지 않는다. 카드의 글자·링크·취소선만 원본으로 남기고,
 *   가격·배송비·해외 여부는 `scripts/market-prices.mjs` 가 읽는다.
 *   네이버가 마크업을 바꿔도 이 파일은 고칠 필요가 없게 하려는 것이다.
 */
(() => {
  const PRICE = /\d{1,3}(?:,\d{3})+\s*원/;
  const MAX_TEXT = 1500;
  const pageUrl = () => location.href;

  /** 링크 글자(가격 뺀 앞 20자). 상품명 링크인지 가늠한다 — 카드 전체가 링크 하나인 경우도 있다. */
  const keyOf = (a) =>
    (a.innerText || a.title || '')
      .replace(/\d{1,3}(?:,\d{3})+\s*원/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 20);

  // 같은 상품을 여러 판매처가 같은 이름으로 판다 — 카드는 이름이 아니라 링크 주소로 가른다.
  const hrefOf = (a) => a.href.split('#')[0];

  function cardOf(a) {
    const key = hrefOf(a);
    let el = a;
    for (let i = 0; i < 10 && !PRICE.test(el.innerText || ''); i++) {
      el = el.parentElement;
      if (!el || el === document.body) return null;
      if ((el.innerText || '').length > MAX_TEXT) return null;
    }
    if (!PRICE.test(el.innerText || '')) return null;
    // 다른 상품명 링크가 들어오기 전까지 넓힌다 — 판매처·배송비가 옆 칸에 있는 경우가 있다.
    for (let i = 0; i < 6; i++) {
      const up = el.parentElement;
      if (!up || up === document.body) break;
      if ((up.innerText || '').length > MAX_TEXT) break;
      if (otherTitle(up, key)) break;
      el = up;
    }
    return el;
  }

  function otherTitle(root, key) {
    for (const a of root.querySelectorAll('a[href]')) {
      if (keyOf(a).length >= 15 && hrefOf(a) !== key) return true;
    }
    return false;
  }

  /** class 이름에 이런 말이 들어간 요소의 글자를 힌트로 남긴다(해시가 붙어도 앞부분은 남는다). */
  const HINTS = ['title', 'name', 'price', 'mall', 'seller', 'store', 'delivery', 'shipping', 'fee', 'oversea', 'tag', 'label', 'badge'];

  function snapshot(card) {
    const hints = {};
    for (const el of card.querySelectorAll('[class]')) {
      const cls = String(el.className || '').toLowerCase();
      for (const h of HINTS) {
        if (!cls.includes(h)) continue;
        const t = (el.innerText || '').trim();
        if (!t || t.length > 200) continue;
        (hints[h] ||= []);
        if (!hints[h].includes(t) && hints[h].length < 8) hints[h].push(t);
      }
    }
    // 취소선 정가. class 의 "del" 은 delivery 에도 걸리므로 배송 글자는 뺀다.
    const del = [...card.querySelectorAll('del, s, strike, [class*="del"], [class*="origin"]')]
      .filter((e) => !/deliver/i.test(String(e.className || '')))
      .map((e) => (e.innerText || '').trim())
      .filter((t) => PRICE.test(t) && !/배송|적립|쿠폰/.test(t))
      .slice(0, 4);
    const links = [...card.querySelectorAll('a[href]')]
      .map((a) => ({ href: a.href, text: (a.innerText || a.title || '').trim().slice(0, 200) }))
      .filter((l) => l.href.startsWith('http'))
      .slice(0, 12);
    const imgAlt = [...card.querySelectorAll('img[alt]')].map((i) => i.alt).filter(Boolean).slice(0, 2);
    return { text: (card.innerText || '').trim().slice(0, MAX_TEXT), del, hints, links, imgAlt };
  }

  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36);
  }

  /** 페이지 뼈대(스크립트·이미지 빼고). 카드 찾기가 빗나갔을 때 실제 마크업을 보고 고치기 위한 것. */
  function skeleton() {
    const root = (document.querySelector('main') || document.body).cloneNode(true);
    root.querySelectorAll('script, style, noscript, svg, iframe, link, img, picture, video, canvas').forEach((e) => e.remove());
    for (const el of root.querySelectorAll('*')) {
      for (const at of [...el.attributes]) if (!['class', 'href', 'title'].includes(at.name)) el.removeAttribute(at.name);
    }
    return root.outerHTML.slice(0, 3_000_000);
  }

  let lastSkeleton = 0;

  // 네이버 쇼핑 검색(2026-12 실측)의 카드 상자. 있으면 이것을 그대로 쓰고, 없으면 링크에서 더듬는다.
  const CARD_BOX = 'li[class*="composite_card_container"], [class*="basicProductCard_basic_product_card"]';

  async function scan() {
    const cards = new Set();
    for (const box of document.querySelectorAll(CARD_BOX)) {
      if (!box.parentElement?.closest(CARD_BOX) && PRICE.test(box.innerText || '')) cards.add(box);
    }
    if (!cards.size) for (const a of document.querySelectorAll('a[href]')) {
      if (keyOf(a).length < 6) continue;
      const c = cardOf(a);
      if (c) cards.add(c);
    }
    const now = new Date().toISOString();
    const put = {};
    for (const c of cards) {
      const snap = snapshot(c);
      put['c:' + hash(snap.text + '|' + (snap.links[0]?.href || '').split('?')[0])] = { page: pageUrl(), capturedAt: now, ...snap };
    }
    // 첫 화면의 서버 데이터(있으면). 해석은 가져오기 스크립트가 한다.
    const nd = document.getElementById('__NEXT_DATA__');
    if (nd && nd.textContent && nd.textContent.length < 4_000_000) {
      put['p:' + hash(pageUrl())] = { page: pageUrl(), capturedAt: now, nextData: nd.textContent };
    }
    if (Date.now() - lastSkeleton > 10_000) {
      lastSkeleton = Date.now();
      put['h:' + hash(pageUrl())] = { page: pageUrl(), capturedAt: now, cards: cards.size, html: skeleton() };
    }
    if (Object.keys(put).length) await chrome.storage.local.set(put);
    // 툴바 아이콘 배지로 '이 페이지에서 모은 카드 수'를 알린다 (background.js)
    try { chrome.runtime.sendMessage({ type: 'scanned', cards: cards.size })?.catch?.(() => {}); } catch (e) {}
  }

  // 늦춤(debounce)이 아니라 조절(throttle)이다 — 네이버는 배너가 계속 돌아서 "잠잠해질 때"가 오지 않는다.
  let last = 0;
  let timer = null;
  const schedule = () => {
    if (timer) return;
    const wait = Math.max(0, 2000 - (Date.now() - last));
    timer = setTimeout(() => {
      timer = null;
      last = Date.now();
      scan().catch(() => {});
    }, wait);
  };
  setTimeout(schedule, 1000);
  // 스크롤로 더 그려지는 카드도 받는다. 읽기만 하고 아무것도 누르지 않는다.
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  addEventListener('scroll', schedule, { passive: true });
})();
