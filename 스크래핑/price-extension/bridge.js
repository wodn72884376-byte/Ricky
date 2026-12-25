/*
 * 관리자 「시세」 화면(/admin/market)과 확장을 잇는다 — 파일로 저장하지 않고 바로 불러오게.
 *
 * 관리자 화면 전체(/admin*)에 붙는다. 관리자 안에서 링크로 옮겨 가면 페이지를 새로 읽지 않아서,
 * /admin/market 에만 붙이면 그때는 이 스크립트가 없다. 묻기 전에는 아무것도 보내지 않는다(카드 수만 알린다).
 * 붙는 곳은 우리 사이트(로컬 · 배포 주소)뿐이다 — 다른 사이트가 카드를 달라고 할 수 없게.
 *
 * 화면이 window.postMessage 로 묻고, 이 스크립트가 chrome.storage 에 모인 카드를 답한다.
 * 같은 창에서 온 메시지에만 답한다. 페이지 뼈대(snapshots)는 무거워서 보내지 않는다 —
 * 그건 마크업이 바뀌었을 때 파일로 저장해 살펴보는 용도다.
 */
(() => {
  const T = { hello: 'ricky-market:hello', ready: 'ricky-market:ready', request: 'ricky-market:request', capture: 'ricky-market:capture', clear: 'ricky-market:clear' };

  async function collect() {
    const items = await chrome.storage.local.get(null);
    const cards = [], pages = [];
    for (const [k, v] of Object.entries(items)) {
      if (k.startsWith('c:')) cards.push(v);
      else if (k.startsWith('p:')) pages.push(v);
    }
    return { kind: 'ricky-market-capture', version: 1, savedAt: new Date().toISOString(), pages, cards };
  }

  async function announce() {
    const cap = await collect();
    window.postMessage({ type: T.ready, count: cap.cards.length }, location.origin);
  }

  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    if (e.data.type === T.hello) announce();
    if (e.data.type === T.request) window.postMessage({ type: T.capture, capture: await collect() }, location.origin);
    if (e.data.type === T.clear) {
      // 스토어 목록(s:)은 이 화면이 읽지 않는다 — 파일로 저장하기 전에 같이 지우지 않는다
      const keys = Object.keys(await chrome.storage.local.get(null)).filter((k) => /^[cph]:/.test(k));
      await chrome.storage.local.remove(keys);
      announce();
    }
  });
  announce();
})();
