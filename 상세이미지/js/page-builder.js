/**
 * 상세페이지 조립기 — 상품 데이터(js/catalog-data.js) 한 건을 받아 .page 안의 섹션 HTML 을 만든다.
 *
 * 원칙 (detail-page-maker 스킬 + CLAUDE.md):
 *   - 받은 정보에 없는 숫자·스펙·후기는 쓰지 않는다. 근거가 없으면 섹션을 통째로 뺀다(why 에 이유).
 *   - 원산지는 데이터 값만. 없으면 행을 뺀다 — 브랜드로 추정하지 않는다 (규칙 5).
 *   - CKFTA 는 관세만 0% 이고 부가세 10% 는 부과된다고 항상 같이 쓴다.
 *   - 고객 문구는 ~합니다 (브랜드 톤, .omd/preferences.md #20). CTA 는 ~기 어간.
 *   - 금지: 최저가·초특가·오늘만·마감 임박·구매대행·관세 폭탄·100% 정품 보장·이모지·느낌표.
 *
 * 설득 순서: 멈추게 → 공감 → 해결 → 이유 → 증거 → 구성 → 안심 → 행동.
 * 뼈대는 docs/PDP-TEMPLATE.md(세레나마켓 스마트스토어 구조)의 신뢰 구축 순서를 따른다.
 */
