/*
 * 세레나마켓 · 찰스월드 — 페이지가 스스로 받아 온 상품 목록 데이터를 store.js 로 넘긴다.
 *
 * 아래쪽 번호로 페이지를 넘기면 화면이 새로 열리지 않고 상품 데이터만 따로 받아 온다. 그 데이터에
 * 배송비가 들어 있는데 화면 글자에는 없을 수 있어, 페이지 쪽(MAIN world)에서 응답 사본을 읽는다.
 * 요청을 새로 보내거나 바꾸지 않는다 — 사장님이 넘긴 페이지의 응답만 본다.
 */
(() => {
  const T = 'ricky-store:products';
  const seen = new Map();

  /** 배송비가 든 객체 — 보통 productDeliveryInfo. 이름이 바뀌어도 baseFee 로 찾는다. */
  const deliveryOf = (o) =>
    o.productDeliveryInfo ?? Object.values(o).find((v) => v && typeof v === 'object' && !Array.isArray(v) && 'baseFee' in v) ?? null;

  function products(root) {
    const out = [];
    const stack = [root];
    const done = new Set();
    while (stack.length) {
      const o = stack.pop();
      if (!o || typeof o !== 'object' || done.has(o)) continue;
      done.add(o);
      const id = o.id ?? o.productNo;
      const name = o.name ?? o.productName ?? o.dispName;
      if (id && typeof name === 'string' && Number.isFinite(o.salePrice)) {
        const d = deliveryOf(o);
        out.push({
          id: String(id),
          name,
          salePrice: o.salePrice,
          discountedSalePrice: o.benefitsView?.discountedSalePrice ?? o.discountedSalePrice ?? null,
          baseFee: d?.baseFee ?? null,
          feeType: d?.deliveryFeeType ?? null,
          category: o.category?.wholeCategoryName ?? null,
          status: o.productStatusType ?? null,
          keys: d ? undefined : Object.keys(o).slice(0, 80).join(','), // 배송비를 못 찾았을 때 고칠 단서
        });
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') stack.push(v);
    }
    return out;
  }

  const send = (rows) => { if (rows.length) window.postMessage({ type: T, rows }, location.origin); };
  function take(root) {
    try {
      const rows = products(root).filter((r) => r.baseFee != null || r.feeType || seen.get(r.id)?.baseFee == null);
      for (const r of rows) seen.set(r.id, r);
      send(rows);
    } catch (e) { /* 읽지 못하면 넘어간다 — 페이지에는 영향이 없다 */ }
  }
  const takeText = (t) => {
    if (typeof t !== 'string' || !t.includes('salePrice')) return;
    try { take(JSON.parse(t)); } catch (e) { /* JSON 이 아니다 */ }
  };

  const realFetch = window.fetch;
  window.fetch = function (...args) {
    const p = realFetch.apply(this, args);
    p.then((r) => r.clone().text()).then(takeText).catch(() => {});
    return p;
  };
  const realSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', () => {
      try {
        if (this.responseType === 'json') take(this.response);
        else if (this.responseType === '' || this.responseType === 'text') takeText(this.responseText);
      } catch (e) { /* 넘어간다 */ }
    });
    return realSend.apply(this, args);
  };

  // store.js 는 화면이 다 그려진 뒤에 붙는다 — 그 전에 읽은 것과 처음 온 데이터를 다시 준다.
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.type !== 'ricky-store:hello') return;
    if (window.__PRELOADED_STATE__) take(window.__PRELOADED_STATE__);
    send([...seen.values()]);
  });
})();
