/**
 * RICKY 상세페이지 스튜디오 v2 — 화면 제어.
 *
 * 캔버스 HTML 은 page-builder.js 가 만든다. 여기서는 그 결과를 띄우고,
 * 훅 고르기·섹션 끄기·사진 바꾸기를 **다시 그리지 않고 DOM 만 고쳐서** 처리한다
 * (다시 그리면 직접 고친 문구가 사라진다).
 */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const PB = window.PageBuilder;
  const DATA_DATE = window.RICKY_CATALOG_GENERATED_AT || "";

  const products = (window.RICKY_CATALOG || []).slice();
  const st = {
    slug: null,
    brand: "ALL",
    query: "",
    zoom: 1,
    dirty: false,
    view: null, // 마지막 render() 결과
    proof: [],
  };

  const page = $("#page");
  const toastEl = $("#toast");
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  const current = () => products.find((p) => p.slug === st.slug);

  // ------------------------------------------------------------------
  // 상품 목록
  // ------------------------------------------------------------------
  function brandList() {
    const seen = new Map();
    products.forEach((p) => { if (!seen.has(p.brandKo)) seen.set(p.brandKo, 0); seen.set(p.brandKo, seen.get(p.brandKo) + 1); });
    return Array.from(seen.entries());
  }

  function renderBrandTabs() {
    const tabs = [["ALL", products.length]].concat(brandList());
    $("#brand-tabs").innerHTML = tabs.map(([b, n]) =>
      `<button class="brand-tab ${st.brand === b ? "on" : ""}" data-brand="${b}">${b === "ALL" ? "전체" : b} ${n}</button>`).join("");
  }

  function filtered() {
    const q = st.query.trim().toLowerCase();
    return products.filter((p) =>
      (st.brand === "ALL" || p.brandKo === st.brand) &&
      (!q || `${p.brand} ${p.brandKo} ${p.name}`.toLowerCase().includes(q)));
  }

  function renderList() {
    const list = filtered();
    $("#plist").innerHTML = list.map((p) => {
      const thumb = (p.variants[0] && p.variants[0].cardImage) || "";
      return `<div class="pitem ${p.slug === st.slug ? "on" : ""}" data-slug="${p.slug}">
        <img src="${thumb}" alt="" loading="lazy">
        <div><div class="b">${p.brand}</div><div class="n" title="${p.name}">${p.name} <span style="color:#8b919c;font-weight:400">${p.genderKo || ""}</span></div>
        <div class="m"><span class="${p.details ? "ok" : "no"}">상세 ${p.details ? "있음" : "없음"}</span> · <span class="${p.originCountry ? "ok" : "no"}">원산지 ${p.originCountry || "미확인"}</span> · ${p.variants.length}컬러${p.priceKrw ? ` · ₩${p.priceKrw.toLocaleString("ko-KR")}` : ""}</div></div>
      </div>`;
    }).join("") || `<p style="padding:24px;color:#8b919c;text-align:center">검색된 상품이 없습니다.</p>`;
    $("#plist-count").textContent = `상품 ${list.length}개`;
    $("#data-date").textContent = DATA_DATE ? `데이터 ${DATA_DATE}` : "";
  }

  function renderSelect() {
    const groups = brandList().map(([b]) => {
      const opts = products.filter((p) => p.brandKo === b)
        .map((p) => `<option value="${p.slug}" ${p.slug === st.slug ? "selected" : ""}>${p.brand} · ${p.name} ${p.genderKo || ""}</option>`).join("");
      return `<optgroup label="${b}">${opts}</optgroup>`;
    });
    $("#product-select").innerHTML = groups.join("");
  }

  // ------------------------------------------------------------------
  // 캔버스
  // ------------------------------------------------------------------
  const EDITABLE = [
    ".brand-wordmark", ".brand-blurb", ".kicker", ".h1", ".name-ko", ".hook-sub", ".chip", ".eyebrow", ".h2", ".lead", ".note",
    ".q p", ".answer-line", ".stat strong", ".stat > span:last-child", ".fact h4", ".fact p", ".desc p", ".tipbox span",
    ".row h4", ".row li", "figcaption b", "figcaption span", "figcaption", ".fit-label", ".measure li",
    ".spec .th", ".spec .td", ".checks li span", ".bignum small", ".bignum strong", ".bignum p",
    ".step h4", ".step p", ".rule h4", ".rule p", ".qq", ".aa", ".cmp th", ".cmp td", ".legal p",
    ".kakao-search b", ".kakao-item h4", ".kakao-item p",
    ".sum li b", ".sum li span", ".cta", ".cta-note",
  ].join(",");

  function markEditable() {
    $$(EDITABLE, page).forEach((el) => {
      if (el.closest("[contenteditable='true']")) return;
      if (el.matches("figcaption") && el.children.length) return; // b/span 이 따로 잡힌다
      el.setAttribute("contenteditable", "true");
      el.setAttribute("spellcheck", "false");
    });
  }

  function loadProduct(slug, { force = false } = {}) {
    if (!force && st.dirty && slug !== st.slug) {
      if (!confirm("직접 고친 문구가 사라집니다. 다른 상품으로 바꾸시겠습니까?")) {
        $("#product-select").value = st.slug;
        return;
      }
    }
    const p = products.find((x) => x.slug === slug);
    if (!p) return;
    st.slug = slug;
    st.dirty = false;
    st.proof = [];
    const view = PB.render(p, { off: new Set(), proof: st.proof, dataDate: DATA_DATE, override: {} });
    st.view = view;
    page.innerHTML = view.html;
    markEditable();
    $("#stage").scrollTop = 0;

    renderList();
    $("#product-select").value = slug;
    renderHooks();
    renderSections();
    renderOpenItems();
    afterImages().then(runAudit);
  }

  function afterImages() {
    const imgs = $$("img", page);
    return Promise.all(imgs.map((img) => img.complete ? Promise.resolve() :
      new Promise((r) => { img.addEventListener("load", r, { once: true }); img.addEventListener("error", r, { once: true }); })));
  }

  // ---------- 훅 ----------
  function renderHooks() {
    const v = st.view;
    $("#hook-opts").innerHTML = v.hooks.map((h) => `
      <label class="hook-opt ${h.id === v.hook.id ? "on" : ""}" data-hook="${h.id}">
        <input type="radio" name="hook" value="${h.id}" ${h.id === v.hook.id ? "checked" : ""}>
        <div class="t">${h.type}</div><div class="k">${h.kicker}</div><div class="s">${h.sub.replace(/<[^>]+>/g, "")}</div>
      </label>`).join("");
  }

  function applyHook(id) {
    const h = st.view.hooks.find((x) => x.id === id);
    if (!h) return;
    st.view.hook = h;
    const k = $("#sec-hero .kicker", page), s = $("#sec-hero .hook-sub", page);
    if (k) k.textContent = h.kicker;
    if (s) s.innerHTML = h.sub;
    const row = $("#sec-hero .chip-row", page);
    if (row) { row.innerHTML = PB.heroChipsHtml(id, current()); markEditable(); }
    renderHooks();
    runAudit();
  }

  // ---------- 섹션 켜고 끄기 ----------
  function renderSections() {
    const list = st.view.sections;
    $("#sec-toggles").innerHTML = list.map((s) => `
      <label class="sec-toggle ${s.available ? "" : "na"}">
        <input type="checkbox" data-sec="${s.id}" ${s.on ? "checked" : ""} ${s.available ? "" : "disabled"}>
        <span class="no">${String(s.no).padStart(2, "0")}</span>
        <span>${s.title} <span style="color:#6b7280">· ${s.role}</span></span>
        ${s.available ? "" : `<span class="why">${s.why}</span>`}
      </label>`).join("");
    const on = list.filter((s) => s.on).length;
    $("#sec-count").textContent = `${on}개 켜짐 / ${list.length}`;
  }

  function toggleSection(id, on) {
    const s = st.view.sections.find((x) => x.id === id);
    if (!s) return;
    s.on = on;
    const el = $(`#sec-${id}`, page);
    if (el) { if (on) el.removeAttribute("data-off"); else el.setAttribute("data-off", "1"); }
    renderSections();
    runAudit();
  }

  // ---------- 사진 바꾸기 ----------
  let replaceTarget = null;
  function pickFile(target) {
    replaceTarget = target;
    const input = $("#replace-input");
    input.value = "";
    input.click();
  }
  $("#replace-input").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || !replaceTarget) return;
    const reader = new FileReader();
    reader.onload = () => {
      const data = reader.result;
      const t = replaceTarget;
      replaceTarget = null;
      if (t.kind === "img") {
        t.el.src = data;
        // 포장 사진은 원본이 작아 폭을 묶어 두었다. 직접 찍은 사진으로 바꾸면 푼다
        if (t.el.closest(".pack")) t.el.classList.add("replaced");
      } else if (t.kind === "proof") {
        st.proof[t.idx] = data;
        const fig = document.createElement("figure");
        fig.innerHTML = `<div class="pic"><img src="${data}" alt="검수 사진 ${t.idx + 1}" data-replace="proof-${t.idx}"></div><figcaption>${t.idx === 0 ? "실물 택과 시리얼 번호입니다." : "출고 전 포장 상태입니다."}</figcaption>`;
        t.el.replaceWith(fig);
        const grid = fig.closest(".proof-grid");
        if (grid) grid.removeAttribute("data-export");
        markEditable();
        renderOpenItems();
      }
      st.dirty = true;
      toast("사진을 바꿨습니다.");
      afterImages().then(runAudit);
    };
    reader.readAsDataURL(file);
  });

  page.addEventListener("click", (e) => {
    const slot = e.target.closest(".slot-empty");
    if (slot) { pickFile({ kind: "proof", idx: Number(slot.dataset.proof), el: slot }); return; }
    const img = e.target.closest("img[data-replace]");
    if (img) {
      const key = img.dataset.replace;
      if (key.startsWith("proof-")) {
        const idx = Number(key.split("-")[1]);
        pickFile({ kind: "img", el: img, idx });
        return;
      }
      pickFile({ kind: "img", el: img });
    }
  });
  page.addEventListener("dragover", (e) => { if (e.target.closest("img[data-replace],.slot-empty")) e.preventDefault(); });
  page.addEventListener("drop", (e) => {
    const target = e.target.closest("img[data-replace],.slot-empty");
    if (!target) return;
    e.preventDefault();
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file || !file.type.startsWith("image/")) return;
    replaceTarget = target.matches(".slot-empty") ? { kind: "proof", idx: Number(target.dataset.proof), el: target } : { kind: "img", el: target };
    const dt = new DataTransfer();
    dt.items.add(file);
    const input = $("#replace-input");
    input.files = dt.files;
    input.dispatchEvent(new Event("change"));
  });

  let auditTimer = null;
  page.addEventListener("input", () => {
    st.dirty = true;
    clearTimeout(auditTimer);
    auditTimer = setTimeout(runAudit, 500);
  });

  // ------------------------------------------------------------------
  // 채우면 좋아지는 것
  // ------------------------------------------------------------------
  function renderOpenItems() {
    const p = current();
    const items = PB.openItems(p, { proof: st.proof.filter(Boolean) });
    $("#open-items").innerHTML = items.map(([t, s]) => `<div class="open-item"><b>${t}</b><span>${s}</span></div>`).join("");
  }

  // ------------------------------------------------------------------
  // 자동 검수 (detail-page-maker 8단계 + copywriting 검수)
  // ------------------------------------------------------------------
  const FORBIDDEN = [
    /최고(?!급)/, /1위/, /유일/, /100%\s*정품|정품\s*100%/, /완치|치료/, /최저가/, /초특가/, /오늘만/, /마감\s*임박/,
    /긴급/, /구매대행|대행\s*수수료/, /관세\s*폭탄|세금\s*폭탄/, /완전\s*면세/, /!/,
  ];
  const TONE = /([가-힣])(어요|아요|해요|예요|에요|돼요|세요|죠)(?=[\s.,)]|$)/g;

  /** 고객이 보게 될 글자만 — 꺼진 섹션·스튜디오 전용 요소 제외 */
  function visibleSections() {
    return $$(":scope > section", page).filter((s) => !s.hasAttribute("data-off"));
  }
  function exportText() {
    const clone = page.cloneNode(true);
    $$("[data-off], .slot-empty, .studio-hint, [data-export='skip']", clone).forEach((n) => n.remove());
    return clone.innerText || clone.textContent || "";
  }

  function runAudit() {
    const out = [];
    const add = (lv, msg, sub) => out.push({ lv, msg, sub });
    const secs = visibleSections();

    // 1. 이미지
    const imgs = secs.flatMap((s) => $$("img", s));
    const broken = imgs.filter((i) => i.complete && i.naturalWidth === 0);
    if (broken.length) add("fail", `깨진 이미지 ${broken.length}개`, broken.map((i) => i.getAttribute("src")).slice(0, 3).join("\n"));
    else add("pass", `이미지 ${imgs.length}개 모두 열림`);

    const text = exportText();

    // 2. 자리표시
    const ph = text.match(/\[확인 필요[^\]]*\]|준비\s?중|TODO|lorem|자리표시/gi);
    if (ph) add("fail", "자리표시 문구가 남아 있음", Array.from(new Set(ph)).join(", "));
    else add("pass", "자리표시·빈 상자 없음 (빈 사진 칸은 이미지에서 빠짐)");

    // 3. 금지 표현
    const hits = [];
    FORBIDDEN.forEach((re) => {
      const m = text.match(new RegExp(re.source, "g"));
      if (m) hits.push(...m);
    });
    if (hits.length) add("fail", "금지 표현", Array.from(new Set(hits)).join(", "));
    else add("pass", "금지 표현 없음 (최고·1위·최저가·구매대행·관세 폭탄·느낌표 등)");

    // 4. 톤 (~합니다)
    const tone = [];
    let m;
    TONE.lastIndex = 0;
    while ((m = TONE.exec(text)) && tone.length < 6) {
      const at = m.index;
      tone.push(text.slice(Math.max(0, at - 8), at + m[0].length).replace(/\s+/g, " "));
    }
    if (tone.length) add("warn", "~해요 체가 섞여 있음 (브랜드 톤은 ~합니다)", tone.join(" / "));
    else add("pass", "종결 톤 ~합니다로 통일");

    // 5. 같은 약속 반복 (copywriting: 같은 약속을 두 번 넘게 쓰지 않는다)
    const watch = ["주 3회", "7~14", "인보이스", "1차 책임", "공식 스토어"];
    const rep = watch.map((w) => [w, text.split(w).length - 1]).filter(([, n]) => n > 4);
    if (rep.length) add("warn", "같은 약속이 여러 번 나옴", rep.map(([w, n]) => `'${w}' ${n}회`).join(", ") + " — 요약·FAQ 반복은 의도한 것인지 확인");
    else add("pass", "같은 약속 반복 4회 이하");

    // 6. 정의문 제목
    const h2s = secs.map((s) => $(".h2, .h1", s)).filter(Boolean).map((h) => h.innerText.replace(/\s+/g, " ").trim());
    const defs = h2s.filter((t) => /(예요|이에요)$/.test(t));
    if (defs.length > 3) add("warn", `'~예요' 정의문 제목 ${defs.length}개`, defs.join(" / "));

    // 7. 길이·섹션 수
    const n = secs.length;
    add(n >= 12 ? "pass" : "warn", `섹션 ${n}개`, n >= 12 ? "" : "12개 이상을 권장합니다. 데이터가 없는 섹션이 빠졌습니다.");
    const platform = $("#platform").value;
    const W = platform === "coupang" ? 780 : 860;
    const scale = W / 480;
    const H = Math.round(page.scrollHeight);
    const maxH = Number($("#max-h").value) || 1500;
    const pieces = Math.ceil((H * scale) / (maxH * 0.85));
    $("#export-meta").textContent = `${W}×${Math.round(H * scale).toLocaleString()}px · 약 ${pieces}장`;
    add("pass", `전체 높이 ${H.toLocaleString()}px (480 기준) → ${W}px 폭에서 ${Math.round(H * scale).toLocaleString()}px`);

    // 8. 글자 크기 하한 (12px 미만 금지)
    const tiny = secs.flatMap((s) => $$("*", s)).filter((el) => el.childNodes.length && Array.from(el.childNodes).some((c) => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12);
    if (tiny.length) add("warn", `12px보다 작은 글자 ${tiny.length}곳`);
    else add("pass", "글자 크기 12px 이상");

    const fails = out.filter((o) => o.lv === "fail").length;
    const warns = out.filter((o) => o.lv === "warn").length;
    $("#audit-sum").textContent = fails ? `문제 ${fails} · 확인 ${warns}` : warns ? `확인 ${warns}` : "통과";
    $("#audit").innerHTML = out.map((o) => `<div class="ck ${o.lv}"><span class="d"></span><div>${o.msg}${o.sub ? `<span class="sub">${escapeHtml(o.sub)}</span>` : ""}</div></div>`).join("");

    $("#flow").innerHTML = secs.map((s, i) => {
      const h = $(".h2, .h1", s);
      return `<li><span class="no">${String(i + 1).padStart(2, "0")}</span>${h ? escapeHtml(h.innerText.replace(/\s+/g, " ")) : ""}</li>`;
    }).join("");
  }
  function escapeHtml(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }

  // ------------------------------------------------------------------
  // 내보내기 — 한 번 그린 뒤 섹션 경계에서 자른다 (platforms.md)
  // ------------------------------------------------------------------
  function setProgress(title, status, pct) {
    if (title) $("#export-title").textContent = title;
    if (status) $("#export-status").textContent = status;
    if (pct != null) $("#export-bar").style.width = pct + "%";
  }

  async function renderToCanvas(W) {
    if (typeof html2canvas !== "function") throw new Error("html2canvas 를 불러오지 못했습니다. 인터넷 연결을 확인하십시오.");
    if (document.activeElement) document.activeElement.blur();
    const scale = W / 480;

    // 스크롤 컨테이너 밖, 원점에 복제본을 놓고 그린다 — 확대·스크롤 영향 제거
    const holder = document.createElement("div");
    holder.style.cssText = "position:absolute;left:0;top:0;z-index:-1;pointer-events:none;";
    const clone = page.cloneNode(true);
    clone.classList.add("exporting");
    clone.removeAttribute("id");
    $$("[data-off]", clone).forEach((n) => n.remove());
    $$("[contenteditable]", clone).forEach((n) => n.removeAttribute("contenteditable"));
    holder.appendChild(clone);
    document.body.appendChild(holder);

    await document.fonts.ready;
    await Promise.all($$("img", clone).map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())));

    const total = Math.ceil(clone.scrollHeight);
    if (total * scale > 32000) {
      holder.remove();
      throw new Error(`전체 높이가 너무 깁니다(${Math.round(total * scale)}px). 섹션을 몇 개 끈 뒤 다시 시도하십시오.`);
    }

    // 자를 수 있는 선: 섹션 윗선(우선) · 섹션 안 블록 윗선 · 목록 항목 윗선
    const top0 = clone.getBoundingClientRect().top;
    const y = (el) => Math.round(el.getBoundingClientRect().top - top0);
    const secTops = new Set(), innerTops = new Set();
    $$(":scope > section", clone).forEach((sec) => {
      secTops.add(y(sec));
      Array.from(sec.children).forEach((ch) => {
        innerTops.add(y(ch));
        if (ch.children.length > 1 && /qlist|facts|rows|grid2|colors|steps|faq|rule-list|spec|checks|sum|desc|stats|kakao-list/.test(ch.className)) {
          Array.from(ch.children).forEach((g) => innerTops.add(y(g)));
        }
      });
    });

    const canvas = await html2canvas(clone, {
      scale,
      backgroundColor: "#ffffff",
      useCORS: true,
      logging: false,
      width: 480,
      height: total,
      windowWidth: 1280,
      windowHeight: total,
      scrollX: 0,
      scrollY: 0,
    });
    holder.remove();
    return { canvas, total, scale, secTops: [...secTops].sort((a, b) => a - b), innerTops: [...innerTops].sort((a, b) => a - b) };
  }

  function planCuts(total, scale, maxH, secTops, innerTops) {
    const maxCss = maxH / scale;
    const minCss = maxCss * 0.4; // 너무 짧은 조각 방지
    const pieces = [];
    let start = 0;
    while (total - start > maxCss) {
      const limit = start + maxCss;
      const inRange = (arr) => arr.filter((v) => v >= start + minCss && v <= limit);
      const s = inRange(secTops), c = inRange(innerTops);
      const cut = s.length ? Math.max(...s) : c.length ? Math.max(...c) : Math.floor(limit);
      pieces.push([start, cut]);
      start = cut;
    }
    pieces.push([start, total]);
    return pieces;
  }

  function download(canvas, name) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); resolve(); }, 400);
      }, "image/jpeg", 0.92);
    });
  }

  async function doExport(split) {
    const p = current();
    if (!p) return;
    const platform = $("#platform").value;
    const W = platform === "coupang" ? 780 : 860;
    const maxH = Number($("#max-h").value) || 1500;
    const base = `RICKY_${p.slug}_${platform}_${W}`;
    $("#export-modal").classList.add("show");
    setProgress(split ? "섹션별로 나눠 만드는 중" : "통이미지 만드는 중", "글꼴과 사진을 기다리는 중", 10);
    try {
      const r = await renderToCanvas(W);
      setProgress(null, `전체 ${r.canvas.width}×${r.canvas.height}px 렌더링 완료`, 60);
      if (!split) {
        await download(r.canvas, `${base}_전체.jpg`);
      } else {
        const cuts = planCuts(r.total, r.scale, maxH, r.secTops, r.innerTops);
        for (let i = 0; i < cuts.length; i++) {
          const [a, b] = cuts[i];
          const ya = Math.round(a * r.scale), yb = Math.min(r.canvas.height, Math.round(b * r.scale));
          const piece = document.createElement("canvas");
          piece.width = r.canvas.width;
          piece.height = yb - ya;
          piece.getContext("2d").drawImage(r.canvas, 0, ya, piece.width, piece.height, 0, 0, piece.width, piece.height);
          setProgress(null, `${i + 1} / ${cuts.length}장 저장 중 (높이 ${piece.height}px)`, 60 + Math.round(((i + 1) / cuts.length) * 38));
          await download(piece, `${base}_${String(i + 1).padStart(2, "0")}.jpg`);
        }
        toast(`${cuts.length}장을 내려받았습니다. 순서대로 올리시면 됩니다.`);
      }
      setProgress(null, "완료", 100);
      setTimeout(() => $("#export-modal").classList.remove("show"), 900);
    } catch (err) {
      console.error(err);
      setProgress("내보내기 실패", err.message || String(err), 100);
      setTimeout(() => $("#export-modal").classList.remove("show"), 4000);
    }
  }

  // ------------------------------------------------------------------
  // 편집본 저장 — scripts/export.py --html 이 읽는 파일.
  // 브라우저 내보내기(html2canvas)는 화면을 다시 그려 글꼴·줄바꿈이 어긋날 수 있어서,
  // 고친 상태 그대로 실제 크롬으로 찍을 수 있게 캔버스만 떼어 저장한다.
  // ------------------------------------------------------------------
  function saveEditedHtml() {
    const p = current();
    if (!p) return;
    if (document.activeElement) document.activeElement.blur();
    const clone = page.cloneNode(true);
    clone.removeAttribute("id");
    clone.classList.add("exporting");
    $$("[data-off], .slot-empty, .studio-hint, [data-export='skip']", clone).forEach((n) => n.remove());
    $$("[contenteditable]", clone).forEach((n) => { n.removeAttribute("contenteditable"); n.removeAttribute("spellcheck"); });
    const meta = { slug: p.slug, priceKrw: p.priceKrw || null, dataDate: DATA_DATE, audit: $("#audit-sum").textContent, savedAt: new Date().toISOString() };
    const doc = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8">
<meta name="ricky-export" content="${JSON.stringify(meta).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">
<title>${p.brand} ${p.name} 편집본</title></head>
<body>${clone.outerHTML}</body></html>`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([doc], { type: "text/html" }));
    a.download = `RICKY_${p.slug}_편집본.html`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    toast("편집본을 저장했습니다. export.py --html <파일> 로 JPG를 만드십시오.");
  }

  // ------------------------------------------------------------------
  // 새 상품 직접 등록 (데이터에 없는 상품 — 받은 값만으로 섹션을 만든다)
  // ------------------------------------------------------------------
  let newFiles = [];
  function readFiles(files) {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    return Promise.all(list.map((f) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); })));
  }
  function setNewFiles(files) {
    readFiles(files).then((urls) => { newFiles = newFiles.concat(urls); $("#new-count").textContent = `선택한 사진 ${newFiles.length}장`; });
  }
  $("#btn-new").addEventListener("click", () => { newFiles = []; $("#new-count").textContent = "선택한 사진 0장"; $("#new-modal").classList.add("show"); });
  $("#new-close").addEventListener("click", () => $("#new-modal").classList.remove("show"));
  $("#new-drop").addEventListener("click", () => $("#new-files").click());
  $("#new-files").addEventListener("change", (e) => setNewFiles(e.target.files));
  $("#new-drop").addEventListener("dragover", (e) => { e.preventDefault(); e.currentTarget.classList.add("over"); });
  $("#new-drop").addEventListener("dragleave", (e) => e.currentTarget.classList.remove("over"));
  $("#new-drop").addEventListener("drop", (e) => { e.preventDefault(); e.currentTarget.classList.remove("over"); setNewFiles(e.dataTransfer.files); });
  $("#new-submit").addEventListener("click", () => {
    const brand = $("#new-brand").value.trim();
    const name = $("#new-name").value.trim();
    if (!brand || !name) { toast("브랜드와 상품명을 넣어 주십시오."); return; }
    if (!newFiles.length) { toast("사진을 한 장 이상 올려 주십시오."); return; }
    const cat = $("#new-cat").value;
    const sizes = $("#new-sizes").value.split(",").map((s) => s.trim()).filter(Boolean);
    const p = {
      slug: "custom-" + Date.now(), brand, brandSlug: "custom", brandKo: brand, name,
      gender: "", genderKo: "", category: cat, categoryKo: { outerwear: "아우터", top: "상의", bag: "가방", accessory: "액세서리" }[cat],
      originCountry: null, originLabel: null, ckfta: false,
      material: $("#new-material").value.trim() || null, care: null, manufacturer: null, weightG: null,
      details: null, officialUrl: null, sizes: sizes.length ? sizes : ["ONE SIZE"],
      variants: [{ color: "", colorKo: "", cardImage: newFiles[0], detailImages: newFiles.slice(), specs: null }],
      customs: null,
    };
    products.unshift(p);
    $("#new-modal").classList.remove("show");
    renderBrandTabs();
    renderSelect();
    loadProduct(p.slug, { force: true });
    toast("직접 등록한 상품으로 만들었습니다. 새로고침하면 사라집니다.");
  });

  // ------------------------------------------------------------------
  // 확대·축소, 이벤트 연결
  // ------------------------------------------------------------------
  function applyZoom() {
    $("#stage-inner").style.zoom = st.zoom;
    $("#zoom-text").textContent = Math.round(st.zoom * 100) + "%";
  }
  $("#zoom-in").addEventListener("click", () => { st.zoom = Math.min(2, +(st.zoom + 0.1).toFixed(2)); applyZoom(); });
  $("#zoom-out").addEventListener("click", () => { st.zoom = Math.max(0.4, +(st.zoom - 0.1).toFixed(2)); applyZoom(); });

  $("#brand-tabs").addEventListener("click", (e) => {
    const b = e.target.closest(".brand-tab");
    if (!b) return;
    st.brand = b.dataset.brand;
    renderBrandTabs();
    renderList();
  });
  $("#search").addEventListener("input", (e) => { st.query = e.target.value; renderList(); });
  $("#plist").addEventListener("click", (e) => { const it = e.target.closest(".pitem"); if (it) loadProduct(it.dataset.slug); });
  $("#product-select").addEventListener("change", (e) => loadProduct(e.target.value));
  $("#hook-opts").addEventListener("change", (e) => { if (e.target.name === "hook") applyHook(e.target.value); });
  $("#sec-toggles").addEventListener("change", (e) => { const id = e.target.dataset.sec; if (id) toggleSection(id, e.target.checked); });
  $("#platform").addEventListener("change", runAudit);
  $("#max-h").addEventListener("change", runAudit);
  $("#btn-save-html").addEventListener("click", saveEditedHtml);
  $("#btn-export-full").addEventListener("click", () => doExport(false));
  $("#btn-export-split").addEventListener("click", () => doExport(true));
  window.addEventListener("beforeunload", (e) => { if (st.dirty) { e.preventDefault(); e.returnValue = ""; } });

  // ------------------------------------------------------------------
  // 시작
  // ------------------------------------------------------------------
  if (!products.length) {
    page.innerHTML = `<section><p class="lead">상품 데이터가 없습니다. <br>cd ~/스마일리키 && npx tsx 상세이미지/scripts/build-catalog-data.ts</p></section>`;
    return;
  }
  renderBrandTabs();
  renderSelect();
  const fromHash = decodeURIComponent(location.hash.replace(/^#/, ""));
  const first = products.find((p) => p.slug === fromHash) || products.find((p) => p.slug === "arcteryx-beta-jacket-men") || products[0];
  loadProduct(first.slug, { force: true });
  window.addEventListener("hashchange", () => {
    const s = decodeURIComponent(location.hash.replace(/^#/, ""));
    if (products.some((p) => p.slug === s)) loadProduct(s);
  });
  window.__studio = { st, products, runAudit, planCuts, renderToCanvas, loadProduct };
})();