(function () {
  "use strict";

  // 사업 사실 — 홈 약속 카드·정책 페이지에 이미 쓰인 값만 (src/app/(store)/page.tsx, policy/returns)
  const FACTS = {
    cadence: "주 3회",
    leadDays: "7~14",
    returnDays: 7,
  };

  const IMG_CAPTION = [
    [/-front-view$/, "정면"],
    [/-back-view$/, "뒷면"],
    [/-side-view$/, "측면"],
    [/-fabric-detail$/, "원단"],
    [/-full-body$/, "착용 전신"],
    [/-hood$/, "후드"],
    [/-hover$/, "착용 컷"],
  ];

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ft = (s) => (typeof window.toFormalTone === "function" ? window.toFormalTone(s) : s);
  const won = (n) => "₩" + Math.round(n).toLocaleString("ko-KR");
  const pct = (r) => Math.round(r * 100) + "%";

  /** 받침 유무로 조사 고르기 (가/이, 를/을, 는/은) */
  function josa(word, pair) {
    const ch = String(word).trim().slice(-1);
    const code = ch.charCodeAt(0);
    const has = code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 !== 0 : false;
    const [withB, without] = pair === "이/가" ? ["이", "가"] : pair === "을/를" ? ["을", "를"] : ["은", "는"];
    return word + (has ? withB : without);
  }

  function imgName(src) {
    return String(src).split("/").pop().replace(/\.(webp|avif|jpe?g|png)$/i, "");
  }
  function captionFor(src) {
    const n = imgName(src);
    for (const [re, label] of IMG_CAPTION) if (re.test(n)) return label;
    return "";
  }

  /** 국내 정상가 대비 할인율 (스토어 상품 상세와 같은 계산). 정상가가 없거나 더 싸지 않으면 null */
  function discountOf(p) {
    return p.krRetailKrw && p.priceKrw && p.krRetailKrw > p.priceKrw ? Math.round((1 - p.priceKrw / p.krRetailKrw) * 100) : null;
  }
  /** 가격을 설득 포인트로 쓰는 최소 할인율. 이보다 작으면 가격 섹션·훅을 빼고 점검표에만 남긴다 */
  const PRICE_MIN_OFF = 10;
  const priceWorthy = (p) => (discountOf(p) || 0) >= PRICE_MIN_OFF;
  /** 컬러마다 판매가가 다르면(코치) [최저, 최고] */
  function priceRange(p) {
    const xs = (p.variants || []).map((v) => v.priceKrw || p.priceKrw).filter(Boolean);
    if (!xs.length) return null;
    const lo = Math.min(...xs), hi = Math.max(...xs);
    return lo === hi ? null : [lo, hi];
  }
  /** 컬러별 예상 세액이 다르면 [최저, 최고] */
  function taxRange(p) {
    const cs = [p.customs].concat((p.variants || []).map((v) => v.customs)).filter(Boolean);
    const xs = cs.map((c) => (c.dutyFree ? 0 : c.totalTaxKrw));
    if (xs.length < 2) return null;
    const lo = Math.min(...xs), hi = Math.max(...xs);
    return lo === hi ? null : [lo, hi];
  }
  const taxText = (p) => {
    const r = taxRange(p);
    return r ? `약 ${won(r[0])} ~ ${won(r[1])}(컬러별 상이)` : `약 ${won((p.customs || {}).totalTaxKrw || 0)}`;
  };

  function groups(p) {
    return (p.details && Array.isArray(p.details.groups)) ? p.details.groups : [];
  }
  function group(p, label) {
    return groups(p).find((g) => g.label === label) || null;
  }
  /**
   * 번역되지 않은 공식몰 원문(한글이 하나도 없는 문장)은 고객 화면에 싣지 않는다.
   * 사전에 없는 문장은 import 가 영문 그대로 넘기기 때문이다 — 그 칸은 빠지고 점검표에 남는다.
   */
  // 숫자·기호뿐인 줄(예: 보온 등급 "5°C ~ -5°C")은 옮길 말이 없으니 통과시킨다
  // 대문자 약어(TEI·DWR·UPF 등 규격 표기)도 옮길 문장이 아니다
  const hasKo = (t) => {
    const x = String(t || "");
    return /[가-힣]/.test(x) || !/[A-Za-z]{2,}/.test(x.replace(/\b[A-Z]{2,5}\b/g, ""));
  };
  function untranslatedCount(p) {
    let n = 0;
    const d = p.details;
    if (d && d.description && !hasKo(d.description)) n++;
    if (d && d.fit && d.fit.text && !hasKo(d.fit.text)) n++;
    groups(p).forEach((g) => g.values.forEach((v) => { if (!hasKo(v)) n++; }));
    return n;
  }
  function featureList(p) {
    const g = group(p, "주요 특성");
    return g ? g.values.filter(hasKo).slice(0, 5) : [];
  }
  /** 핵심 기능 행: 공식몰 상세 그룹(핏·특성·공장 제외) → 없으면 색상별 공식 스펙(코치) */
  function featureRows(p) {
    const skip = new Set(["주요 특성", "디자인과 핏", "생산 공장"]);
    const clean = (list) => list
      .map((g) => ({ label: g.label, values: (g.values || []).filter(hasKo) }))
      .filter((g) => !skip.has(g.label) && g.values.length);
    let rows = clean(groups(p));
    if (!rows.length) {
      const v = (p.variants || []).find((x) => x.specs && x.specs.length);
      if (v) rows = clean(v.specs);
    }
    return rows.slice(0, 8);
  }
  function descParagraphs(p) {
    const d = p.details && p.details.description;
    if (!d) return [];
    return ft(d).split(/\n\s*\n/).map((s) => s.trim()).filter(hasKo);
  }
  /**
   * 첫 문장. 문장부호(. ? !) 뒤가 공백이거나 글 끝일 때만 끊고, 따옴표 안의 부호는 건너뛴다.
   * 예전에는 처음 나온 . 이나 ? 에서 바로 끊어서 `Atom 후디는 '오늘은 어떤 재킷을 입지?` 처럼
   * 인용문 한가운데서 잘렸다(2026-12-20, 아톰 후디 남녀). 소수점(2.5L)도 같은 이유로 건너뛴다.
   * 따옴표가 짝이 안 맞으면 잘못 자른 것이므로 쓰지 않는다.
   */
  function firstSentence(text, max) {
    if (!text) return "";
    const t = String(text);
    const PAIR = { "'": "'", '"': '"', "‘": "’", "“": "”", "「": "」", "『": "』" };
    const stack = [];
    let end = -1;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (stack.length && c === stack[stack.length - 1]) { stack.pop(); continue; }
      if (PAIR[c] && !(c === "'" && /[A-Za-z]/.test(t[i - 1] || "") && /[A-Za-z]/.test(t[i + 1] || ""))) { stack.push(PAIR[c]); continue; }
      if (!stack.length && /[.?!]/.test(c) && (i + 1 === t.length || /\s/.test(t[i + 1]))) { end = i; break; }
    }
    const s = (end >= 0 ? t.slice(0, end + 1) : t).trim();
    const quotes = (s.match(/['"‘’“”「」『』]/g) || []).length - (s.match(/[A-Za-z]'[A-Za-z]/g) || []).length;
    if (quotes % 2) return "";
    return s.length <= max ? s : "";
  }
  function isOneSize(p) {
    return !p.sizes || !p.sizes.length || (p.sizes.length === 1 && /one\s*size|^os$/i.test(p.sizes[0]));
  }

  /** 사진 배정: 대표 컷 · 소개 컷 · 디테일 컷이 서로 겹치지 않게 */
  function photoPlan(p, state) {
    // 색을 따로 고르지 않았으면 모델 착용 컷이 있는 색상을 대표로 쓴다 — 없으면 첫 색상
    const withModel = (p.variants || []).findIndex((x) => x.modelImages && x.modelImages.length);
    const idx = state.colorIdx != null ? state.colorIdx : Math.max(0, withModel);
    const v = (p.variants && p.variants[idx]) || (p.variants || [])[0] || { detailImages: [] };
    const imgs = (v.detailImages || []).slice();
    if (!imgs.length && v.cardImage) imgs.push(v.cardImage);
    const pick = (re) => {
      const i = imgs.findIndex((s) => re.test(imgName(s)));
      return i >= 0 ? imgs.splice(i, 1)[0] : null;
    };
    // 모델 착용 컷이 있으면 먼저 쓴다 — 고른 색상의 컷, 그다음 다른 색상의 컷 (운영자 2026-12-14:
    // "우리 모델컷이 최대한 많이"). 한 색상만 쓰면 다른 색상에 찍어 둔 컷이 통째로 빠졌다.
    const own = (v.modelImages || []).map((src) => ({ src, color: v.colorKo || "" }));
    const others = (p.variants || []).filter((x) => x !== v)
      .flatMap((x) => (x.modelImages || []).map((src) => ({ src, color: x.colorKo || "" })));
    const modelShots = own.concat(others);
    // 여러 색상의 착용 컷이 섞이면 어느 색인지 캡션으로 밝힌다
    const multiColor = new Set(modelShots.map((m) => m.color)).size > 1;
    const caps = {};
    if (multiColor) modelShots.forEach((m) => { if (m.color) caps[m.src] = `${m.color} 착용`; });
    const models = modelShots.map((m) => m.src);
    const modelSet = new Set(models);
    const hero = state.override.hero || models.shift() || pick(/-front-view$/) || imgs.shift() || null;
    // 제품 소개 섹션은 공식몰 설명이 있을 때만 생긴다. 없으면 그 자리 사진을 디테일로 넘긴다 —
    // 안 그러면 소개용으로 뽑힌 착용 컷이 화면에 안 나오고 사라진다
    const introOk = descParagraphs(p).length > 0;
    const intro = introOk ? (state.override.intro || models.shift() || pick(/-full-body$/) || pick(/-hover$/) || imgs.shift() || null) : null;
    // 디테일은 남은 모델 컷 전부 → 이름 있는 공식 컷 → 나머지. 모델 컷은 6장 상한에 걸리지 않는다
    const named = imgs.filter((s) => captionFor(s));
    const rest = imgs.filter((s) => !captionFor(s));
    const details = models.concat(named, rest).slice(0, Math.max(6, models.length));
    return { hero, intro, details, caps, modelSet };
  }

  // ------------------------------------------------------------------
  // 첫 화면 훅 후보 (persuasion.md §0 — 후보 3개, 가장 구체적인 것이 기본)
  // ------------------------------------------------------------------
  function hookCandidates(p) {
    const c = p.customs || {};
    const feats = featureList(p);
    const out = [];
    if (p.ckfta) {
      out.push({
        id: "ckfta", type: "숫자 · 원산지",
        kicker: "Made in Canada · 관세 0%",
        sub: "한-캐나다 FTA 적용 예상 상품입니다. <b>부가세 10%는 부과됩니다.</b>",
      });
    }
    const off = discountOf(p);
    if (priceWorthy(p)) {
      out.push({
        id: "price", type: "숫자 · 가격",
        kicker: `국내 정상가보다 ${off}% 낮게`,
        sub: `국내 정상가 <s>${won(p.krRetailKrw)}</s> → 판매가 <b>${won(p.priceKrw)}</b> (${priceRange(p) ? "대표 컬러 기준, " : ""}관세·부가세 별도)`,
      });
    }
    if (feats.length >= 2) {
      const lead = firstSentence(descParagraphs(p)[0], 64);
      out.push({
        id: "feats", type: "결과 먼저 · 공식 특성",
        kicker: feats.slice(0, 4).join(" · "),
        sub: lead ? esc(lead) : `${esc(p.brandKo)} 공식몰이 밝힌 <b>${esc(p.name)}</b>의 주요 특성입니다.`,
      });
    }
    if (p.packaging) {
      out.push({
        id: "pack", type: "구성 · 공식 포장",
        kicker: `${p.brandKo} 공식 기프트 박스째 배송`,
        sub: "블랙 기프트 박스와 로고 가먼트백을 <b>그대로 함께</b> 보내드립니다.",
      });
    }
    out.push({
      id: "source", type: "고민 호명 · 정품",
      kicker: "캐나다 공식 스토어 직접 매입",
      sub: "정품 확인이 먼저라면, <b>구매 인보이스</b>를 상품과 함께 보내드립니다.",
    });
    out.push({
      id: "speed", type: "숫자 · 배송",
      kicker: `${FACTS.cadence} 캘거리 출고`,
      sub: `출고일 기준 <b>영업일 ${FACTS.leadDays}일</b> 안에 받으실 수 있습니다.`,
    });
    if (p.customs) out.push({
      id: "ddu", type: "숫자 · 관세",
      kicker: c.dutyFree ? "목록통관 예상 상품" : "예상 관세까지 미리 안내",
      sub: c.dutyFree
        ? "미화 150달러 이하로 <b>관세·부가세 면제</b>가 예상됩니다."
        : `이 상품의 예상 관세·부가세는 <b>${taxText(p)}</b>입니다.`,
    });
    return out.slice(0, 3);
  }

  /** 첫 화면 칩 3개 — 훅이 이미 말한 약속은 빼고 고른다 */
  function heroChips(hookId, p) {
    const pool = [
      // 공식 패키지째 보내는 상품(캐나다구스)은 그 사실이 더 구체적인 칩이다
      p && p.packaging ? ["source", "공식 기프트 박스 포장"] : ["source", "캐나다 공식 스토어 매입"],
      ["receipt", "인보이스 동봉"],
      ["speed", `${FACTS.cadence} 항공 출고`],
      ["returns", `수령 ${FACTS.returnDays}일 내 교환·반품`],
    ];
    const drop = { source: ["source", "receipt"], speed: ["speed"], pack: ["source"] }[hookId] || ["receipt"];
    return pool.filter(([k]) => !drop.includes(k)).slice(0, 3).map(([, t]) => t);
  }

  // ------------------------------------------------------------------
  // 섹션 정의
  // ------------------------------------------------------------------
  const SECTIONS = [
    {
      id: "hero", title: "첫 화면", role: "멈추게",
      build(p, s, plan) {
        const hook = s.hook;
        const nameKo = [p.brandKo, p.name, p.genderKo].filter(Boolean).join(" ");
        return `
<section id="sec-hero" class="hero">
  <div class="wordmark">${esc(p.brand)}</div>
  <div class="kicker">${esc(hook.kicker)}</div>
  <h1 class="h1">${esc(p.name)}</h1>
  <p class="name-ko">${esc(nameKo)}</p>
  <p class="hook-sub">${hook.sub}</p>
  <div class="chip-row">${heroChips(hook.id, p).map((c) => `<span class="chip">${c}</span>`).join("")}</div>
  ${plan.hero ? `<div class="shot"><img src="${esc(plan.hero)}" alt="${esc(p.name)}" data-replace="hero"></div>` : ""}
</section>`;
      },
    },
    {
      id: "worry", title: "이런 걱정", role: "공감",
      build() {
        return `
<section id="sec-worry">
  <div class="eyebrow center">Before you buy</div>
  <h2 class="h2 center">해외에서 오는 상품,<br>이런 점이 걱정되시나요</h2>
  <ul class="qlist">
    <li class="q"><span class="num">1</span><p><b>정품</b>이 맞는지 확인하기 어렵다</p></li>
    <li class="q"><span class="num">2</span><p>주문하고 <b>언제 받는지</b> 알 수 없다</p></li>
    <li class="q"><span class="num">3</span><p><b>관세</b>가 얼마나 나올지 모른다</p></li>
    <li class="q"><span class="num">4</span><p>사이즈가 안 맞으면 <b>교환</b>이 안 될 것 같다</p></li>
  </ul>
  <div class="arrow-down"></div>
  <p class="answer-line">RICKY는 네 가지를<br>먼저 약속합니다</p>
</section>`;
      },
    },
    {
      id: "promise", title: "네 가지 약속", role: "해결",
      build() {
        return `
<section id="sec-promise" class="inv">
  <div class="eyebrow center">Why RICKY</div>
  <h2 class="h2 center">캐나다에서 사서<br>직접 보내드립니다</h2>
  <div class="stats">
    <div class="stat"><strong>동봉</strong><span>구매 인보이스</span></div>
    <div class="stat"><strong>${FACTS.cadence}</strong><span>캘거리 항공 출고</span></div>
    <div class="stat"><strong>${FACTS.leadDays}<small>일</small></strong><span>출고 후 도착 (영업일)</span></div>
    <div class="stat"><strong>${FACTS.returnDays}<small>일</small></strong><span>수령 후 교환·반품 신청</span></div>
  </div>
  <div class="facts">
    <div class="fact"><h4>1. 캐나다 공식 스토어에서 직접 매입합니다</h4><p>현지 파트너나 도매상을 거치지 않습니다. 글로벌 워런티 접수에 필요한 구매 인보이스를 상품과 함께 동봉합니다.</p></div>
    <div class="fact"><h4>2. 정기 항공 출고</h4><p>캘거리에서 밴쿠버를 거쳐 인천으로 갑니다. 단계별 일정은 아래 배송 안내에 적어 두었습니다.</p></div>
    <div class="fact"><h4>3. 예상 세액을 미리 알려드립니다</h4><p>판매가에 관세·부가세는 포함되어 있지 않습니다. 이 상품의 예상 세액은 아래 관세 안내에 적어 두었습니다.</p></div>
    <div class="fact"><h4>4. 수령 후 ${FACTS.returnDays}일 이내 교환·반품</h4><p>해외 배송 상품이어도 받습니다. 배송 중 파손·분실의 1차 책임은 RICKY가 집니다.</p></div>
  </div>
</section>`;
      },
    },
    {
      id: "price", title: "가격", role: "이유",
      need(p) {
        if (!discountOf(p)) return "국내 정상가가 확인된 상품이 아니거나 판매가가 더 낮지 않습니다";
        return priceWorthy(p) ? "" : `국내 정상가보다 ${discountOf(p)}% 낮아 설득 포인트로 약합니다(${PRICE_MIN_OFF}% 이상일 때 넣음)`;
      },
      build(p, s) {
        const c = p.customs || {};
        const off = discountOf(p);
        const pr = priceRange(p);
        const tax = !p.customs ? null : c.dutyFree ? 0 : c.totalTaxKrw;
        const rows = [
          ["국내 정상가", `<s>${won(p.krRetailKrw)}</s>`],
          ["RICKY 판매가", `<b>${won(p.priceKrw)}</b>${pr ? " (대표 컬러 기준)" : ""}`],
        ];
        if (tax != null && !taxRange(p)) rows.push(["예상 관세·부가세", c.dutyFree ? "목록통관(면세) 예상" : `약 ${won(tax)}`]);
        // 세금을 더해도 국내 정상가보다 낮을 때만 합계를 보여준다. 세액 자체는 관세 섹션에 항상 나간다
        if (tax != null && !taxRange(p) && p.priceKrw + tax < p.krRetailKrw) rows.push(["세금까지 더해도", `약 ${won(p.priceKrw + tax)}`]);
        return `
<section id="sec-price">
  <div class="eyebrow">Price</div>
  <h2 class="h2">국내 정상가보다<br>${off}% 낮습니다</h2>
  <div class="bignum"><small>국내 정상가 대비</small><strong>${off}<sub>%</sub></strong></div>
  <div class="spec">${rows.map(([k, v]) => `<div class="tr"><div class="th">${esc(k)}</div><div class="td">${v}</div></div>`).join("")}</div>
  <p class="note">국내 정상가는 같은 상품의 국내 정식 판매가로, ${esc(s.dataDate)} 기준입니다. 판매가에 한국 관세·부가세는 포함되어 있지 않습니다.</p>
</section>`;
      },
    },
    {
      id: "intro", title: "제품 소개", role: "이유",
      need: (p) => (descParagraphs(p).length ? "" : "공식몰 설명 없음"),
      build(p, s, plan) {
        const paras = descParagraphs(p);
        const tip = p.details && p.details.productTip;
        return `
<section id="sec-intro">
  <div class="eyebrow">About</div>
  <h2 class="h2">${esc(josa(p.brandKo, "이/가"))} 설명하는<br>${esc(p.name)}</h2>
  ${plan.intro ? `<div class="intro-shot"><img src="${esc(plan.intro)}" alt="${esc(p.name)} 착용" data-replace="intro"></div>` : ""}
  <div class="desc mt-l">${paras.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
  ${tip ? `<div class="tipbox"><b>공식몰 팁</b>${esc(ft(tip))}</div>` : ""}
  <p class="note">브랜드 공식몰 설명을 한국어로 옮겼습니다.</p>
</section>`;
      },
    },
    {
      id: "features", title: "핵심 기능", role: "이유",
      need: (p) => (featureRows(p).length || featureList(p).length ? "" : "공식 스펙 없음"),
      build(p) {
        const feats = featureList(p);
        const rows = featureRows(p);
        return `
<section id="sec-features">
  <div class="eyebrow">Features</div>
  <h2 class="h2">한눈에 보는<br>주요 기능</h2>
  ${feats.length ? `<div class="chips-big">${feats.map((f) => `<span class="chip">${esc(ft(f))}</span>`).join("")}</div>` : ""}
  ${rows.length ? `<div class="rows">${rows.map((g, i) => `
    <div class="row"><span class="badge">${i + 1}</span><div><h4>${esc(ft(g.label))}</h4><ul>${g.values.map((v) => `<li>${esc(ft(v))}</li>`).join("")}</ul></div></div>`).join("")}
  </div>` : ""}
</section>`;
      },
    },
    {
      id: "details", title: "디테일 컷", role: "증거",
      need: (p, s, plan) => (plan.details.length >= 2 ? "" : "남는 사진 2장 미만"),
      build(p, s, plan) {
        // 2열 격자라 홀수면 한 칸이 빈다. 공식 컷을 하나 빼서 맞추고, 전부 우리 착용 컷이면 빼지 않고
        // 마지막 한 장을 가로로 넓힌다 (우리 컷은 버리지 않는다)
        let list = plan.details.slice();
        let wideLast = false;
        if (list.length % 2) {
          const ms = plan.modelSet || new Set();
          let j = -1;
          for (let k = list.length - 1; k >= 0; k--) if (!ms.has(list[k])) { j = k; break; }
          if (j >= 0) list.splice(j, 1); else wideLast = true;
        }
        return `
<section id="sec-details">
  <div class="eyebrow">Details</div>
  <h2 class="h2">가까이에서 본<br>디테일</h2>
  <div class="grid2">${list.map((src, i) => {
    const cap = (plan.caps && plan.caps[src]) || captionFor(src);
    return `<figure${wideLast && i === list.length - 1 ? ' class="wide"' : ""}><div class="pic"><img src="${esc(src)}" alt="${esc(p.name)} ${esc(cap || "디테일")}" data-replace="detail-${i}"></div>${cap ? `<figcaption>${esc(cap)}</figcaption>` : ""}</figure>`;
  }).join("")}</div>
</section>`;
      },
    },
    {
      id: "colors", title: "컬러", role: "구성",
      need: (p) => ((p.variants || []).some((v) => v.colorKo) ? "" : "색상 정보 없음"),
      build(p) {
        const vs = p.variants.slice(0, 8);
        return `
<section id="sec-colors">
  <div class="eyebrow">Colours</div>
  <h2 class="h2">${vs.length}가지 컬러</h2>
  <div class="colors ${vs.length === 1 ? "n1" : ""}">${vs.map((v, i) => `
    <figure><div class="pic"><img src="${esc(v.cardImage)}" alt="${esc(v.colorKo)}" data-replace="color-${i}"></div><figcaption><b>${esc(v.colorKo)}</b><span>${esc(v.color)}</span></figcaption></figure>`).join("")}
  </div>
  <p class="note">색상명은 공식몰 표기입니다. 화면 설정에 따라 실제 색과 다르게 보일 수 있습니다.</p>
</section>`;
      },
    },
    {
      id: "fit", title: "핏·사이즈", role: "구성",
      need: (p) => (p.details && p.details.fit && hasKo(p.details.fit.label)) || !isOneSize(p) ? "" : "원사이즈·핏 정보 없음",
      build(p) {
        const rawFit = p.details && p.details.fit;
        const fit = rawFit && hasKo(rawFit.label) ? { label: rawFit.label, text: hasKo(rawFit.text) ? rawFit.text : null } : null;
        const m0 = group(p, "디자인과 핏");
        const measure = m0 && m0.values.some(hasKo) ? { values: m0.values.filter(hasKo) } : null;
        const sizes = isOneSize(p) ? [] : p.sizes;
        const range = sizes.length > 1 ? `${sizes[0]}부터 ${sizes[sizes.length - 1]}까지` : sizes.length ? sizes[0] : "원사이즈";
        const title = fit && fit.label ? `${esc(ft(fit.label))} 핏,<br>${esc(range)}` : `사이즈는<br>${esc(range)}`;
        return `
<section id="sec-fit">
  <div class="eyebrow">Fit &amp; Size</div>
  <h2 class="h2">${title}</h2>
  ${fit && fit.label ? `<span class="fit-label">핏 · ${esc(ft(fit.label))}</span>` : ""}
  ${fit && fit.text ? `<p class="lead">${esc(ft(fit.text))}</p>` : ""}
  ${sizes.length ? `<div class="size-chips">${sizes.map((z) => `<span class="chip">${esc(z)}</span>`).join("")}</div>` : ""}
  ${measure ? `<ul class="measure">${measure.values.map((v) => `<li>${esc(ft(v))}</li>`).join("")}</ul>` : ""}
  <p class="note">사이즈는 브랜드 공식 표기를 따릅니다. 실측이 필요하시면 주문 전에 문의해 주십시오.</p>
</section>`;
      },
    },
    {
      id: "spec", title: "상품 정보", role: "증거",
      build(p) {
        let host = "";
        try { host = p.officialUrl ? new URL(p.officialUrl).hostname.replace(/^www\./, "") : ""; } catch (e) { host = ""; }
        const rows = [
          ["브랜드", `${p.brand} (${p.brandKo})`],
          ["상품명", p.name],
          ["분류", [p.genderKo, p.categoryKo].filter(Boolean).join(" ")],
          ["소재", p.material ? ft(p.material) : ""],
          ["세탁·취급", p.care ? ft(p.care) : ""],
          // 제조국을 모르면 스토어 고시 표와 같은 나열 문구(src/lib/disclosure.ts). 표시용이다
          ["제조국", p.originLabel || p.originNote || ""],
          ["제조사", p.manufacturer || ""],
          ["무게", p.weightG ? `약 ${p.weightG}g (공식몰 표기)` : ""],
          ["표기 출처", host ? `브랜드 공식몰 (${host})` : ""],
        ].filter((r) => r[1]);
        return `
<section id="sec-spec">
  <div class="eyebrow">Information</div>
  <h2 class="h2">상품 정보</h2>
  <div class="spec">${rows.map(([k, v]) => `<div class="tr"><div class="th">${esc(k)}</div><div class="td">${esc(v)}</div></div>`).join("")}</div>
  <p class="note">소재·세탁 정보는 케어 라벨 또는 브랜드 공식몰 표기를 옮긴 것입니다.</p>
</section>`;
      },
    },
    {
      id: "inspection", title: "출고 전 검수", role: "증거",
      build(p, s) {
        const photos = s.proof || [];
        const slots = [0, 1].map((i) => photos[i]
          ? `<figure><div class="pic"><img src="${photos[i]}" alt="검수 사진 ${i + 1}" data-replace="proof-${i}"></div><figcaption>${i === 0 ? "실물 택과 시리얼 번호입니다." : "출고 전 포장 상태입니다."}</figcaption></figure>`
          : `<div class="slot-empty" data-proof="${i}">검수 사진 ${i + 1}<br>눌러서 올리기<br>(비어 있으면 이미지에서 빠짐)</div>`).join("");
        return `
<section id="sec-inspection">
  <div class="eyebrow">Inspection</div>
  <h2 class="h2">출고 전에<br>실물을 촬영해 남깁니다</h2>
  <p class="lead">포장하기 전에 아래 항목을 사진으로 기록합니다. 보정하지 않은 원본 그대로입니다.</p>
  <ul class="checks">
    <li><span><b>정품 택</b>과 시리얼 번호</span></li>
    <li><span>주요 <b>봉제·마감</b> 상태</span></li>
    <li><span><b>사이즈 라벨</b>과 주문 옵션 일치 여부</span></li>
    <li><span>출고 직전 <b>포장</b> 상태</span></li>
  </ul>
  <div class="proof-grid" ${photos.length ? "" : 'data-export="skip"'}>${slots}</div>
</section>`;
      },
    },
    {
      id: "packaging", title: "포장", role: "안심",
      // 스토어 상품 상세 '포장'과 같은 데이터 (src/lib/packaging.ts → build-catalog-data.ts)
      need: (p) => (p.packaging ? "" : "공식 패키지 대상 아님"),
      build(p) {
        const k = p.packaging;
        return `
<section id="sec-packaging">
  <div class="eyebrow">Packaging</div>
  <h2 class="h2">공식 기프트 박스 그대로<br>보내드립니다</h2>
  <p class="lead">${esc(k.body)}</p>
  <div class="pack">${k.images.map((im, i) => `
    <figure><img src="${esc(im.src)}" alt="${esc(im.alt)}" width="${im.width}" height="${im.height}" data-replace="pack-${i}"><figcaption>${esc(im.alt.replace(/^캐나다구스\s*/, ""))}</figcaption></figure>`).join("")}
  </div>
  <p class="note">사진: ${esc(k.source.label)} (${esc(k.source.checked)} 확인)</p>
</section>`;
      },
    },
    {
      id: "shipping", title: "배송", role: "안심",
      build() {
        const steps = [
          ["매입", "주문이 확인되면 RICKY 명의로 매입합니다."],
          ["검수", "택·시리얼·봉제 상태를 사진으로 기록합니다."],
          ["출고", "캘거리에서 항공 화물로 출고합니다."],
          ["통관", "밴쿠버를 거쳐 인천세관에서 수입 통관합니다."],
          ["배송", "국내 택배로 받으실 주소까지 보내드립니다."],
        ];
        return `
<section id="sec-shipping">
  <div class="eyebrow">Shipping</div>
  <h2 class="h2">캘거리에서 인천까지<br>다섯 단계로 보냅니다</h2>
  <div class="bignum"><small>캘거리 출고 후 받으실 때까지</small><strong>${FACTS.leadDays}<sub>영업일</sub></strong><p>통관 일정과 항공편 사정에 따라 달라질 수 있습니다.</p></div>
  <div class="steps">${steps.map(([t, d], i) => `
    <div class="step"><div><em>STEP</em><span class="n">0${i + 1}</span></div><div><h4>${t}</h4><p>${d}</p></div></div>`).join("")}
  </div>
</section>`;
      },
    },
    {
      id: "customs", title: "관세·부가세", role: "안심",
      build(p, s) {
        const c = p.customs || {};
        const rate = c.appliedDutyRate || 0;
        const catRate = { outerwear: 0.13, top: 0.13, bottom: 0.13, bag: 0.08, accessory: 0.08, shoes: 0.13 }[p.category] ?? 0.13;
        const big = !p.customs ? "" : c.dutyFree
          ? `<div class="bignum"><small>이 상품의 예상 관세·부가세</small><strong>${won(0)}</strong><p>판매가가 미화 150달러 이하라 목록통관(면세) 대상으로 예상됩니다. 같은 날 도착하는 다른 상품과 합산되면 달라질 수 있습니다.</p></div>`
          : taxRange(p)
          ? `<div class="bignum"><small>이 상품의 예상 관세·부가세</small><strong style="font-size:40px">${won(taxRange(p)[0])} ~ ${won(taxRange(p)[1])}</strong><p>컬러마다 판매가가 달라 예상 세액도 다릅니다.<br>판매가와 이 상품 배송비 기준, 관세 환율 ${Number(c.usdKrwRate).toLocaleString("ko-KR")}원 적용<br>${esc(s.dataDate)} 기준 예상이며 통관 시점 환율에 따라 달라집니다.</p></div>`
          : `<div class="bignum"><small>이 상품의 예상 관세·부가세</small><strong>약 ${won(c.totalTaxKrw)}</strong><p>관세 ${won(c.dutyKrw)}${c.ckftaApplied ? "(한-캐나다 FTA)" : ` (${pct(rate)})`} + 부가세 ${won(c.vatKrw)}<br>판매가와 이 상품 배송비 기준, 관세 환율 ${Number(c.usdKrwRate).toLocaleString("ko-KR")}원 적용<br>${esc(s.dataDate)} 기준 예상이며 통관 시점 환율에 따라 달라집니다.</p></div>`;
        return `
<section id="sec-customs">
  <div class="eyebrow">Customs</div>
  <h2 class="h2">관세·부가세는<br>미리 계산해 드립니다</h2>
  <p class="lead">판매가에는 한국 관세·부가세가 포함되어 있지 않습니다. 과세 대상이면 통관할 때 받으시는 분이 납부하십니다.</p>
  ${big}
  <div class="rule-list">
    ${p.ckfta ? `<div class="rule strong"><h4>캐나다산 — 관세 0%, 부가세 10%</h4><p>원산지가 캐나다라 한-캐나다 FTA로 관세가 면제될 것으로 예상됩니다. 부가세 10%는 그대로 부과됩니다.</p></div>` : ""}
    <div class="rule"><h4>미화 150달러 이하는 면세</h4><p>물품 가격이 미화 150달러 이하면 관세와 부가세가 모두 면제됩니다(목록통관). 국제 배송비는 이 기준에 넣지 않습니다.</p></div>
    <div class="rule"><h4>넘으면 전체 금액에 과세</h4><p>초과분이 아니라 물품 가격과 국제 운임을 더한 전체 금액에 관세${p.ckfta ? "" : `(이 상품 ${pct(catRate)})`}와 부가세 10%가 붙습니다.</p></div>
    <div class="rule"><h4>같은 날 도착하면 합산</h4><p>같은 날 같은 분께 도착하는 상품은 합산해 과세될 수 있습니다. 여러 건을 나눠 주문하실 때 참고해 주십시오.</p></div>
    <div class="rule"><h4>개인통관고유부호 필요</h4><p>주문하실 때 개인통관고유부호(P로 시작하는 13자리)가 필요합니다. 받는 분의 성명·연락처·통관부호·주소가 모두 일치해야 통관이 늦어지지 않습니다.</p></div>
  </div>
</section>`;
      },
    },
    {
      id: "faq", title: "자주 묻는 질문", role: "반론 처리",
      build(p) {
        const c = p.customs || {};
        const tax = !p.customs
          ? "판매가에 관세·부가세는 포함되어 있지 않습니다. 미화 150달러를 넘으면 통관할 때 받으시는 분이 납부하십니다."
          : c.dutyFree
          ? "이 상품은 미화 150달러 이하라 목록통관(면세)이 예상됩니다. 같은 날 도착하는 다른 상품과 합산되면 과세될 수 있습니다."
          : `판매가에 관세·부가세는 포함되어 있지 않습니다. 이 상품의 예상 세액은 ${taxText(p)}이며, 통관할 때 받으시는 분이 납부하십니다.`;
        const qa = [
          ["정품 맞나요?", "캐나다 공식 스토어에서 RICKY가 직접 매입합니다. 구매 인보이스를 상품과 함께 보내드립니다."],
          ["주문하면 언제 받나요?", `${FACTS.cadence} 캘거리에서 출고하며, 출고일 기준 영업일 ${FACTS.leadDays}일 안에 받으실 수 있습니다.`],
          ["관세는 얼마나 나오나요?", tax],
          ["사이즈가 안 맞으면 교환되나요?", `수령일로부터 ${FACTS.returnDays}일 이내에 같은 상품의 다른 사이즈·색상으로 교환하실 수 있습니다. 단순 변심이면 국제 배송비와 반송비가 실비로 발생합니다.`],
          ["배송 중에 분실되면 어떻게 하나요?", "국제 배송 중 발생한 파손·분실은 RICKY가 1차 책임을 집니다. 고객센터로 연락 주시면 바로 확인합니다."],
        ];
        return `
<section id="sec-faq">
  <div class="eyebrow">FAQ</div>
  <h2 class="h2">자주 묻는 질문</h2>
  <div class="faq">${qa.map(([q, a]) => `<div class="qa"><p class="qq">${esc(q)}</p><p class="aa">${esc(a)}</p></div>`).join("")}</div>
</section>`;
      },
    },
    {
      id: "returns", title: "교환·반품·고지", role: "안심",
      build() {
        return `
<section id="sec-returns">
  <div class="eyebrow">Returns</div>
  <h2 class="h2">수령 후 ${FACTS.returnDays}일 이내<br>교환·반품 가능</h2>
  <p class="lead">해외에서 오는 상품이라 교환·반품을 받지 않는 곳이 많습니다. RICKY는 받습니다. 신청은 고객센터로 먼저 연락 주십시오.</p>
  <table class="cmp">
    <thead><tr><th>경우</th><th>비용과 범위</th></tr></thead>
    <tbody>
      <tr><td>상품 하자·오배송</td><td>왕복 배송비를 RICKY가 부담합니다.</td></tr>
      <tr><td>단순 변심</td><td>처음 국제 배송비와 반송비가 실비로 발생합니다.</td></tr>
      <tr><td>교환 범위</td><td>같은 상품의 다른 사이즈·색상만 가능합니다.</td></tr>
    </tbody>
  </table>
  <div class="legal">
    <p><b>판매자 고지</b> RICKY는 캐나다 공식 스토어에서 상품을 직접 매입해 판매하는 독립 사업자입니다. 각 브랜드의 공식 수입사·총판·대리점이 아니며, 브랜드와 직접적인 제휴 관계는 없습니다. 국제 배송 중 발생한 파손·분실에 대한 1차 책임은 RICKY가 집니다.</p>
    <p><b>문의</b> 상품 Q&amp;A 또는 고객센터 1:1 문의로 연락 주십시오.</p>
  </div>
</section>`;
      },
    },
    {
      id: "final", title: "마지막 요약", role: "행동",
      build(p) {
        const c = p.customs || {};
        const colors = (p.variants || []).map((v) => v.colorKo).filter(Boolean);
        const items = [
          ["상품", p.name.toLowerCase().startsWith(p.brand.toLowerCase()) ? p.name : `${p.brand} ${p.name}`],
          ["컬러", colors.length > 5 ? `${colors.slice(0, 5).join(", ")} 외 ${colors.length - 5}가지` : colors.join(", ")],
          ["사이즈", isOneSize(p) ? "원사이즈" : p.sizes.join(" · ")],
          ["판매가", p.priceKrw ? `${priceRange(p) ? `${won(priceRange(p)[0])} ~ ${won(priceRange(p)[1])} (컬러별 상이)` : won(p.priceKrw)} · 관세·부가세 별도` : ""],
          ["출고", `${FACTS.cadence} 캘거리 항공 출고`],
          ["도착", `출고 후 영업일 ${FACTS.leadDays}일`],
          ["관세", !p.customs ? "판매가에 미포함 · 과세 시 받으실 때 납부" : c.dutyFree ? "목록통관(면세) 예상" : `예상 ${taxText(p)} · 받으실 때 납부`],
          ["교환·반품", `수령 후 ${FACTS.returnDays}일 이내 신청`],
        ].filter((r) => r[1]);
        return `
<section id="sec-final" class="inv">
  <div class="eyebrow center">Summary</div>
  <h2 class="h2 center">주문 전<br>마지막 확인</h2>
  <ul class="sum">${items.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join("")}</ul>
  <div class="cta">컬러와 사이즈 고르기</div>
  <p class="cta-note">구매는 이 페이지 위쪽 옵션에서 하실 수 있습니다.</p>
</section>`;
      },
    },
  ];

  /**
   * @param p      상품
   * @param state  { hookId, colorIdx, off:Set<sectionId>, override:{hero,intro}, proof:[dataURL], dataDate }
   * @returns { html, sections:[{id,title,role,available,why,on}], hooks, plan }
   */
  function render(p, state) {
    const hooks = hookCandidates(p);
    const hook = hooks.find((h) => h.id === state.hookId) || hooks[0];
    const s = Object.assign({ override: {}, proof: [], off: new Set() }, state, { hook });
    const plan = photoPlan(p, s);
    const sections = [];
    let html = "";
    SECTIONS.forEach((def, i) => {
      const why = def.need ? def.need(p, s, plan) : "";
      const available = !why;
      const on = available && !s.off.has(def.id);
      sections.push({ id: def.id, no: i + 1, title: def.title, role: def.role, available, why, on });
      if (available) {
        let block = def.build(p, s, plan);
        if (!on) block = block.replace("<section ", '<section data-off="1" ');
        html += block;
      }
    });
    return { html, sections, hooks, hook, plan };
  }

  /** 고객 화면에 안 나오는 점검표 (missing-info.md 의 open-items) */
  function openItems(p, state) {
    const out = [];
    if (!p.originCountry && p.originNote) out.push(["제조국은 나열 표기", `상품 정보 표에 "${p.originNote}"로 나갑니다(스토어 고시 표와 같음). 관세는 협정세율 없이 계산했습니다. 실물 라벨로 확인되면 카탈로그에 넣고 데이터를 다시 만드십시오.`]);
    else if (!p.originCountry) out.push(["제조국 미확인", "상품 정보 표에서 제조국 행이 빠졌습니다. 실물 라벨이나 공식몰(한국 공식몰 고시 포함) 표기를 확인해 카탈로그에 넣고 데이터를 다시 만드십시오."]);
    if (p.priceKrw) out.push(["가격이 이미지에 들어감", `판매가 ${won(p.priceKrw)}${discountOf(p) ? `·국내 정상가 ${won(p.krRetailKrw)}` : ""}가 이미지에 박힙니다. 스마트스토어 판매가와 같은지 확인하고, 가격이 바뀌면 데이터를 다시 만들어 다시 내보내십시오. 원하지 않으면 가격 섹션을 끄십시오.`]);
    if (!p.details) out.push(["공식몰 상세 없음", "제품 소개·핵심 기능 섹션이 빠졌습니다. 공식몰 설명을 수집하면 채워집니다."]);
    const nEn = untranslatedCount(p);
    if (nEn) out.push([`번역 안 된 공식몰 문장 ${nEn}개`, "영문 그대로라 상세페이지에서 뺐습니다(스토어 화면에는 영문으로 나갑니다). 문장 사전(scripts/brand-details.mjs)에 번역을 넣고 카탈로그를 다시 만들면 들어갑니다."]);
    if (!p.material) out.push(["소재 미확인", "상품 정보 표에서 소재 행이 빠졌습니다. 케어 라벨이나 공식몰 표기를 넣으십시오."]);
    if (!p.care) out.push(["세탁·취급 미확인", "상품 정보 표에서 세탁·취급 행이 빠졌습니다."]);
    if (p.packaging) out.push(["포장 사진이 작음", "공식몰 포장 사진이 248px 원본이라 작게 들어갑니다. 실제로 받은 기프트 박스·가먼트백을 찍어 사진을 누르고 바꾸면 크게 들어갑니다."]);
    if (!(state.proof || []).length) out.push(["검수 사진 없음", "검수 섹션은 체크리스트만 나갑니다. 이 상품의 실제 검수 사진을 칸에 올리면 들어갑니다. 상품 사진을 검수 사진처럼 쓰지 않습니다."]);
    if (p.customs && !p.customs.dutyFree && p.customs.shippingEstimated) out.push(["배송비가 무게 추정값", "예상 세액에 들어간 배송비가 무게 기준 계산값입니다(스토어와 같음). 관리자 상품 화면에서 이 상품의 배송비를 정하면 더 정확해집니다."]);
    if (!p.customs) out.push(["예상 세액 없음", "직접 등록한 상품은 판매가를 몰라 예상 세액을 계산하지 못했습니다. 관세 섹션에는 규칙만 나갑니다."]);
    out.push(["관세 환율 고정값", `예상 세액은 ${Number((p.customs || {}).usdKrwRate || 1380).toLocaleString("ko-KR")}원(src/lib/checkout.ts)으로 계산했습니다. 고시환율이 크게 바뀌면 데이터를 다시 만드십시오.`]);
    out.push(["후기 섹션 없음", "실제 구매 후기가 생기면 추가할 수 있습니다. 지어낸 후기·별점은 넣지 않습니다."]);
    out.push(["문의 채널 문구", "마지막 고지의 문의 채널(상품 Q&A·1:1 문의)이 스마트스토어 운영 방식과 맞는지 확인하십시오."]);
    return out;
  }

  window.PageBuilder = { render, openItems, hookCandidates, heroChips, SECTIONS, FACTS };
})();
