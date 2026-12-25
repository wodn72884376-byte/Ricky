/**
 * 상세페이지 조립기 — 상품 데이터(js/catalog-data.js) 한 건을 받아 .page 안의 섹션 HTML 을 만든다.
 *
 * 원칙:
 *   - 받은 정보에 없는 숫자·스펙·후기는 쓰지 않는다. 근거가 없으면 섹션을 통째로 뺀다(why 에 이유).
 *   - 국내 정가·가격 비교는 넣지 않는다 (운영자 결정 2026-12-25).
 *   - 원산지는 데이터 값만. 없으면 행을 뺀다 — 브랜드로 추정하지 않는다.
 *   - CKFTA 는 관세만 0% 이고 부가세 10% 는 부과된다고 항상 같이 쓴다.
 *   - 고객 문구는 ~합니다 (브랜드 톤, .omd/preferences.md #20). 고객 대면은 '구매' 표기(#38), 법적 고지만 '직접 매입'.
 *   - 금지: 최저가·초특가·오늘만·마감 임박·구매대행·관세 폭탄·100% 정품 보장·이모지·느낌표.
 */
(function () {
  "use strict";

  const FACTS = {
    cadence: "주 3회",
    leadDays: "7~14",
    returnDays: 7,
    // 원본: src/lib/returns-policy.ts · src/lib/customs/index.ts (운영자 승인 2026-12-25). 고치면 함께 고친다.
    // 하자·오배송이 "7일이 지나면 안 된다"고 읽히게 쓰지 않는다 — 전자상거래법 제17조 3항이 3개월·30일을 보장한다.
    defectWindow: "수령일로부터 7일 이내에 접수해 주시기 바랍니다. 왕복 배송비는 RICKY가 부담합니다.",
    exchangeAsReorder: "사이즈·색상 교환은 단순 변심 반품과 같은 기준으로, 반품과 환불을 진행한 뒤 원하시는 옵션을 새로 주문하시는 방식입니다.",
    customsNotice: "예상 관세·부가세는 이해를 돕기 위한 참고 금액입니다. 정확한 금액은 세관에 문의해 주시기 바라며, 실제 부과 금액과의 차이에 대해 RICKY는 책임지지 않습니다.",
    pcccMatchNotice: "받는 분의 이름과 연락처는 개인통관고유부호를 발급받으실 때 등록한 이름·연락처와 같아야 합니다. 다르면 통관이 보류되어 배송이 늦어질 수 있습니다.",
    kakaoChannelName: "ricky",
  };

  /** 브랜드별 로고·소개·한글명 (public/images/brands/ 흑백 로고 연동) */
  const BRAND_META = {
    arcteryx: {
      ko: "아크테릭스",
      logo: "images/brands/arcteryx.svg",
      logoH: 22,
      blurb: "캐나다 밴쿠버 코스트 마운틴에서 출발한 테크니컬 아웃도어 브랜드입니다. 거친 기후와 움직임을 기준으로 원단과 패턴을 설계합니다.",
    },
    alo: {
      ko: "알로 요가",
      logo: "images/brands/alo.svg",
      logoH: 30,
      blurb: "로스앤젤레스에서 시작한 웰니스 애슬레저 브랜드입니다. 스튜디오 운동복의 기능성에 일상복으로 어울리는 실루엣을 담습니다.",
    },
    lululemon: {
      ko: "룰루레몬",
      logo: "images/brands/lululemon.svg",
      logoH: 34,
      invertOnly: true,
      blurb: "1998년 캐나다 밴쿠버에서 요가 웨어로 출발한 기능성 의류 브랜드입니다. 몸의 움직임을 방해하지 않는 자체 원단과 편안한 핏이 강점입니다.",
    },
    "canada-goose": {
      ko: "캐나다구스",
      logo: "images/brands/canada-goose.svg",
      logoH: 18,
      blurb: "1957년 캐나다 토론토에서 시작된 극한 환경 아우터 브랜드입니다. 혹한을 견디는 보온 설계와 탄탄한 내구성으로 오랜 시간 신뢰받아 왔습니다.",
    },
    coach: {
      ko: "코치",
      logo: "images/brands/coach.svg",
      logoH: 20,
      blurb: "1941년 뉴욕 가죽 공방에서 출발한 패션 하우스입니다. 견고한 가죽 소재와 실용적인 수납 구조로 매일 들기 좋은 가방을 만듭니다.",
    },
    polo: {
      ko: "폴로 랄프로렌",
      logo: "images/brands/polo-ralph-lauren.svg",
      logoH: 16,
      blurb: "아메리칸 클래식의 기준을 만들어 온 랄프로렌의 대표 라인입니다. 유행을 타지 않는 단정한 실루엣과 차분한 소재감이 특징입니다.",
    },
    nobis: {
      ko: "노비스",
      logo: "images/brands/nobis.png",
      logoH: 28,
      blurb: "캐나다 토론토 기반의 기능성 아우터 브랜드입니다. 방수·방풍 성능과 도시적인 디자인을 함께 담아 겨울 일상과 야외 활동을 모두 아우릅니다.",
    },
    tumi: {
      ko: "투미",
      logo: "images/brands/tumi.png",
      logoH: 22,
      blurb: "비즈니스와 여행을 위한 트래블 기어 브랜드입니다. 내마모성이 뛰어난 원단과 체계적인 수납 설계로 이동이 잦은 일상에 맞춰 만듭니다.",
    },
    tommy: {
      ko: "타미 힐피거",
      logo: "images/brands/tommy-hilfiger.svg",
      logoH: 15,
      blurb: "아메리칸 클래식에 경쾌한 디테일을 더하는 라이프스타일 브랜드입니다. 깔끔한 컬러 조합과 편안한 착용감으로 사계절 활용하기 좋습니다.",
    },
  };

  /** 모던 굵은 SVG 아이콘 — 꼭 필요한 핵심 지점에만 절제해 사용 */
  const ICONS = {
    receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    plane: '<path d="M21 16v-2l-8-5V4.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5L21 16z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    returns: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    arrowDown: '<path d="M12 4v15M6 13l6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  };

  function icon(name, cls) {
    const body = ICONS[name];
    if (!body) return "";
    return `<svg class="ic${cls ? " " + cls : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function kakaoMark() {
    return '<svg class="kakao-svg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.9 3 3 6.3 3 10.3c0 2.6 1.7 4.9 4.3 6.2-.2.7-.7 2.6-.8 3-.1.5.2.5.4.4.2-.1 2.5-1.7 3.5-2.4.5.1 1.1.1 1.6.1 5.1 0 9-3.3 9-7.3S17.1 3 12 3z"/></svg>';
  }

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

  function brandMeta(p) {
    const m = BRAND_META[p.brandSlug];
    return {
      ko: (m && m.ko) || p.brandKo || p.brand,
      logo: (m && m.logo) || null,
      logoH: (m && m.logoH) || 22,
      invertOnly: Boolean(m && m.invertOnly),
      blurb: (m && m.blurb) || "캐나다 공식 스토어에서 직접 구매해 보내드리는 정품 상품입니다.",
    };
  }

  function imgName(src) {
    return String(src).split("/").pop().replace(/\.(webp|avif|jpe?g|png)$/i, "");
  }
  function captionFor(src) {
    const n = imgName(src);
    for (const [re, label] of IMG_CAPTION) if (re.test(n)) return label;
    return "";
  }

  function priceRange(p) {
    const xs = (p.variants || []).map((v) => v.priceKrw || p.priceKrw).filter(Boolean);
    if (!xs.length) return null;
    const lo = Math.min(...xs), hi = Math.max(...xs);
    return lo === hi ? null : [lo, hi];
  }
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

  /** 사진 배정: 대표 커버 · 소개 컷 · 디테일 컷이 겹치지 않게 */
  function photoPlan(p, state) {
    const withModel = (p.variants || []).findIndex((x) => x.modelImages && x.modelImages.length);
    const idx = state.colorIdx != null ? state.colorIdx : Math.max(0, withModel);
    const v = (p.variants && p.variants[idx]) || (p.variants || [])[0] || { detailImages: [] };
    const imgs = (v.detailImages || []).slice();
    if (!imgs.length && v.cardImage) imgs.push(v.cardImage);
    const pick = (re) => {
      const i = imgs.findIndex((s) => re.test(imgName(s)));
      return i >= 0 ? imgs.splice(i, 1)[0] : null;
    };
    const own = (v.modelImages || []).map((src) => ({ src, color: v.colorKo || "" }));
    const others = (p.variants || []).filter((x) => x !== v)
      .flatMap((x) => (x.modelImages || []).map((src) => ({ src, color: x.colorKo || "" })));
    const modelShots = own.concat(others);
    const multiColor = new Set(modelShots.map((m) => m.color)).size > 1;
    const caps = {};
    if (multiColor) modelShots.forEach((m) => { if (m.color) caps[m.src] = `${m.color} 착용`; });
    const models = modelShots.map((m) => m.src);
    const modelSet = new Set(models);
    const hero = state.override.hero || models.shift() || pick(/-front-view$/) || imgs.shift() || null;
    const introOk = descParagraphs(p).length > 0;
    const intro = introOk ? (state.override.intro || models.shift() || pick(/-full-body$/) || pick(/-hover$/) || imgs.shift() || null) : null;
    const named = imgs.filter((s) => captionFor(s));
    const rest = imgs.filter((s) => !captionFor(s));
    const details = models.concat(named, rest).slice(0, Math.max(6, models.length));
    return { hero, intro, details, caps, modelSet };
  }

  // ------------------------------------------------------------------
  // 첫 화면 훅 후보 (후보 3개 — 정가·가격비교 제외)
  // ------------------------------------------------------------------
  function hookCandidates(p) {
    const c = p.customs || {};
    const bm = brandMeta(p);
    const feats = featureList(p);
    const out = [];
    if (p.ckfta) {
      out.push({
        id: "ckfta", type: "원산지 · 관세 혜택",
        kicker: "캐나다 제조 · 관세 0% 적용 예상",
        sub: "한-캐나다 FTA 적용 예상 상품으로 관세가 면제되며, <b>부가세 10%만 부과됩니다.</b>",
      });
    }
    if (feats.length >= 2) {
      const lead = firstSentence(descParagraphs(p)[0], 68);
      out.push({
        id: "feats", type: "핵심 사양",
        kicker: feats.slice(0, 4).join(" · "),
        sub: lead ? esc(lead) : `${esc(bm.ko)} 공식 사양을 갖춘 <b>${esc(p.name)}</b>입니다.`,
      });
    }
    if (p.packaging) {
      out.push({
        id: "pack", type: "공식 패키지",
        kicker: `${bm.ko} 공식 기프트 박스 동봉`,
        sub: "블랙 기프트 박스와 로고 가먼트백까지 <b>그대로 함께</b> 보내드립니다.",
      });
    }
    out.push({
      id: "source", type: "정품 증빙",
      kicker: "캐나다 공식 스토어 직접 구매",
      sub: "모든 상품은 캐나다 현지에서 직접 구매하며, <b>구매 인보이스</b>를 함께 보내드립니다.",
    });
    out.push({
      id: "speed", type: "정기 출고",
      kicker: `${FACTS.cadence} 캘거리 정기 항공 출고`,
      sub: `출고 후 <b>영업일 ${FACTS.leadDays}일</b> 이내에 받아 보실 수 있습니다.`,
    });
    if (p.customs) out.push({
      id: "ddu", type: "예상 관세",
      kicker: c.dutyFree ? "관세·부가세 면제 예상" : "예상 관세·부가세 사전 안내",
      sub: c.dutyFree
        ? "미화 150달러 이하 상품으로 <b>관세·부가세 면제(목록통관)</b>가 예상됩니다."
        : `이 상품의 예상 관세·부가세는 <b>${taxText(p)}</b>입니다(참고 금액).`,
    });
    return out.slice(0, 3);
  }

  /** 첫 화면 포인트 칩 (아이콘 없이 깔끔한 타이포그래피) */
  function heroChips(hookId, p) {
    const pool = [
      p && p.packaging ? ["source", "공식 기프트 박스 동봉"] : ["source", "캐나다 공식 스토어 구매"],
      ["receipt", "구매 인보이스 동봉"],
      ["speed", `${FACTS.cadence} 항공 출고`],
      ["returns", `수령 ${FACTS.returnDays}일 내 교환·반품`],
    ];
    const drop = { source: ["source", "receipt"], speed: ["speed"], pack: ["source"] }[hookId] || ["receipt"];
    return pool.filter(([k]) => !drop.includes(k)).slice(0, 3).map(([, label]) => label);
  }

  function heroChipsHtml(hookId, p) {
    return heroChips(hookId, p)
      .map((label) => `<span class="chip">${esc(label)}</span>`)
      .join("");
  }

  // ------------------------------------------------------------------
  // 섹션 정의
  // ------------------------------------------------------------------
  const SECTIONS = [
    {
      id: "hero", title: "브랜드 커버 · 첫 화면", role: "도입",
      build(p, s, plan) {
        const hook = s.hook;
        const bm = brandMeta(p);
        const catLine = [bm.ko, [p.genderKo, p.categoryKo].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
        const brandMarkHtml = bm.logo
          ? `<img class="brand-logo ${bm.invertOnly ? "logo-invert" : "logo-white"}" src="${esc(bm.logo)}" alt="${esc(p.brand)}" style="height:${bm.logoH}px">`
          : `<div class="brand-wordmark">${esc(p.brand)}</div>`;
        const coverHtml = plan.hero
          ? `<div class="cover-hero">
              <img class="cover-img" src="${esc(plan.hero)}" alt="${esc(p.name)}" data-replace="hero">
              <div class="cover-scrim">
                <div class="cover-brand">${brandMarkHtml}</div>
                <div class="cover-rule"></div>
                <p class="brand-blurb">${esc(bm.blurb)}</p>
              </div>
            </div>`
          : `<div class="cover-fallback">
              <div class="cover-brand">${brandMarkHtml}</div>
              <p class="brand-blurb">${esc(bm.blurb)}</p>
            </div>`;
        return `
<section id="sec-hero" class="hero">
  ${coverHtml}
  <div class="hero-body">
    <div class="kicker">${esc(hook.kicker)}</div>
    <h1 class="h1">${esc(p.name)}</h1>
    <p class="name-ko">${esc(catLine)}</p>
    <p class="hook-sub">${hook.sub}</p>
    <div class="chip-row">${heroChipsHtml(hook.id, p)}</div>
  </div>
</section>`;
      },
    },
    {
      id: "worry", title: "구매 전 체크포인트", role: "공감",
      build() {
        const items = [
          "정품 여부를 확인할 수 있는 <b>구매 증빙</b>이 있는지",
          "주문 후 <b>출고 일정과 도착 기간</b>이 분명한지",
          "통관 시 부담해야 할 <b>관세·부가세</b>가 어느 정도인지",
          "사이즈가 맞지 않을 때 <b>교환·반품</b>이 가능한지",
        ];
        return `
<section id="sec-worry">
  <div class="eyebrow">Check Points</div>
  <h2 class="h2">해외 배송 상품,<br>구매 전에 가장 먼저 확인하시는 것</h2>
  <ul class="qlist">${items.map((text, i) => `
    <li class="q"><span class="q-num">0${i + 1}</span><p>${text}</p></li>`).join("")}
  </ul>
  <div class="worry-bridge">
    <span class="bridge-arrow">${icon("arrowDown")}</span>
    <p class="answer-line">RICKY는 이 네 가지를<br>주문 전에 투명하게 안내합니다</p>
  </div>
</section>`;
      },
    },
    {
      id: "promise", title: "RICKY 운영 기준", role: "해결",
      build() {
        const stats = [
          ["receipt", "동봉", "구매 인보이스"],
          ["plane", FACTS.cadence, "캘거리 항공 출고"],
          ["clock", `${FACTS.leadDays}<small>일</small>`, "출고 후 도착 (영업일)"],
          ["returns", `${FACTS.returnDays}<small>일</small>`, "수령 후 교환·반품 접수"],
        ];
        const facts = [
          ["캐나다 공식 스토어 직접 구매", "중간 유통이나 도매상을 거치지 않고 RICKY가 직접 구매합니다. 정품 확인과 글로벌 워런티 접수에 필요한 구매 인보이스를 상품과 함께 동봉합니다."],
          ["정기 항공 출고", "캘거리에서 밴쿠버를 거쳐 인천으로 이어지는 정기 항공편으로 발송합니다. 세부 진행 단계는 아래 배송 안내에서 확인하실 수 있습니다."],
          ["예상 세액 사전 안내", "판매가에는 한국 관세·부가세가 포함되어 있지 않습니다. 주문 전에 참고하실 수 있도록 아래 관세 안내에 예상 세액과 기준을 정리해 두었습니다."],
          [`수령 후 ${FACTS.returnDays}일 이내 교환·반품`, "해외 배송 상품도 수령일로부터 7일 이내에 교환·반품을 접수하실 수 있습니다. 국제 배송 중 발생한 파손과 분실은 RICKY가 1차 책임을 집니다."],
        ];
        return `
<section id="sec-promise" class="inv">
  <div class="eyebrow">RICKY Standard</div>
  <h2 class="h2">캐나다 캘거리에서 직접 구매해<br>한국까지 책임지고 보냅니다</h2>
  <div class="stats">${stats.map(([ic, val, label]) => `
    <div class="stat"><span class="stat-ic">${icon(ic)}</span><strong>${val}</strong><span>${label}</span></div>`).join("")}
  </div>
  <div class="facts">${facts.map(([title, body], i) => `
    <div class="fact"><span class="fact-num">0${i + 1}</span><div><h4>${title}</h4><p>${body}</p></div></div>`).join("")}
  </div>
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
  <div class="eyebrow">Product Overview</div>
  <h2 class="h2">${esc(p.name)}</h2>
  ${plan.intro ? `<div class="intro-shot"><img src="${esc(plan.intro)}" alt="${esc(p.name)} 착용" data-replace="intro"></div>` : ""}
  <div class="desc mt-l">${paras.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
  ${tip ? `<div class="tipbox"><b>착용·관리 참고</b><span>${esc(ft(tip))}</span></div>` : ""}
</section>`;
      },
    },
    {
      id: "features", title: "소재·기능 특징", role: "이유",
      need: (p) => (featureRows(p).length || featureList(p).length ? "" : "공식 스펙 없음"),
      build(p) {
        const feats = featureList(p);
        const rows = featureRows(p);
        return `
<section id="sec-features">
  <div class="eyebrow">Key Features</div>
  <h2 class="h2">소재와 디테일 특징</h2>
  ${feats.length ? `<div class="chips-big">${feats.map((f) => `<span class="chip">${esc(ft(f))}</span>`).join("")}</div>` : ""}
  ${rows.length ? `<div class="rows">${rows.map((g, i) => `
    <div class="row"><span class="badge">${String(i + 1).padStart(2, "0")}</span><div><h4>${esc(ft(g.label))}</h4><ul>${g.values.map((v) => `<li>${esc(ft(v))}</li>`).join("")}</ul></div></div>`).join("")}
  </div>` : ""}
</section>`;
      },
    },
    {
      id: "details", title: "디테일 컷", role: "증거",
      need: (p, s, plan) => (plan.details.length >= 2 ? "" : "남는 사진 2장 미만"),
      build(p, s, plan) {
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
  <div class="eyebrow">Detail View</div>
  <h2 class="h2">착용 및 실물 디테일</h2>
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
        // 사진은 8색까지. 가짓수는 전체를 적고 나머지는 이름으로 밝힌다
        const vs = p.variants.slice(0, 8);
        const rest = p.variants.slice(8).map((v) => v.colorKo || v.color);
        return `
<section id="sec-colors">
  <div class="eyebrow">Color Options</div>
  <h2 class="h2">${p.variants.length}가지 컬러 구성</h2>
  <div class="colors ${vs.length === 1 ? "n1" : ""}">${vs.map((v, i) => `
    <figure><div class="pic"><img src="${esc(v.cardImage)}" alt="${esc(v.colorKo)}" data-replace="color-${i}"></div><figcaption><b>${esc(v.colorKo)}</b><span>${esc(v.color)}</span></figcaption></figure>`).join("")}
  </div>
  ${rest.length ? `<p class="note">사진에 없는 컬러: ${esc(rest.join(", "))}</p>` : ""}
  <p class="note">색상명은 브랜드 공식 표기 기준이며, 화면 설정에 따라 실제 색감과 다소 차이가 있을 수 있습니다.</p>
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
        const range = sizes.length > 1 ? `${sizes[0]} – ${sizes[sizes.length - 1]}` : sizes.length ? sizes[0] : "원사이즈";
        const title = fit && fit.label ? `${esc(ft(fit.label))} 핏 · ${esc(range)}` : `사이즈 구성 · ${esc(range)}`;
        return `
<section id="sec-fit">
  <div class="eyebrow">Fit &amp; Sizing</div>
  <h2 class="h2">${title}</h2>
  ${fit && fit.label ? `<span class="fit-label">핏 · ${esc(ft(fit.label))}</span>` : ""}
  ${fit && fit.text ? `<p class="lead">${esc(ft(fit.text))}</p>` : ""}
  ${sizes.length ? `<div class="size-chips">${sizes.map((z) => `<span class="chip">${esc(z)}</span>`).join("")}</div>` : ""}
  ${measure ? `<ul class="measure">${measure.values.map((v) => `<li>${esc(ft(v))}</li>`).join("")}</ul>` : ""}
  <p class="note">브랜드 공식 사이즈 기준입니다. 체형에 맞는 사이즈가 고민되시면 주문 전 카카오톡 채널(${esc(FACTS.kakaoChannelName)})로 편하게 문의해 주십시오.</p>
</section>`;
      },
    },
    {
      id: "spec", title: "상품 정보", role: "증거",
      build(p) {
        const bm = brandMeta(p);
        let host = "";
        try { host = p.officialUrl ? new URL(p.officialUrl).hostname.replace(/^www\./, "") : ""; } catch (e) { host = ""; }
        const rows = [
          ["브랜드", `${p.brand} (${bm.ko})`],
          ["상품명", p.name],
          ["분류", [p.genderKo, p.categoryKo].filter(Boolean).join(" ")],
          ["소재", p.material ? ft(p.material) : ""],
          ["세탁·취급", p.care ? ft(p.care) : ""],
          ["제조국", p.originLabel || p.originNote || ""],
          ["제조사", p.manufacturer || ""],
          ["무게", p.weightG ? `약 ${p.weightG}g (공식 표기)` : ""],
          ["표기 출처", host ? `브랜드 공식몰 (${host})` : ""],
        ].filter((r) => r[1]);
        return `
<section id="sec-spec">
  <div class="eyebrow">Product Info</div>
  <h2 class="h2">기본 정보</h2>
  <div class="spec">${rows.map(([k, v]) => `<div class="tr"><div class="th">${esc(k)}</div><div class="td">${esc(v)}</div></div>`).join("")}</div>
</section>`;
      },
    },
    {
      id: "inspection", title: "출고 전 검수", role: "증거",
      build(p, s) {
        const photos = s.proof || [];
        const checks = [
          "<b>정품 택</b>과 시리얼 번호 확인",
          "주요 <b>봉제·마감</b> 및 오염 여부 점검",
          "<b>사이즈 라벨</b>과 주문 옵션 대조",
          "출고 직전 <b>최종 포장</b> 상태 기록",
        ];
        const slots = [0, 1].map((i) => photos[i]
          ? `<figure><div class="pic"><img src="${photos[i]}" alt="검수 사진 ${i + 1}" data-replace="proof-${i}"></div><figcaption>${i === 0 ? "실물 택과 시리얼 번호입니다." : "출고 전 포장 상태입니다."}</figcaption></figure>`
          : `<div class="slot-empty" data-proof="${i}">검수 사진 ${i + 1}<br>눌러서 올리기<br>(비어 있으면 이미지에서 빠짐)</div>`).join("");
        return `
<section id="sec-inspection">
  <div class="eyebrow">Quality Check</div>
  <h2 class="h2">출고 전 실물 검수 및 촬영</h2>
  <p class="lead">포장하기 전에 아래 네 가지 항목을 직접 확인하고, 보정 없는 원본 사진으로 기록을 남깁니다.</p>
  <ul class="checks">${checks.map((label) => `
    <li><span>${label}</span></li>`).join("")}
  </ul>
  <div class="proof-grid" ${photos.length ? "" : 'data-export="skip"'}>${slots}</div>
</section>`;
      },
    },
    {
      id: "packaging", title: "공식 포장", role: "안심",
      need: (p) => (p.packaging ? "" : "공식 패키지 대상 아님"),
      build(p) {
        const k = p.packaging;
        return `
<section id="sec-packaging">
  <div class="eyebrow">Official Packaging</div>
  <h2 class="h2">브랜드 공식 패키지 동봉</h2>
  <p class="lead">${esc(k.body)}</p>
  <div class="pack">${k.images.map((im, i) => `
    <figure><img src="${esc(im.src)}" alt="${esc(im.alt)}" width="${im.width}" height="${im.height}" data-replace="pack-${i}"><figcaption>${esc(im.alt.replace(/^캐나다구스\s*/, ""))}</figcaption></figure>`).join("")}
  </div>
  <p class="note">사진: ${esc(k.source.label)} (${esc(k.source.checked)} 확인)</p>
</section>`;
      },
    },
    {
      id: "shipping", title: "배송 안내", role: "안심",
      build() {
        const steps = [
          ["현지 구매", "주문 확인 후 캐나다 현지에서 RICKY 명의로 직접 구매합니다."],
          ["실물 검수", "택·시리얼·봉제 상태를 확인하고 사진으로 기록합니다."],
          ["항공 출고", "캘거리에서 정기 항공편으로 한국행 화물을 출고합니다."],
          ["수입 통관", "밴쿠버를 거쳐 인천세관에서 수입 통관을 진행합니다."],
          ["국내 배송", "통관 완료 후 국내 택배로 수령지까지 전달됩니다."],
        ];
        return `
<section id="sec-shipping">
  <div class="eyebrow">Shipping Process</div>
  <h2 class="h2">캘거리에서 수령지까지<br>배송 진행 과정</h2>
  <div class="bignum"><small>캘거리 출고 후 도착 기준</small><strong>${FACTS.leadDays}<sub>영업일</sub></strong><p>통관 일정 및 항공편 사정에 따라 변동될 수 있습니다.</p></div>
  <div class="steps">${steps.map(([t, d], i) => `
    <div class="step"><div class="step-no"><em>STEP</em><span class="n">0${i + 1}</span></div><div><h4>${t}</h4><p>${d}</p></div></div>`).join("")}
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
          ? `<div class="bignum"><small>이 상품의 예상 관세·부가세 (참고 금액)</small><strong>${won(0)}</strong><p>물품 가격 미화 150달러 이하로 목록통관(면세) 대상이 예상됩니다. 같은 날 입항하는 다른 해외 주문과 합산되면 과세될 수 있습니다.</p></div>`
          : taxRange(p)
          ? `<div class="bignum"><small>이 상품의 예상 관세·부가세 (참고 금액)</small><strong style="font-size:38px">${won(taxRange(p)[0])} ~ ${won(taxRange(p)[1])}</strong><p>컬러별 판매가 차이에 따라 예상 세액도 달라집니다.<br>판매가와 국제 배송비 기준, 관세청 고시환율 ${Number(c.usdKrwRate).toLocaleString("ko-KR")}원 적용 (${esc(s.dataDate)} 기준)</p></div>`
          : `<div class="bignum"><small>이 상품의 예상 관세·부가세 (참고 금액)</small><strong>약 ${won(c.totalTaxKrw)}</strong><p>관세 ${won(c.dutyKrw)}${c.ckftaApplied ? "(한-캐나다 FTA)" : ` (${pct(rate)})`} + 부가세 ${won(c.vatKrw)}<br>판매가와 국제 배송비 기준, 관세청 고시환율 ${Number(c.usdKrwRate).toLocaleString("ko-KR")}원 적용 (${esc(s.dataDate)} 기준)</p></div>`;
        return `
<section id="sec-customs">
  <div class="eyebrow">Customs Guide</div>
  <h2 class="h2">관세·부가세 안내</h2>
  <p class="lead">판매가에는 한국 관세·부가세가 포함되어 있지 않습니다. 과세 기준을 넘는 경우 통관 시 수취인이 별도로 납부합니다.</p>
  ${big}
  <div class="rule-list">
    ${p.ckfta ? `<div class="rule strong"><h4>캐나다 제조 — 관세 0%, 부가세 10%</h4><p>원산지가 캐나다인 상품으로 한-캐나다 FTA 적용 시 관세가 면제될 것으로 예상됩니다. 부가세 10%는 동일하게 부과됩니다.</p></div>` : ""}
    <div class="rule"><h4>미화 150달러 이하 면세</h4><p>물품 가격이 미화 150달러 이하면 목록통관으로 관세와 부가세가 면제됩니다. 국제 배송비는 150달러 기준에 포함되지 않습니다.</p></div>
    <div class="rule"><h4>기준 초과 시 합산 금액 과세</h4><p>초과분만 내는 것이 아니라 물품 가격과 국제 운임을 더한 전체 금액에 관세${p.ckfta ? "" : `(이 상품 ${pct(catRate)})`}와 부가세 10%가 부과됩니다.</p></div>
    <div class="rule"><h4>같은 날 입항 시 합산 과세</h4><p>같은 날 동일한 수취인 앞으로 도착하는 해외 주문은 합산해 과세될 수 있습니다. 여러 상품을 나눠 주문하실 때 참고해 주십시오.</p></div>
    <div class="rule"><h4>개인통관고유부호 일치 필수</h4><p>주문 시 개인통관고유부호(P로 시작하는 13자리)가 필요합니다. ${FACTS.pcccMatchNotice}</p></div>
  </div>
  <p class="note">${FACTS.customsNotice}</p>
</section>`;
      },
    },
    {
      id: "faq", title: "자주 묻는 질문", role: "반론 처리",
      build(p) {
        const c = p.customs || {};
        const tax = !p.customs
          ? "판매가에 관세·부가세는 포함되어 있지 않습니다. 미화 150달러를 넘으면 통관 시 수취인이 납부합니다."
          : c.dutyFree
          ? "이 상품은 미화 150달러 이하로 목록통관(면세)이 예상됩니다. 같은 날 도착하는 다른 해외 주문과 합산되면 과세될 수 있습니다."
          : `판매가에 관세·부가세는 포함되어 있지 않습니다. 이 상품의 예상 세액은 ${taxText(p)}이며, 통관 시 수취인이 납부합니다.`;
        const qa = [
          ["정품이 맞나요?", "캐나다 공식 스토어에서 RICKY가 직접 구매해 발송합니다. 구매 증빙 인보이스를 상품과 함께 동봉합니다."],
          ["주문하면 얼마나 걸리나요?", `캘거리에서 ${FACTS.cadence} 출고하며, 출고일 기준 영업일 ${FACTS.leadDays}일 이내에 도착합니다.`],
          ["관세는 얼마나 나오나요?", `${tax} ${FACTS.customsNotice}`],
          ["사이즈가 안 맞으면 교환할 수 있나요?", `수령일로부터 ${FACTS.returnDays}일 이내에 접수하실 수 있습니다. ${FACTS.exchangeAsReorder} 왕복 국제 배송비는 고객님이 부담하십니다.`],
          ["배송 중 분실이나 파손이 생기면 어떻게 되나요?", "국제 배송 중 발생한 파손·분실은 RICKY가 1차 책임을 집니다. 고객센터나 카카오톡 채널로 연락 주시면 즉시 확인해 드립니다."],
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
  <div class="eyebrow">Exchange &amp; Return</div>
  <h2 class="h2">수령 후 ${FACTS.returnDays}일 이내<br>교환·반품 안내</h2>
  <p class="lead">상품 수령일로부터 ${FACTS.returnDays}일 이내에 교환·반품을 접수하실 수 있습니다. 반송 전 고객센터 또는 카카오톡 채널로 먼저 문의해 주십시오.</p>
  <table class="cmp">
    <thead><tr><th>구분</th><th>비용 및 기준</th></tr></thead>
    <tbody>
      <tr><td>상품 하자·오배송</td><td>${FACTS.defectWindow}</td></tr>
      <tr><td>단순 변심·사이즈·색상 교환</td><td>초기 국제 배송비와 반송비가 실비로 발생합니다.</td></tr>
      <tr><td>교환 방법</td><td>${FACTS.exchangeAsReorder}</td></tr>
      <tr><td>환불 처리</td><td>반송 상품 확인 후 3영업일 이내에 환불해 드립니다.</td></tr>
    </tbody>
  </table>
  <div class="legal">
    <p><b>판매자 고지</b> RICKY는 캐나다 공식 스토어에서 상품을 직접 매입해 판매하는 독립 사업자입니다. 각 브랜드의 공식 수입사·총판·대리점이 아니며, 브랜드와 직접적인 제휴 관계는 없습니다. 국제 배송 중 발생한 파손·분실에 대한 1차 책임은 RICKY가 집니다.</p>
    <p><b>문의</b> 상품 Q&amp;A, 고객센터 1:1 문의 또는 카카오톡 채널(${esc(FACTS.kakaoChannelName)})로 연락 주십시오.</p>
  </div>
</section>`;
      },
    },
    {
      id: "kakao", title: "카카오톡 채널 안내", role: "상담",
      build() {
        const items = [
          ["사이즈 상담", "키·몸무게와 평소 착용 핏을 알려주시면 맞는 사이즈를 안내합니다."],
          ["현지 재고 확인", "찾으시는 컬러·사이즈의 캐나다 현지 구매 가능 여부를 확인합니다."],
          ["배송·관세 문의", "출고 일정, 예상 세액, 교환·반품 절차까지 1:1 채팅으로 답해 드립니다."],
        ];
        return `
<section id="sec-kakao" class="kakao-sec">
  <div class="kakao-head">
    <div class="kakao-badge">${kakaoMark()}</div>
    <div>
      <div class="eyebrow">KakaoTalk Channel</div>
      <h2 class="h2">궁금한 점은 카카오톡 채널로<br>편하게 물어보십시오</h2>
    </div>
  </div>
  <p class="lead">사이즈 선택이나 현지 재고 확인이 필요하실 때, 카카오톡 1:1 채팅으로 빠르게 안내해 드립니다.</p>
  <div class="kakao-search">
    ${icon("search", "ic-sm")}
    <span>카카오톡 검색창에 <b>${esc(FACTS.kakaoChannelName)}</b> 검색</span>
  </div>
  <div class="kakao-list">${items.map(([title, body], i) => `
    <div class="kakao-item"><span class="kakao-num">0${i + 1}</span><div><h4>${title}</h4><p>${body}</p></div></div>`).join("")}
  </div>
  <p class="note">카카오톡 상단 검색창에서 '${esc(FACTS.kakaoChannelName)}'를 검색해 채널을 추가하시면 바로 1:1 상담을 시작하실 수 있습니다.</p>
</section>`;
      },
    },
    {
      id: "final", title: "주문 전 최종 확인", role: "행동",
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
          ["관세", !p.customs ? "판매가 미포함 · 과세 시 통관 시점 납부" : c.dutyFree ? "목록통관(면세) 예상" : `예상 ${taxText(p)}(참고 금액) · 통관 시점 납부`],
          ["교환·반품", `수령 후 ${FACTS.returnDays}일 이내 접수 (교환은 반품·환불 후 재주문)`],
        ].filter((r) => r[1]);
        return `
<section id="sec-final" class="inv">
  <div class="eyebrow">Order Summary</div>
  <h2 class="h2">주문 전 최종 확인</h2>
  <ul class="sum">${items.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join("")}</ul>
  <div class="cta">컬러와 사이즈 고르기</div>
  <p class="cta-note">상단 옵션에서 원하시는 컬러와 사이즈를 선택하실 수 있습니다.</p>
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

  /** 고객 화면에 안 나오는 점검표 */
  function openItems(p, state) {
    const out = [];
    if (!p.originCountry && p.originNote) out.push(["제조국은 나열 표기", `상품 정보 표에 "${p.originNote}"로 나갑니다(스토어 고시 표와 같음). 관세는 협정세율 없이 계산했습니다. 실물 라벨로 확인되면 카탈로그에 넣고 데이터를 다시 만드십시오.`]);
    else if (!p.originCountry) out.push(["제조국 미확인", "상품 정보 표에서 제조국 행이 빠졌습니다. 실물 라벨이나 공식몰(한국 공식몰 고시 포함) 표기를 확인해 카탈로그에 넣고 데이터를 다시 만드십시오."]);
    if (p.priceKrw) out.push(["판매가가 요약에 들어감", `판매가 ${won(p.priceKrw)}가 마지막 요약에 들어갑니다. 스마트스토어 판매가와 같은지 확인하고, 가격이 바뀌면 데이터를 다시 만들어 내보내십시오.`]);
    if (!p.details) out.push(["공식몰 상세 없음", "제품 소개·핵심 기능 섹션이 빠졌습니다. 공식몰 설명을 수집하면 채워집니다."]);
    const nEn = untranslatedCount(p);
    if (nEn) out.push([`번역 안 된 공식몰 문장 ${nEn}개`, "영문 그대로라 상세페이지에서 뺐습니다(스토어 화면에는 영문으로 나갑니다). 문장 사전(scripts/brand-details.mjs)에 번역을 넣고 카탈로그를 다시 만들면 들어갑니다."]);
    if (!p.material) out.push(["소재 미확인", "상품 정보 표에서 소재 행이 빠졌습니다. 케어 라벨이나 공식몰 표기를 넣으십시오."]);
    if (!p.care) out.push(["세탁·취급 미확인", "상품 정보 표에서 세탁·취급 행이 빠졌습니다."]);
    if (p.packaging) out.push(["포장 사진이 작음", "공식몰 포장 사진이 248px 원본이라 작게 들어갑니다. 실제로 받은 기프트 박스·가먼트백을 찍어 사진을 누르고 바꾸면 크게 들어갑니다."]);
    if (!(state.proof || []).length) out.push(["검수 사진 없음", "검수 섹션은 체크리스트만 나갑니다. 이 상품의 실제 검수 사진을 칸에 올리면 들어갑니다. 상품 사진을 검수 사진처럼 쓰지 않습니다."]);
    if (p.customs && !p.customs.dutyFree && p.customs.shippingEstimated) out.push(["배송비가 무게 추정값", "예상 세액에 들어간 배송비가 무게 기준 계산값입니다(스토어와 같음). 관리자 상품 화면에서 이 상품의 배송비를 정하면 더 정확해집니다."]);
    if (!p.customs) out.push(["예상 세액 없음", "직접 등록한 상품은 판매가를 몰라 예상 세액을 계산하지 못했습니다. 관세 섹션에는 규칙만 나갑니다."]);
    out.push(["관세청 고시환율", `예상 세액은 데이터를 만든 날의 고시환율 ${Number((p.customs || {}).usdKrwRate || 1380).toLocaleString("ko-KR")}원으로 계산했습니다. 고시환율이 크게 바뀌면 데이터를 다시 만드십시오.`]);
    out.push(["카카오톡 채널 검색명", `하단 카카오톡 채널 섹션에 '${FACTS.kakaoChannelName}'로 표시됩니다. 변경이 필요하면 클릭해 수정하거나 page-builder.js 의 FACTS.kakaoChannelName 을 바꾸십시오.`]);
    return out;
  }

  window.PageBuilder = { render, openItems, hookCandidates, heroChips, heroChipsHtml, SECTIONS, FACTS, BRAND_META };
})();
