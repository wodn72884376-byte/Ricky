/**
 * RICKY STUDIO - CORE SCRIPT (V2.0)
 * Naver SmartStore Semi-Automated Detail Page Generator
 * Pure 860px Canvas, Zero Price Display, Full Direct Inline Editing, No Cutoff HD Exporter
 */

function initRickyStudio() {
  let activeBrand = "ALL";
  let activeProductId = "p_002"; // Arc'teryx Beta AR Men's default
  let currentZoom = 1.0;
  const currentSlotImages = {};
  let uploadedRegisterFiles = [];

  // ========================================================
  // 1. PRODUCT CATALOG DATA & SETUP
  // ========================================================
  const catalogContainer = document.getElementById("catalog-list-wrap");
  const catalogCountText = document.getElementById("catalog-count-text");
  const searchInput = document.getElementById("catalog-search-input");
  const quickSelect = document.getElementById("product-quick-select");
  const catalogDrawer = document.getElementById("studio-catalog-drawer");
  const btnToggleDrawer = document.getElementById("btn-toggle-drawer");

  // Safe Catalog Getter (Handles both window.RICKY_PRODUCTS and global RICKY_PRODUCTS)
  function getCatalog() {
    if (typeof window !== "undefined" && Array.isArray(window.RICKY_PRODUCTS) && window.RICKY_PRODUCTS.length > 0) {
      return window.RICKY_PRODUCTS;
    }
    if (typeof RICKY_PRODUCTS !== "undefined" && Array.isArray(RICKY_PRODUCTS) && RICKY_PRODUCTS.length > 0) {
      return RICKY_PRODUCTS;
    }
    return [];
  }

  // Populate Top Quick Dropdown Selector
  function populateQuickSelect() {
    const catalog = getCatalog();
    if (!quickSelect || catalog.length === 0) return;
    quickSelect.innerHTML = "";

    // Group by Brand
    const brands = [
      { key: "아크테릭스", name: "아크테릭스" },
      { key: "폴로", name: "폴로 랄프로렌" },
      { key: "캐나다구스", name: "캐나다구스" },
      { key: "노비스", name: "노비스" },
      { key: "룰루레몬", name: "룰루레몬" },
      { key: "코치", name: "코치" },
      { key: "투미", name: "투미" }
    ];
    brands.forEach(b => {
      const prods = catalog.filter(p => p.brand === b.key || p.brand.includes(b.key) || p.brand === b.name);
      if (prods.length === 0) return;

      const group = document.createElement("optgroup");
      group.label = `--- ${b.name} (${prods.length}개) ---`;

      prods.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = `[${p.brand}] ${p.name}`;
        if (p.id === activeProductId) opt.selected = true;
        group.appendChild(opt);
      });
      quickSelect.appendChild(group);
    });

    // Custom / Registered products not in known brands
    const customProds = catalog.filter(p => !brands.some(b => p.brand === b.key || p.brand.includes(b.key)));
    if (customProds.length > 0) {
      const group = document.createElement("optgroup");
      group.label = "--- 직접 등록 상품 ---";
      customProds.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = `[${p.brand}] ${p.name}`;
        if (p.id === activeProductId) opt.selected = true;
        group.appendChild(opt);
      });
      quickSelect.appendChild(group);
    }
  }



  // Quick select change event
  if (quickSelect) {
    quickSelect.addEventListener("change", (e) => {
      const selectedId = e.target.value;
      if (selectedId) {
        selectProduct(selectedId);
      }
    });
  }

  // Drawer Toggle Button
  if (btnToggleDrawer && catalogDrawer) {
    btnToggleDrawer.addEventListener("click", () => {
      const isCollapsed = catalogDrawer.classList.toggle("collapsed");
      if (isCollapsed) {
        btnToggleDrawer.innerHTML = `<i class="fa-solid fa-list-ul"></i> 상품 목록 열기`;
      } else {
        btnToggleDrawer.innerHTML = `<i class="fa-solid fa-xmark"></i> 상품 목록 닫기`;
      }
    });
  }

  // Render Sidebar Catalog List
  function renderCatalog(filterBrand = "ALL", searchQuery = "") {
    const catalog = getCatalog();
    if (!catalogContainer) return;
    catalogContainer.innerHTML = "";
    const query = searchQuery.trim().toLowerCase();

    const filtered = catalog.filter(p => {
      const matchBrand = (
        filterBrand === "ALL" || 
        p.brand === filterBrand || 
        p.brand.startsWith(filterBrand) || 
        filterBrand.startsWith(p.brand) || 
        p.brand.includes(filterBrand)
      );

      const matchQuery = !query || 
        p.name.toLowerCase().includes(query) || 
        p.brand.toLowerCase().includes(query) || 
        (p.original_name && p.original_name.toLowerCase().includes(query));
      return matchBrand && matchQuery;
    });

    if (catalogCountText) {
      catalogCountText.textContent = `연동 상품: ${filtered.length}개`;
    }

    if (filtered.length === 0) {
      catalogContainer.innerHTML = `
        <div style="text-align: center; padding: 40px 10px; color: #6B7280; font-size: 12px;">
          검색된 상품이 없습니다.
        </div>
      `;
      return;
    }

    filtered.forEach(p => {
      const thumbSrc = (p.colors && p.colors.length > 0 && p.colors[0].thumb)
        ? p.colors[0].thumb
        : ((p.images && p.images.length > 0) ? p.images[0] : "");
      const card = document.createElement("div");
      card.className = `catalog-item-card ${p.id === activeProductId ? "active" : ""}`;
      card.setAttribute("data-id", p.id);

      const colorCount = (p.colors && p.colors.length) || 1;
      const imgCount = (p.images && p.images.length) || 0;

      card.innerHTML = `
        <div class="catalog-thumb">
          ${thumbSrc ? `<img src="${encodeURI(thumbSrc)}" alt="${p.name}" onerror="this.onerror=null; this.style.display='none';">` : `<i class="fa-solid fa-shirt" style="color: #4B5262;"></i>`}
        </div>
        <div class="catalog-info">
          <div class="catalog-brand">${p.brand_en || p.brand}</div>
          <div class="catalog-name" title="${p.name}">${p.name}</div>
          <div class="catalog-meta-row">
            <span class="catalog-pill-tag">${p.category ? p.category.split('/')[0].trim() : '의류'}</span>
            <span class="catalog-pill-colors"><i class="fa-solid fa-palette"></i> ${colorCount}컬러</span>
            <span class="catalog-pill-count"><i class="fa-solid fa-image"></i> ${imgCount}장</span>
          </div>
        </div>
      `;

      card.addEventListener("click", () => {
        selectProduct(p.id);
      });

      catalogContainer.appendChild(card);
    });
  }

  // Switch Active Product
  function selectProduct(productId) {
    activeProductId = productId;

    // Update Sidebar Cards
    document.querySelectorAll(".catalog-item-card").forEach(c => {
      if (c.getAttribute("data-id") === productId) {
        c.classList.add("active");
        c.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else {
        c.classList.remove("active");
      }
    });

    // Update Top Select Dropdown
    if (quickSelect) {
      quickSelect.value = productId;
    }

    // Load canvas
    loadProductToCanvas(productId);
  }

  // Brand Filter Pills Listener
  document.querySelectorAll(".brand-pill").forEach(pill => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".brand-pill").forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      activeBrand = pill.getAttribute("data-brand") || "ALL";
      renderCatalog(activeBrand, searchInput ? searchInput.value : "");
    });
  });

  // Search Input Listener
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      renderCatalog(activeBrand, e.target.value);
    });
  }

  // ========================================================
  // 2. LOAD PRODUCT TO CANVAS (AUTO-POPULATE ALL SECTIONS)
  // ========================================================
  function loadProductToCanvas(productId) {
    const catalog = getCatalog();
    if (catalog.length === 0) return;
    const product = catalog.find(p => p.id === productId);
    if (!product) return;

    activeProductId = productId;

    // Reset current slot images cache
    Object.keys(currentSlotImages).forEach(k => delete currentSlotImages[k]);

    // 01. Brand Header & Titles
    safeSetText("rk-brand-name-latin", (product.brand_en || product.brand).toUpperCase());
    safeSetText("rk-brand-origin-badge", `${product.origin || "캐나다 알버타"} 공식 매장 직매입 셀렉션 · RICKY`);
    safeSetText("rk-hero-category", product.editorial && product.editorial.tagline ? product.editorial.tagline : (product.category ? product.category.toUpperCase() : "PREMIUM SELECTION"));
    safeSetText("rk-hero-title-en", product.original_name ? product.original_name.toUpperCase() : product.name.toUpperCase());
    safeSetText("rk-hero-title-kr", product.name);

    // Sourcing Notice Banner
    safeSetText("rk-sourcing-head", `${product.brand} 캐나다 알버타 현지 매장 직접 매입 안내`);
    const heroDesc = (product.editorial && product.editorial.hero_desc) 
      ? toFormalTone(product.editorial.hero_desc) 
      : `본 상품은 캐나다 알버타주(캘거리) 공식 매장에서 주문 즉시 실물 재고를 확인하고 매입하여 안전하게 배송됩니다. 알버타주는 주 판매세(PST 0%)가 면제되는 지역으로 가장 합리적인 원가로 정품만을 전해드립니다.`;
    safeSetText("rk-sourcing-desc", toFormalTone(heroDesc));

    // 02. Color Lineup & Real Color Cuts
    updateColorSection(product);

    // 03. Editorial Lookbook & Styling Tip
    updateLookbookAndStylingTip(product);

    // 04. Technical Specs based on product & category
    updateTechnicalSpecs(product);

    // 05. Official Product Details (Parent PDP Details / Specs)
    updateOfficialProductDetails(product);

    // 06. Size Measurement Table
    updateSizeTable(product);

    // 06. Wash & Care Guide Notice
    if (product.editorial && product.editorial.care_notice) {
      safeSetText("rk-care-guide-text", product.editorial.care_notice);
    }

    // 07. Auto-populate Photos from Product Images
    const images = (product.images && product.images.length > 0) ? product.images : [];
    const firstColorImg = (product.colors && product.colors[0] && (product.colors[0].thumb || (product.colors[0].images && product.colors[0].images[0]))) || (images[0] || null);

    const slotMap = [
      { slotId: "slot-hero", img: firstColorImg, label: "대표 상품 컷 (Hero Cut)", hint: "클릭하시거나 이미지 파일을 이곳에 드래그해 주시기 바랍니다." },
      { slotId: "slot-look-1", imgIdx: 1, label: "룩북 01. 메인 아웃핏 전신/액션 컷", hint: "착용 실루엣과 전체 기장감" },
      { slotId: "slot-look-2", imgIdx: 2, label: "룩북 02. 측면 / 움직임 컷", hint: "자연스러운 드레이프와 핏" },
      { slotId: "slot-look-3", imgIdx: 3, label: "룩북 03. 상반신 / 후드 컷", hint: "카라 높이 및 착용감" },
      { slotId: "slot-proof-1", imgIdx: 4, label: "검수 컷 01. 정품 택 & 시리얼 라벨", hint: "실물 라벨 확대 컷" },
      { slotId: "slot-proof-2", imgIdx: 5, label: "검수 컷 02. 매입 인보이스 / 패키지", hint: "출고 포장 상태 사진" },
      { slotId: "slot-detail-1", imgIdx: 6, label: "디테일 01. 주요 기능부 / 칼라", hint: "원터치 스토퍼 & 칼라" },
      { slotId: "slot-detail-2", imgIdx: 7, label: "디테일 02. 지퍼 & 하드웨어 마감", hint: "지퍼 및 마감 디테일" },
      { slotId: "slot-detail-3", imgIdx: 8, label: "디테일 03. 원단 텍스처 & 시그니처 로고", hint: "초정밀 로고 자수/각인" },
      { slotId: "slot-detail-4", imgIdx: 9, label: "디테일 04. 커프스 & 햄라인 마감", hint: "벨크로 및 밑단 스트링" }
    ];

    slotMap.forEach((mapping) => {
      const slotEl = document.querySelector(`.rk-photo-slot[data-slot="${mapping.slotId}"]`);
      if (!slotEl) return;

      let assignedImg = null;
      if (mapping.img) {
        assignedImg = mapping.img;
      } else if (images.length > 0) {
        if (images[mapping.imgIdx]) {
          assignedImg = images[mapping.imgIdx];
        } else if (images.length >= 2) {
          assignedImg = images[mapping.imgIdx % images.length];
        }
      }

      if (assignedImg) {
        currentSlotImages[mapping.slotId] = assignedImg;
        renderSlotImage(slotEl, assignedImg);
      } else {
        resetSlot(slotEl, mapping.label, mapping.hint);
      }
    });

    // Re-bind slots for drag-and-drop & click replacement
    bindAllPhotoSlots();

    showToast(`'${product.name}' 상세페이지가 연동되었습니다. 문구를 클릭하여 바로 수정하실 수 있습니다.`);
  }

  function safeSetText(id, text) {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = text;
      el.setAttribute("contenteditable", "true");
    }
  }

  // Update Section 02: Color Chips & Real Color Cuts
  function updateColorSection(product) {
    const colorContainer = document.getElementById("rk-colorways-list");
    const showcaseContainer = document.getElementById("rk-color-showcase");
    const showcaseWrap = document.getElementById("rk-color-showcase-wrap");
    const colorSubtext = document.getElementById("rk-color-subtext");

    const colors = (product.colors && product.colors.length > 0) ? product.colors : detectColorways(product);
    const colorCount = colors.length;

    // Subtext
    if (colorSubtext) {
      colorSubtext.textContent = (product.editorial && product.editorial.color_note)
        ? product.editorial.color_note
        : `현지 공식 매장에서 직접 셀렉트한 ${colorCount}가지 정품 시즌 공식 컬러웨이입니다.`;
    }

    // 1. Color Selector Chips Grid
    if (colorContainer) {
      colorContainer.innerHTML = "";
      colors.forEach((c, idx) => {
        const colEl = document.createElement("div");
        colEl.className = `rk-color-item ${idx === 0 ? "active" : ""}`;
        colEl.setAttribute("data-color-idx", idx);
        
        const thumbSrc = c.thumb || (c.images && c.images[0]) || "";
        colEl.innerHTML = `
          ${thumbSrc ? `<img src="${encodeURI(thumbSrc)}" class="rk-color-thumb" alt="${c.kr}" onerror="this.style.display='none';">` : `<div class="rk-color-thumb" style="display:flex;align-items:center;justify-content:center;background:#eee;"><i class="fa-solid fa-palette" style="color:#888;font-size:13px;"></i></div>`}
          <div class="rk-color-text-wrap">
            <span class="rk-color-name-en" contenteditable="true">${c.en}</span>
            <span class="rk-color-name-kr" contenteditable="true">${c.kr}</span>
          </div>
        `;

        // Interactive switch: clicking color updates hero cut
        colEl.addEventListener("click", () => {
          document.querySelectorAll(".rk-color-item").forEach(item => item.classList.remove("active"));
          colEl.classList.add("active");

          const heroSlot = document.querySelector(`.rk-photo-slot[data-slot="slot-hero"]`);
          const targetImg = c.thumb || (c.images && c.images[0]);
          if (heroSlot && targetImg) {
            currentSlotImages["slot-hero"] = targetImg;
            renderSlotImage(heroSlot, targetImg);
            showToast(`대표 컷이 '${c.kr} (${c.en})' 컬러로 변경되었습니다.`);
          }
        });

        colorContainer.appendChild(colEl);
      });
    }

    // 2. Real Color Showcase Gallery
    if (showcaseContainer) {
      showcaseContainer.innerHTML = "";
      if (colors.length > 0) {
        if (showcaseWrap) showcaseWrap.style.display = "block";
        colors.forEach((c, idx) => {
          const card = document.createElement("div");
          card.className = "rk-color-card";
          const imgSrc = c.thumb || (c.images && c.images[0]) || "";
          
          card.innerHTML = `
            <div class="rk-color-card-img-wrap">
              ${imgSrc ? `<img src="${encodeURI(imgSrc)}" class="rk-color-card-img" alt="${c.kr}" loading="lazy" onerror="this.onerror=null; this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%22100%22><rect fill=%22%23f3f4f6%22 width=%22100%22 height=%22100%22/></svg>';">` : `<div style="padding:40px;color:#999;font-size:12px;">실물 컷 준비중</div>`}
            </div>
            <div class="rk-color-card-info">
              <div class="rk-color-card-badge">COLOURWAY 0${idx + 1}</div>
              <div class="rk-color-card-name-kr" contenteditable="true">${c.kr}</div>
              <div class="rk-color-card-name-en" contenteditable="true">${c.en}</div>
            </div>
          `;
          showcaseContainer.appendChild(card);
        });
      } else {
        if (showcaseWrap) showcaseWrap.style.display = "none";
      }
    }
  }

  function detectColorways(product) {
    if (product.colors && product.colors.length > 0) {
      return product.colors;
    }
    return [
      { en: "Classic Black", kr: "시그니처 블랙", thumb: "", images: [] },
      { en: "Signature Neutral", kr: "시그니처 뉴트럴", thumb: "", images: [] }
    ];
  }

  function updateLookbookAndStylingTip(product) {
    const tipEl = document.getElementById("rk-styling-tip-text");
    const descEl = document.getElementById("rk-lookbook-desc");

    if (product.editorial && product.editorial.lookbook_desc && descEl) {
      descEl.textContent = product.editorial.lookbook_desc;
    } else if (descEl) {
      if (product.brand === "아크테릭스") {
        descEl.textContent = "혹독한 기후 환경에서의 자유로운 움직임을 위해 설계된 인체공학적 입체 패턴 실루엣입니다. 이너 레이어링을 고려한 최적의 핏감을 선사합니다.";
      } else if (product.brand === "폴로") {
        descEl.textContent = "클래식 아메리칸 헤리티지가 담긴 유려한 실루엣입니다. 단정하면서도 품격 있는 드레이프로 언제나 자연스러운 우아함을 연출합니다.";
      } else if (product.brand === "캐나다구스") {
        descEl.textContent = "북극의 극한 추위를 견디도록 설계된 전통 테크니컬 파카 실루엣입니다. 슬림하면서도 보온성을 극대화한 구조적 핏입니다.";
      } else if (product.brand === "노비스") {
        descEl.textContent = "도심의 포멀웨어와 완벽히 융화되는 미니멀 테일러드 핏입니다. 군더더기 없는 실루엣과 고급스러운 텍스처를 구현했습니다.";
      } else if (product.brand === "룰루레몬") {
        descEl.textContent = "몸을 부드럽게 감싸는 최상의 피팅감과 신축성으로 운동과 일상 모두에서 완벽한 움직임의 자유를 제공합니다.";
      } else if (product.brand === "코치" || product.brand === "투미") {
        descEl.textContent = "일상의 모든 움직임과 이동을 고려한 정밀한 무게 밸런스와 인체공학적 캐리 시스템을 구현했습니다.";
      } else {
        descEl.textContent = "실생활에서의 최적의 활동성과 착용감을 보장하는 현대적인 실루엣입니다.";
      }
    }

    if (product.editorial && product.editorial.styling_tip && tipEl) {
      tipEl.textContent = product.editorial.styling_tip;
    } else if (tipEl) {
      if (product.brand === "아크테릭스") {
        tipEl.textContent = "단독 착용은 물론, 간절기에는 플리스나 경량 다운 위에 쉘 재킷으로 레이어드하여 사계절 전천후 아우터로 활용하실 수 있습니다.";
      } else if (product.brand === "폴로") {
        tipEl.textContent = "옥스포드 셔츠와 레이어드하거나 단독 착용하여 슬랙스, 데님과 함께 클래식 비즈니스 캐주얼 룩을 완성해 보시기 바랍니다.";
      } else if (product.brand === "캐나다구스") {
        tipEl.textContent = "한파 속 비즈니스 수트 위 오버코트로 매치하거나, 캐주얼한 니트/조거 팬츠와 함께 윈터 럭셔리 스타일링을 연출하실 수 있습니다.";
      } else if (product.brand === "노비스") {
        tipEl.textContent = "마그네틱 클로저와 탈착식 후드를 활용해 수트 위 포멀 코트부터 위크엔드 럭셔리 캐주얼까지 다채롭게 연출하실 수 있습니다.";
      } else if (product.brand === "룰루레몬") {
        tipEl.textContent = "러닝 쇼츠나 레깅스 위에 경량 테크니컬 레이어로 가볍게 매치하여 세련된 애슬레저 룩을 완성하실 수 있습니다.";
      } else if (product.brand === "코치") {
        tipEl.textContent = "탈착식 크로스 스트랩을 활용해 단정한 탑핸들 토트부터 캐주얼한 숄더·크로스백까지 자유롭게 연출하실 수 있습니다.";
      } else if (product.brand === "투미") {
        tipEl.textContent = "출장 및 데일리 출퇴근 시 수트나 스마트 캐주얼 룩에 매치하여 세련된 비즈니스 트래블 룩을 완성하실 수 있습니다.";
      } else {
        tipEl.textContent = "베이직한 데일리웨어와 매치하여 세련된 라이프스타일 룩을 연출하실 수 있습니다.";
      }
    }
  }

  function updateTechnicalSpecs(product) {
    const matEl = document.getElementById("rk-spec-material");
    const perfEl = document.getElementById("rk-spec-performance");
    const origEl = document.getElementById("rk-spec-origin");
    const actEl = document.getElementById("rk-spec-activities");

    // 1. Macro Specs (4 Items)
    if (product.editorial && product.editorial.macro_specs && product.editorial.macro_specs.length >= 4) {
      for (let i = 0; i < 4; i++) {
        safeSetText(`rk-dt-title-${i+1}`, product.editorial.macro_specs[i].title);
        safeSetText(`rk-dt-desc-${i+1}`, product.editorial.macro_specs[i].desc);
      }
    }

    // 2. Technical Spec Table
    const brand = product.brand;
    if (brand === "아크테릭스") {
      if (matEl) matEl.textContent = "N80d Most Rugged 3L GORE-TEX PRO / 고기능성 멤브레인";
      if (perfEl) perfEl.textContent = "28,000mm 이상 완전 방수 / RET < 6 투습 / 초정밀 마이크로 심실링";
      if (origEl) origEl.textContent = "캐나다 (Canada) 공식 매장 정품 매입";
      if (actEl) actEl.textContent = "올라운드 알파인, 마운티니어링, 트레킹, 어반 테크웨어";
    } else if (brand === "폴로") {
      if (matEl) matEl.textContent = "100% 프리미엄 코튼 / 롱스테이플 코마사 코튼 니트";
      if (perfEl) perfEl.textContent = "자연스러운 신축성, 부드러운 터치감, 세탁 변형 방지 립 마감";
      if (origEl) origEl.textContent = "캐나다 공식 매장 정품 매입";
      if (actEl) actEl.textContent = "비즈니스 캐주얼, 클래식 레이어드, 사계절 데일리";
    } else if (brand === "캐나다구스") {
      if (matEl) matEl.textContent = "Arctic Tech® 고기능성 겉감 / 625 필파워 화이트 덕다운";
      if (perfEl) perfEl.textContent = "TEI 극한기 보온 등급 (-15°C ~ -25°C) / 방수·방풍 가공";
      if (origEl) origEl.textContent = "Made in Canada (원산지 캐나다 공식 매장)";
      if (actEl) actEl.textContent = "한파 대비 윈터 데일리, 익스트림 아웃도어, 혹한기 여행";
    } else if (brand === "노비스") {
      if (matEl) matEl.textContent = "심파텍스(SympaTex®) 100% 방수 멤브레인 / 캐나디안 프리미엄 화이트 덕다운";
      if (perfEl) perfEl.textContent = "10,000mm 방수 / 10,000g/m² 투습 / DWR 내구성 발수 / 방풍";
      if (origEl) origEl.textContent = "캐나다 알버타 공식 매장 정품 매입";
      if (actEl) actEl.textContent = "어반 럭셔리 비즈니스, 포멀 아우터, 프리미엄 윈터 데일리";
    } else if (brand === "룰루레몬") {
      if (matEl) matEl.textContent = "Nulu™ / Luon™ / Everlux™ 초경량 사방 스트레치 테크니컬 패브릭";
      if (perfEl) perfEl.textContent = "땀 흡수 및 빠른 건조(Quick-drying) / 탁월한 통기성 / 버터리 소프트 터치";
      if (origEl) origEl.textContent = "캐나다 알버타 공식 매장 정품 매입";
      if (actEl) actEl.textContent = "러닝, 트레이닝, 요가, 필라테스, 애슬레저 라이프스타일";
    } else if (brand === "코치") {
      if (matEl) matEl.textContent = "시그니처 코팅 캔버스 & 천연 소가죽 (Refined Calf Leather)";
      if (perfEl) perfEl.textContent = "스크래치 방지 코팅 / 견고한 엣지 페인트 마감 / 고급 골드·실버 하드웨어";
      if (origEl) origEl.textContent = "캐나다 알버타 공식 매장 / 부티크 정품 매입";
      if (actEl) actEl.textContent = "데일리 백, 비즈니스 출퇴근, 트래블, 격식 있는 모임";
    } else if (brand === "투미") {
      if (matEl) matEl.textContent = "FXT® 방탄 나일론 (Ballistic Nylon) & 프리미엄 가죽 트림";
      if (perfEl) perfEl.textContent = "초고강도 내마모성 / 특허 오메가 지퍼 시스템 / TUMI Tracer® 추적 프로그램";
      if (origEl) origEl.textContent = "캐나다 공식 매장 정품 매입";
      if (actEl) actEl.textContent = "비즈니스 출장, 데일리 커뮤트, 프리미엄 여행, 테크 기기 수납";
    } else {
      if (matEl) matEl.textContent = "프리미엄 테크니컬 패브릭 / 기능성 멤브레인";
      if (perfEl) perfEl.textContent = "내구성 생활방수, 발수 코팅, 부드러운 터치감";
      if (origEl) origEl.textContent = "캐나다 공식 매장 정품 매입";
      if (actEl) actEl.textContent = "어반 라이프스타일, 트래블, 데일리웨어";
    }
  }

  // ========================================================
  // KOREAN TONE NORMALIZER (~해요 -> ~입니다 / ~합니다 통일)
  // 커머스 및 29CM 에디토리얼 격식체 (합쇼체) 자동 통일 엔진
  // ========================================================
  function toFormalTone(str) {
    if (!str || typeof str !== 'string') return str;
    if (str.startsWith('http://') || str.startsWith('https://') || str.startsWith('/') || str.startsWith('assets/')) {
      return str;
    }

    let s = str;

    // 1. Idiomatic sentences & clauses
    s = s.replace(/알맞아요([.?!]|$)/g, "알맞습니다$1");
    s = s.replace(/알맞아요(?=[\s,]|$)/g, "알맞습니다");
    s = s.replace(/만들었어요([.?!]|$)/g, "만들었습니다$1");
    s = s.replace(/만들었어요(?=[\s,]|$)/g, "만들었습니다");
    s = s.replace(/않았고요([.?!]|$)/g, "않았습니다$1");
    s = s.replace(/않았고요(?=[\s,]|$)/g, "않았습니다");
    s = s.replace(/않았어요([.?!]|$)/g, "않았습니다$1");
    s = s.replace(/않았어요(?=[\s,]|$)/g, "않았습니다");
    s = s.replace(/재킷이에요([.?!]|$)/g, "재킷입니다$1");
    s = s.replace(/재킷이에요(?=[\s,]|$)/g, "재킷입니다");
    s = s.replace(/셸이에요([.?!]|$)/g, "셸입니다$1");
    s = s.replace(/셸이에요(?=[\s,]|$)/g, "셸입니다");
    s = s.replace(/선택이에요([.?!]|$)/g, "선택입니다$1");
    s = s.replace(/선택이에요(?=[\s,]|$)/g, "선택입니다");
    s = s.replace(/레이어예요([.?!]|$)/g, "레이어입니다$1");
    s = s.replace(/레이어예요(?=[\s,]|$)/g, "레이어입니다");
    s = s.replace(/제품이에요([.?!]|$)/g, "제품입니다$1");
    s = s.replace(/제품이에요(?=[\s,]|$)/g, "제품입니다");
    s = s.replace(/답이에요([.?!]|$)/g, "답입니다$1");
    s = s.replace(/답이에요(?=[\s,]|$)/g, "답입니다");
    s = s.replace(/핏이에요([.?!]|$)/g, "핏입니다$1");
    s = s.replace(/핏이에요(?=[\s,]|$)/g, "핏입니다");
    s = s.replace(/접혀요([.?!]|$)/g, "접힙니다$1");
    s = s.replace(/접혀요(?=[\s,]|$)/g, "접힙니다");
    s = s.replace(/가장 가벼워요([.?!]|$)/g, "가장 가볍습니다$1");
    s = s.replace(/가장 가벼워요(?=[\s,]|$)/g, "가장 가볍습니다");
    s = s.replace(/가벼워요([.?!]|$)/g, "가볍습니다$1");
    s = s.replace(/가벼워요(?=[\s,]|$)/g, "가볍습니다");
    s = s.replace(/높였어요([.?!]|$)/g, "높였습니다$1");
    s = s.replace(/높였어요(?=[\s,]|$)/g, "높였습니다");
    s = s.replace(/오래가요([.?!]|$)/g, "오래갑니다$1");
    s = s.replace(/오래가요(?=[\s,]|$)/g, "오래갑니다");
    s = s.replace(/되돌아와요([.?!]|$)/g, "되돌아옵니다$1");
    s = s.replace(/되돌아와요(?=[\s,]|$)/g, "되돌아옵니다");
    s = s.replace(/말려 주세요([.?!]|$)/g, "건조해 주시기 바랍니다$1");
    s = s.replace(/말려 주세요(?=[\s,]|$)/g, "건조해 주시기 바랍니다");
    s = s.replace(/좋아요([.?!]|$)/g, "좋습니다$1");
    s = s.replace(/좋아요(?=[\s,]|$)/g, "좋습니다");
    s = s.replace(/되살아나요([.?!]|$)/g, "되살아납니다$1");
    s = s.replace(/되살아나요(?=[\s,]|$)/g, "되살아납니다");
    s = s.replace(/통과시켜요([.?!]|$)/g, "통과시킵니다$1");
    s = s.replace(/통과시켜요(?=[\s,]|$)/g, "통과시킵니다");
    s = s.replace(/닿아요([.?!]|$)/g, "닿습니다$1");
    s = s.replace(/닿아요(?=[\s,]|$)/g, "닿습니다");
    s = s.replace(/잡았어요([.?!]|$)/g, "잡았습니다$1");
    s = s.replace(/잡았어요(?=[\s,]|$)/g, "잡았습니다");
    s = s.replace(/뺐어요([.?!]|$)/g, "제외하였습니다$1");
    s = s.replace(/뺐어요(?=[\s,]|$)/g, "제외하였습니다");
    s = s.replace(/입어요([.?!]|$)/g, "착용합니다$1");
    s = s.replace(/입어요(?=[\s,]|$)/g, "착용합니다");
    s = s.replace(/감당해요([.?!]|$)/g, "대응합니다$1");
    s = s.replace(/감당해요(?=[\s,]|$)/g, "대응합니다");
    s = s.replace(/버텨요([.?!]|$)/g, "견뎌냅니다$1");
    s = s.replace(/버텨요(?=[\s,]|$)/g, "견뎌냅니다");
    s = s.replace(/줄였어요([.?!]|$)/g, "줄였습니다$1");
    s = s.replace(/줄였어요(?=[\s,]|$)/g, "줄였습니다");
    s = s.replace(/보호해요([.?!]|$)/g, "보호합니다$1");
    s = s.replace(/보호해요(?=[\s,]|$)/g, "보호합니다");
    s = s.replace(/내구성을 줘요([.?!]|$)/g, "내구성을 제공합니다$1");
    s = s.replace(/내구성을 줘요(?=[\s,]|$)/g, "내구성을 제공합니다");
    s = s.replace(/줘요([.?!]|$)/g, "제공합니다$1");
    s = s.replace(/줘요(?=[\s,]|$)/g, "제공합니다");
    s = s.replace(/도와요([.?!]|$)/g, "돕습니다$1");
    s = s.replace(/도와요(?=[\s,]|$)/g, "돕습니다");
    s = s.replace(/빼요([.?!]|$)/g, "배출합니다$1");
    s = s.replace(/빼요(?=[\s,]|$)/g, "배출합니다");
    s = s.replace(/달라져요([.?!]|$)/g, "달라집니다$1");
    s = s.replace(/달라져요(?=[\s,]|$)/g, "달라집니다");
    s = s.replace(/쉬워요([.?!]|$)/g, "용이합니다$1");
    s = s.replace(/쉬워요(?=[\s,]|$)/g, "용이합니다");
    s = s.replace(/자유로워요([.?!]|$)/g, "자유롭습니다$1");
    s = s.replace(/자유로워요(?=[\s,]|$)/g, "자유롭습니다");
    s = s.replace(/들어갔어요([.?!]|$)/g, "적용되었습니다$1");
    s = s.replace(/들어갔어요(?=[\s,]|$)/g, "적용되었습니다");
    s = s.replace(/덮어요([.?!]|$)/g, "덮어줍니다$1");
    s = s.replace(/덮어요(?=[\s,]|$)/g, "덮어줍니다");
    s = s.replace(/높여요([.?!]|$)/g, "높여줍니다$1");
    s = s.replace(/높여요(?=[\s,]|$)/g, "높여줍니다");
    s = s.replace(/조절해요([.?!]|$)/g, "조절합니다$1");
    s = s.replace(/조절해요(?=[\s,]|$)/g, "조절합니다");
    s = s.replace(/막아요([.?!]|$)/g, "차단합니다$1");
    s = s.replace(/막아요(?=[\s,]|$)/g, "차단합니다");
    s = s.replace(/유지해요([.?!]|$)/g, "유지합니다$1");
    s = s.replace(/유지해요(?=[\s,]|$)/g, "유지합니다");
    s = s.replace(/지켜요([.?!]|$)/g, "보호합니다$1");
    s = s.replace(/지켜요(?=[\s,]|$)/g, "보호합니다");
    s = s.replace(/선사해요([.?!]|$)/g, "선사합니다$1");
    s = s.replace(/선사해요(?=[\s,]|$)/g, "선사합니다");
    s = s.replace(/완성해요([.?!]|$)/g, "완성합니다$1");
    s = s.replace(/완성해요(?=[\s,]|$)/g, "완성합니다");
    s = s.replace(/배송돼요([.?!]|$)/g, "배송됩니다$1");
    s = s.replace(/배송돼요(?=[\s,]|$)/g, "배송됩니다");
    s = s.replace(/면제돼요([.?!]|$)/g, "면제됩니다$1");
    s = s.replace(/면제돼요(?=[\s,]|$)/g, "면제됩니다");
    s = s.replace(/진행돼요([.?!]|$)/g, "진행됩니다$1");
    s = s.replace(/진행돼요(?=[\s,]|$)/g, "진행됩니다");
    s = s.replace(/일치해야 해요([.?!]|$)/g, "일치해야 합니다$1");
    s = s.replace(/운영해요([.?!]|$)/g, "운영합니다$1");
    s = s.replace(/운영해요(?=[\s,]|$)/g, "운영합니다");
    s = s.replace(/매입해요([.?!]|$)/g, "매입합니다$1");
    s = s.replace(/매입해요(?=[\s,]|$)/g, "매입합니다");
    s = s.replace(/남겨요([.?!]|$)/g, "보관합니다$1");
    s = s.replace(/출고해요([.?!]|$)/g, "출고합니다$1");
    s = s.replace(/출고해요(?=[\s,]|$)/g, "출고합니다");
    s = s.replace(/동봉해요([.?!]|$)/g, "동봉합니다$1");
    s = s.replace(/동봉해요(?=[\s,]|$)/g, "동봉합니다");
    s = s.replace(/사업자예요([.?!]|$)/g, "사업자입니다$1");
    s = s.replace(/관계는 없어요([.?!]|$)/g, "관계가 없습니다$1");
    s = s.replace(/없어요([.?!]|$)/g, "없습니다$1");
    s = s.replace(/없어요(?=[\s,]|$)/g, "없습니다");
    s = s.replace(/권해요([.?!]|$)/g, "권장합니다$1");
    s = s.replace(/권해요(?=[\s,]|$)/g, "권장합니다");
    s = s.replace(/아니에요([.?!]|$)/g, "아닙니다$1");
    s = s.replace(/아니에요(?=[\s,]|$)/g, "아닙니다");
    s = s.replace(/들어가요([.?!]|$)/g, "들어갑니다$1");
    s = s.replace(/들어가요(?=[\s,]|$)/g, "들어갑니다");
    s = s.replace(/여닫혀요([.?!]|$)/g, "개폐됩니다$1");
    s = s.replace(/여닫혀요(?=[\s,]|$)/g, "개폐됩니다");
    s = s.replace(/편안해요([.?!]|$)/g, "편안합니다$1");
    s = s.replace(/편안해요(?=[\s,]|$)/g, "편안합니다");
    s = s.replace(/수 있어요([.?!]|$)/g, "수 있습니다$1");
    s = s.replace(/수 있어요(?=[\s,]|$)/g, "수 있습니다");
    s = s.replace(/있어요([.?!]|$)/g, "있습니다$1");
    s = s.replace(/있어요(?=[\s,]|$)/g, "있습니다");

    // Imperative & Polite Ending Normalization (~보세요, ~주세요, ~하세요 -> ~하시기 바랍니다 / ~해 주시기 바랍니다)
    s = s.replace(/수정해보세요([.?!]|$)/g, "수정하실 수 있습니다$1");
    s = s.replace(/완성해보세요([.?!]|$)/g, "완성해 보시기 바랍니다$1");
    s = s.replace(/대조해 보세요([.?!]|$)/g, "대조해 보시기 바랍니다$1");
    s = s.replace(/확인하세요([.?!]|$)/g, "확인하시기 바랍니다$1");
    s = s.replace(/확인해보세요([.?!]|$)/g, "확인해 보시기 바랍니다$1");
    s = s.replace(/확인해 보세요([.?!]|$)/g, "확인해 보시기 바랍니다$1");
    s = s.replace(/보세요([.?!]|$)/g, "확인하시기 바랍니다$1");
    s = s.replace(/보세요(?=[\s,]|$)/g, "확인하시기 바랍니다");
    s = s.replace(/연출하세요([.?!]|$)/g, "연출해 보시기 바랍니다$1");
    s = s.replace(/연출해보세요([.?!]|$)/g, "연출해 보시기 바랍니다$1");
    s = s.replace(/연출해 보세요([.?!]|$)/g, "연출해 보시기 바랍니다$1");
    s = s.replace(/완성하세요([.?!]|$)/g, "완성해 보시기 바랍니다$1");
    s = s.replace(/스타일링하세요([.?!]|$)/g, "스타일링해 보시기 바랍니다$1");
    s = s.replace(/레이어드하세요([.?!]|$)/g, "레이어드해 보시기 바랍니다$1");
    s = s.replace(/즐겨보세요([.?!]|$)/g, "즐겨 보시기 바랍니다$1");
    s = s.replace(/즐겨 보세요([.?!]|$)/g, "즐겨 보시기 바랍니다$1");
    s = s.replace(/건조하세요([.?!]|$)/g, "건조해 주시기 바랍니다$1");
    s = s.replace(/다림질해주세요([.?!]|$)/g, "다림질해 주시기 바랍니다$1");
    s = s.replace(/다림질해 주세요([.?!]|$)/g, "다림질해 주시기 바랍니다$1");
    s = s.replace(/건조해 주세요([.?!]|$)/g, "건조해 주시기 바랍니다$1");
    s = s.replace(/세탁하세요([.?!]|$)/g, "세탁해 주시기 바랍니다$1");
    s = s.replace(/보관하세요([.?!]|$)/g, "보관해 주시기 바랍니다$1");
    s = s.replace(/이용하세요([.?!]|$)/g, "이용해 주시기 바랍니다$1");
    s = s.replace(/삼가주세요([.?!]|$)/g, "삼가 주시기 바랍니다$1");
    s = s.replace(/피해주세요([.?!]|$)/g, "피해 주시기 바랍니다$1");

    // 2. Mid-sentence clauses
    s = s.replace(/젖어 보일 수 있는데,/g, "젖어 보일 수 있으나,");
    s = s.replace(/오를 수 있게 해요,/g, "활동할 수 있도록 지원하며,");
    s = s.replace(/기능만 남겼고,/g, "기능만 남겼으며,");

    // 3. Fallback regexes
    s = s.replace(/([가-힣]+)해 보세요([.?!]|$)/g, "$1해 보시기 바랍니다$2");
    s = s.replace(/([가-힣]+)해보세요([.?!]|$)/g, "$1해 보시기 바랍니다$2");
    s = s.replace(/([가-힣]+)해 주세요([.?!]|$)/g, "$1해 주시기 바랍니다$2");
    s = s.replace(/([가-힣]+)해주세요([.?!]|$)/g, "$1해 주시기 바랍니다$2");
    s = s.replace(/([가-힣]+)주세요([.?!]|$)/g, "$1주시기 바랍니다$2");
    s = s.replace(/([가-힣]+)하세요([.?!]|$)/g, "$1하시기 바랍니다$2");
    s = s.replace(/([가-힣]+)마세요([.?!]|$)/g, "$1마시기 바랍니다$2");
    s = s.replace(/([가-힣]+)바래요([.?!]|$)/g, "$1바랍니다$2");
    s = s.replace(/([가-힣]+)드려요([.?!]|$)/g, "$1드립니다$2");

    s = s.replace(/([가-힣]+)했어요([.?!]|$)/g, "$1했습니다$2");
    s = s.replace(/([가-힣]+)됐어요([.?!]|$)/g, "$1됐습니다$2");
    s = s.replace(/([가-힣]+)돼요([.?!]|$)/g, "$1됩니다$2");
    s = s.replace(/([가-힣]+)해요([.?!]|$)/g, "$1합니다$2");
    s = s.replace(/([가-힣]+)이에요([.?!]|$)/g, "$1입니다$2");
    s = s.replace(/([가-힣]+)예요([.?!]|$)/g, "$1입니다$2");
    s = s.replace(/([가-힣]+)줘요([.?!]|$)/g, "$1줍니다$2");
    s = s.replace(/([가-힣]+)봐요([.?!]|$)/g, "$1봅니다$2");
    s = s.replace(/([가-힣]+)있어요([.?!]|$)/g, "$1있습니다$2");
    s = s.replace(/([가-힣]+)없어요([.?!]|$)/g, "$1없습니다$2");
    s = s.replace(/([가-힣]+)좋아요([.?!]|$)/g, "$1좋습니다$2");
    s = s.replace(/([가-힣]+)같아요([.?!]|$)/g, "$1같습니다$2");
    s = s.replace(/([가-힣]+)맞아요([.?!]|$)/g, "$1맞습니다$2");
    s = s.replace(/([가-힣]+)않아요([.?!]|$)/g, "$1않습니다$2");
    s = s.replace(/([가-힣]+)않았어요([.?!]|$)/g, "$1않았습니다$2");

    return s;
  }

  function convertObjectToFormalTone(obj) {
    if (!obj) return obj;
    if (typeof obj === 'string') return toFormalTone(obj);
    if (Array.isArray(obj)) return obj.map(convertObjectToFormalTone);
    if (typeof obj === 'object') {
      const res = {};
      for (const key of Object.keys(obj)) {
        if (key === 'slug' || key === 'brandSlug' || key === 'sku' || key === 'cardImage' || key === 'detailImages' || key === 'officialUrl' || key === 'sourceUrl' || key === 'smartstoreUrl' || key === 'thumb' || key === 'images') {
          res[key] = obj[key];
        } else {
          res[key] = convertObjectToFormalTone(obj[key]);
        }
      }
      return res;
    }
    return obj;
  }

  // ========================================================
  // OFFICIAL PRODUCT DETAILS (공식몰 제품 상세 매핑 및 렌더링)
  // Arc'teryx 공식 번역 설명/팁/핏/스펙 그룹, 코치 치수/소재/손잡이,
  // 폴로 실측/자수/지속가능성, 캐나다구스 TEI/원산지/충전재 등 완벽 지원
  // ========================================================
  function findParentCatalogProduct(product) {
    if (!window.PARENT_CATALOG || !Array.isArray(window.PARENT_CATALOG)) return null;

    const brandMap = {
      "아크테릭스": "arcteryx",
      "폴로": "polo",
      "캐나다구스": "canada-goose",
      "노비스": "nobis",
      "룰루레몬": "lululemon",
      "코치": "coach",
      "투미": "tumi"
    };
    const bSlug = brandMap[product.brand] || (product.brand_en ? product.brand_en.toLowerCase() : "");

    const norm = (s) => (s || "").toLowerCase().replace(/men['\’]?s|women['\’]?s|kids|\(outlet\)|\(아울렛\)/g, "").replace(/[^a-z0-9]/g, "");
    const origNorm = norm(product.original_name);
    const nameNorm = norm(product.name);

    // Exact matches
    for (const pp of window.PARENT_CATALOG) {
      if (bSlug && pp.brandSlug && pp.brandSlug !== bSlug) continue;
      const ppNameNorm = norm(pp.name);
      const ppSlugNorm = norm(pp.slug);
      if (origNorm && (ppNameNorm === origNorm || ppSlugNorm === origNorm)) {
        return pp;
      }
    }

    // Substring / fuzzy matches
    for (const pp of window.PARENT_CATALOG) {
      if (bSlug && pp.brandSlug && pp.brandSlug !== bSlug) continue;
      const ppNameNorm = norm(pp.name);
      const ppSlugNorm = norm(pp.slug);
      if (origNorm && origNorm.length >= 4 && (ppNameNorm.includes(origNorm) || origNorm.includes(ppNameNorm) || ppSlugNorm.includes(origNorm))) {
        return pp;
      }
      if (nameNorm && ppNameNorm && ppNameNorm.length >= 4 && nameNorm.includes(ppNameNorm)) {
        return pp;
      }
    }

    return null;
  }

  function getMaterialFallback(product) {
    const b = product.brand;
    const orig = (product.original_name || "").toLowerCase();
    if (b === "아크테릭스") {
      if (orig.includes("atom")) return "겉감: Tyono™ 20 나일론 / 안감: Dope Permeair™ 20 / 충전재: Coreloft™ Compact 60";
      return "N80d Most Rugged 3L GORE-TEX PRO / 초고성능 ePE 방수·투습 멤브레인 (FC0 DWR 발수)";
    }
    if (b === "폴로") {
      if (orig.includes("wool") || orig.includes("cashmere")) return "90% 울, 10% 캐시미어 블렌드 니트 (Exclusive of decoration)";
      return "100% 프리미엄 코튼 / 롱스테이플 코마사 코튼 니트 (Better Cotton™ 인증)";
    }
    if (b === "캐나다구스") {
      return "겉감: Recycled Organic Arctic Tech® (폴리에스터 83%, 코튼 17%) / 충전재: 625 필파워 화이트 덕다운";
    }
    if (b === "노비스") {
      return "심파텍스(SympaTex®) 100% 씸실링 방수·투습 멤브레인 쉘 / 프리미엄 캐나디안 덕다운 충전";
    }
    if (b === "룰루레몬") {
      return "바디: 나일론 100% / 메쉬 패널: 폴리에스터 82%, 라이크라 엘라스탄 18% (사방 스트레치)";
    }
    if (b === "코치") {
      return "천연 소가죽 (Refined Pebble Leather) & 시그니처 코팅 캔버스 / 패브릭 안감";
    }
    if (b === "투미") {
      return "FXT® 초고강도 방탄 나일론 (Ballistic Nylon) & 프리미엄 가죽 트림";
    }
    return "프리미엄 테크니컬 기능성 패브릭 / 고밀도 나일론·코튼 블렌드";
  }

  function getCareFallback(product) {
    const b = product.brand;
    if (b === "아크테릭스") {
      return "세탁기 중간 온도, 건조기 일반·중간 온도(열기로 DWR 발수력 복원), 섬유유연제 절대 금지, 세탁망 사용 및 두 번 헹구기 권장";
    }
    if (b === "폴로") {
      return "찬물 기계 세탁 또는 울코스 세탁망 사용. 중성세제 권장, 비틀어 짜지 말고 그늘에서 자연 건조. 저온 다림질 가능";
    }
    if (b === "캐나다구스") {
      return "다운 전문 세탁 권장. 퍼 탈착 후 보관, 표백제 금지. 보관 시 압축하지 않고 통풍이 잘되는 전용 옷걸이 보관";
    }
    if (b === "노비스") {
      return "찬물 기계 세탁 울코스 가능, 탈수 후 저온 회전 건조. 표백제 및 섬유유연제 사용 금지";
    }
    if (b === "룰루레몬") {
      return "찬물 기계 세탁(동일 색상 분리), 섬유유연제 사용 금지, 저온 건조기 또는 자연 건조";
    }
    if (b === "코치") {
      return "가죽 전용 클리너 및 보호 크림 사용 권장. 물에 젖었을 경우 즉시 마른 수건으로 닦아내고 통풍 그늘 건조";
    }
    if (b === "투미") {
      return "오염 발생 시 미온수에 적신 부드러운 천이나 전용 패브릭 클리너로 닦아낸 후 자연 건조";
    }
    return "제품 라벨 케어 가이드 준수. 미온수 중성세제 단독 세탁 권장";
  }

  function getOriginFallback(product) {
    const b = product.brand;
    if (b === "캐나다구스") return "캐나다 (Made in Canada)";
    if (b === "아크테릭스") return "베트남 / 중국 / 캐나다";
    if (b === "폴로") return "중국 / 베트남 / 캄보디아";
    if (b === "코치") return "베트남 / 필리핀 / 미얀마";
    if (b === "노비스") return "캐나다 / 베트남";
    if (b === "룰루레몬") return "베트남 / 캄보디아";
    if (b === "투미") return "중국 / 태국";
    return "캐나다 공식 매장 정품 매입";
  }

  function generateDefaultGroupsForBrand(product, pp) {
    const b = product.brand;
    const orig = (product.original_name || "").toLowerCase();

    if (b === "아크테릭스") {
      return [
        { label: "주요 특성", values: ["방수", "방풍", "통기성", "초경량 내구성"] },
        { label: "구조", values: ["GORE-TEX® PRO ePE 멤브레인이 완벽한 기후 보호막 제공", "초정밀 마이크로 씸 테이핑으로 무게 최소화"] },
        { label: "후드 & 칼라", values: ["헬멧 호환 StormHood™가 시야를 가리지 않고 머리를 감쌈"] },
        { label: "지퍼 & 포켓", values: ["WaterTight™ 방수 지퍼 및 하네스 호환 가슴 포켓 배치"] },
        { label: "지속가능성", values: ["bluesign® 친환경 인증 공정 소재 및 PFAS Free ePE 멤브레인"] }
      ];
    }
    if (b === "코치") {
      return [
        { label: "치수 규격", values: ["가로 약 29cm · 세로 약 22cm · 폭 약 11cm (태블릿 및 데일리 필수품 수납)"] },
        { label: "소재 구성", values: ["리파인드 페블 레더 / 시그니처 코팅 캔버스 · 친환경 안감"] },
        { label: "손잡이/스트랩", values: ["탑 핸들 드롭 약 10cm · 탈착형 숄더/크로스바디 조절 스트랩 (드롭 약 54cm)"] },
        { label: "수납 특징", values: ["마그네틱 스냅 클로저 · 중앙 지퍼 컴파트먼트 · 내부 멀티펑션 포켓"] }
      ];
    }
    if (b === "폴로") {
      const isWool = orig.includes("wool") || orig.includes("cashmere");
      return [
        { label: "주요 실측 (M)", values: ["총장 약 67cm (26.5\") · 어깨너비 약 42cm · 가슴단면 약 52cm · 소매기장 약 64cm"] },
        { label: "칼라 및 여밈", values: ["정교한 립 니트 칼라 · RL 각인 오리지널 버튼 2버튼 플래킷"] },
        { label: "시그니처 자수", values: ["좌측 가슴 수천 회 침수의 정밀 시그니처 포니 자수 마감"] },
        { label: "원사 및 지속가능성", values: [isWool ? "90% 울, 10% 캐시미어 프리미엄 방적 원사" : "Better Cotton™ 이니셔티브 인증 프리미엄 100% 코튼 원사"] }
      ];
    }
    if (b === "캐나다구스") {
      let tei = "-15°C ~ -25°C (TEI 4 극한기 보온 등급)";
      if (orig.includes("vest")) tei = "5°C ~ -5°C (TEI 1 사계절 레이어링 보온 등급)";
      else if (orig.includes("wyndham")) tei = "-10°C ~ -20°C (TEI 3 혹한기 기본 보온 등급)";
      return [
        { label: "보온 등급 (TEI)", values: [tei] },
        { label: "원산지", values: ["Made in Canada (원산지 캐나다 공식 공장 생산)"] },
        { label: "다운 충전재", values: ["625 필파워 화이트 덕다운 (다운 80~90%, 페더 10~20%)"] },
        { label: "외피 원단", values: ["Recycled Organic Arctic Tech® (DWR 내구성 발수 및 영하의 방풍 차단)"] },
        { label: "핸즈프리 기능", values: ["실내 진입 시 재킷을 어깨에 멜 수 있는 내부 빌트인 백팩 스트랩"] },
        { label: "포켓 및 마감", values: ["플리스 안감 핸드워머 포켓 · 소프트 트리코트 턱 보호대 · CORDURA® 보강 파이핑"] }
      ];
    }
    if (b === "노비스") {
      return [
        { label: "기능성 멤브레인", values: ["심파텍스(SympaTex®) 10,000mm 완전 방수 / 10,000g/m² 투습 / 100% 방풍"] },
        { label: "다운 충전재", values: ["프리미엄 캐나디안 화이트 덕다운 (Premium Canadian Duck Down)"] },
        { label: "마그네틱 시스템", values: ["특허 마그네틱 플래킷 및 포켓 자동 여밈 원터치 클로저"] },
        { label: "디테일 사양", values: ["다운 충전 탈착식 후드 · 립 니트 방풍 시보리 커프스 · 겨드랑이 벤트 지퍼"] }
      ];
    }
    if (b === "룰루레몬") {
      return [
        { label: "디자인 목적", values: ["트레일 러닝 & 고강도 트레이닝을 위한 인체공학적 경량 설계"] },
        { label: "수납 레이아웃", values: ["스마트폰 방수 지퍼 포켓 · 500ml 플라스크 드롭인 포켓 · 1.5L 하이드레이션 백 수납"] },
        { label: "안전 디테일", values: ["체스트 스트랩 비상용 호각(Whistle) 내장 · 360도 야간 반사 리플렉티브"] },
        { label: "소재 기능", values: ["속건 통기성 테크니컬 메쉬 · 사방 스트레치 라이크라 엘라스탄"] }
      ];
    }
    if (b === "투미") {
      return [
        { label: "수납 규격", values: ["최대 15인치 노트북 전용 패디드 컴파트먼트 · 태블릿 포켓"] },
        { label: "원단 사양", values: ["초고강도 FXT® 방탄 나일론 (Ballistic Nylon) & 가죽 트림"] },
        { label: "보안 프로그램", values: ["TUMI Tracer® 분실 방지 고유 바코드 프로그램 탑재"] },
        { label: "트래블 기능", values: ["캐리어 핸들에 고정 가능한 애드어백(Add-a-Bag) 슬리브"] }
      ];
    }
    return [
      { label: "주요 특성", values: ["프리미엄 원단", "정밀 마감", "내구성 및 활동성"] },
      { label: "수납 및 여밈", values: ["인체공학적 포켓 배치 및 견고한 하드웨어"] }
    ];
  }

  function updateOfficialProductDetails(product) {
    const descEl = document.getElementById("rk-pdp-description");
    const tipBox = document.getElementById("rk-pdp-tip-box");
    const tipText = document.getElementById("rk-pdp-tip-text");
    const fitBox = document.getElementById("rk-pdp-fit-box");
    const fitLabel = document.getElementById("rk-pdp-fit-label");
    const fitText = document.getElementById("rk-pdp-fit-text");
    const groupsDl = document.getElementById("rk-pdp-groups-dl");
    const matEl = document.getElementById("rk-pdp-material");
    const careEl = document.getElementById("rk-pdp-care");
    const originWtEl = document.getElementById("rk-pdp-origin-wt");
    const sourceText = document.getElementById("rk-pdp-source-text");
    const sourceLink = document.getElementById("rk-pdp-source-link");
    const mainTitle = document.getElementById("rk-pdp-main-title");

    const pp = findParentCatalogProduct(product);

    // 1. Title
    if (mainTitle) {
      mainTitle.textContent = `${product.brand} 공식 제품 상세`;
      mainTitle.setAttribute("contenteditable", "true");
    }

    // 2. Description
    let description = "";
    if (product.details && product.details.description) {
      description = product.details.description;
    } else if (pp && pp.details && pp.details.description) {
      description = pp.details.description;
    } else if (product.editorial && product.editorial.hero_desc) {
      description = product.editorial.hero_desc;
    } else {
      const b = product.brand;
      if (b === "코치") {
        description = "코치 뉴욕의 미니멀하고 세련된 감성을 담은 데일리 레더 백입니다. 견고한 하드웨어와 실용적인 수납 구조로 격식 있는 자리와 일상 모두에서 완벽한 룩을 완성합니다.";
      } else if (b === "폴로") {
        description = "클래식 아메리칸 스타일의 정수를 보여주는 폴로 랄프로렌의 대표 에센셜 피스입니다. 정교하게 방적된 프리미엄 원사와 입체적인 케이블 편직, 좌측 가슴의 시그니처 포니 자수가 변치 않는 타임리스 룩을 완성합니다.";
      } else if (b === "캐나다구스") {
        description = `북극의 혹독한 기후 환경에서도 체온을 지켜주는 캐나다구스의 대표 아이콘 ${product.name}입니다. 내구성과 방풍·발수 성능이 검증된 시그니처 Arctic Tech® 원단과 풍성한 로프트의 프리미엄 화이트 덕다운이 완벽한 보호막을 제공합니다.`;
      } else if (b === "노비스") {
        description = `캐나다 프리미엄 럭셔리 아우터 노비스의 대표 모델 ${product.name}입니다. 100% 씸실링 방수·방풍 투습 기능성 심파텍스(SympaTex®) 쉘과 최고급 캐나디안 덕다운이 결합되어 도심 수트룩부터 혹한기 아웃도어까지 완벽히 소화합니다.`;
      } else if (b === "룰루레몬") {
        description = `러닝과 고강도 트레이닝, 애슬레저 라이프스타일을 위해 설계된 룰루레몬의 ${product.name}입니다. 사방 스트레치 테크니컬 원단과 전략적 메쉬 배치가 탁월한 통기성과 쾌적한 피팅감을 선사합니다.`;
      } else if (b === "투미") {
        description = `비즈니스 출장과 데일리 커뮤트를 완벽하게 지원하는 투미의 아이코닉 ${product.name}입니다. 특허 FXT® 방탄 나일론과 인체공학 스트랩, 독보적인 오거나이징 수납 설계가 최상의 실용성을 제공합니다.`;
      } else {
        description = `${product.brand}의 기술력과 장인정신이 집약된 ${product.name}입니다. 혹독한 아웃도어 환경과 도심 일상 모두에서 최상의 기능성과 내구성을 발휘하도록 정밀 설계되었습니다.`;
      }
    }

    if (descEl) {
      const paragraphs = description.split('\n\n').filter(p => p.trim());
      descEl.innerHTML = paragraphs.map(p => `<p contenteditable="true">${toFormalTone(p).replace(/\n/g, '<br>')}</p>`).join('');
    }

    // 3. Product Tip
    const tip = (product.details && product.details.productTip) || (pp && pp.details && pp.details.productTip);
    if (tipBox && tipText) {
      if (tip) {
        tipBox.style.display = "flex";
        tipText.textContent = toFormalTone(tip);
        tipText.setAttribute("contenteditable", "true");
      } else {
        tipBox.style.display = "none";
      }
    }

    // 4. Fit Guide
    const fit = (product.details && product.details.fit) || (pp && pp.details && pp.details.fit);
    if (fitBox) {
      fitBox.style.display = "block";
      if (fit && (fit.label || fit.text)) {
        if (fitLabel) {
          fitLabel.textContent = toFormalTone(`핏 · ${fit.label || "스탠다드"}`);
          fitLabel.setAttribute("contenteditable", "true");
        }
        if (fitText) {
          fitText.textContent = toFormalTone(fit.text || "");
          fitText.setAttribute("contenteditable", "true");
        }
      } else {
        const b = product.brand;
        const orig = (product.original_name || "").toLowerCase();
        let label = "레귤러 핏 (Regular Fit)";
        let text = "가슴과 어깨 라인에 여유를 두어 단독 착용 및 다양한 레이어드 연출에 최적화된 클래식 스탠다드 실루엣입니다.";
        if (b === "폴로") {
          if (orig.includes("slim")) {
            label = "슬림 핏 (Slim Fit)";
            text = "몸의 곡선을 따라 자연스럽게 떨어지며 세련되고 날렵한 프로포션을 연출하는 슬림 실루엣입니다.";
          }
        } else if (b === "코치" || b === "투미") {
          label = "ONE SIZE (규격 조절 가능)";
          text = "인체공학적 핸들과 조절식 스트랩으로 숄더, 토트, 크로스바디 연출이 모두 가능하며 수납 밸런스가 뛰어납니다.";
        } else if (b === "룰루레몬") {
          label = "에르고노믹 액티브 핏";
          text = "격렬한 모션에도 흔들림 없이 몸에 밀착되며 러닝 시 최적의 밸런스를 유지합니다.";
        } else if (b === "노비스") {
          label = "테일러드 레귤러 핏";
          text = "비즈니스 수트 위에도 단정하게 떨어지며 허리 라인을 정돈해주는 입체 테일러링 구조입니다.";
        } else if (b === "캐나다구스") {
          label = "클래식 핏 (Classic Fit)";
          text = "혹한기 두터운 이너 레이어링을 고려하면서도 부해 보이지 않도록 설계된 정밀 입체 패턴입니다.";
        }
        if (fitLabel) {
          fitLabel.textContent = toFormalTone(`핏 · ${label}`);
          fitLabel.setAttribute("contenteditable", "true");
        }
        if (fitText) {
          fitText.textContent = toFormalTone(text);
          fitText.setAttribute("contenteditable", "true");
        }
      }
    }

    // 5. Official Feature Groups
    let groups = [];
    if (product.details && product.details.groups && product.details.groups.length > 0) {
      groups = product.details.groups;
    } else if (pp && pp.details && pp.details.groups && pp.details.groups.length > 0) {
      groups = pp.details.groups;
    } else if (pp && pp.variants && pp.variants[0] && pp.variants[0].specs) {
      groups = pp.variants[0].specs;
    } else {
      groups = generateDefaultGroupsForBrand(product, pp);
    }

    if (groupsDl) {
      groupsDl.innerHTML = "";
      groups.forEach(g => {
        const row = document.createElement("div");
        row.className = "rk-pdp-group-row";

        const dt = document.createElement("dt");
        dt.className = "rk-pdp-group-dt";
        dt.setAttribute("contenteditable", "true");
        dt.textContent = toFormalTone(g.label);

        const dd = document.createElement("dd");
        dd.className = "rk-pdp-group-dd";
        dd.setAttribute("contenteditable", "true");

        if (Array.isArray(g.values)) {
          if (g.values.length === 1) {
            dd.textContent = toFormalTone(g.values[0]);
          } else {
            const ul = document.createElement("ul");
            g.values.forEach(v => {
              const li = document.createElement("li");
              li.textContent = toFormalTone(v);
              ul.appendChild(li);
            });
            dd.appendChild(ul);
          }
        } else if (typeof g.values === "string") {
          dd.textContent = toFormalTone(g.values);
        }

        row.appendChild(dt);
        row.appendChild(dd);
        groupsDl.appendChild(row);
      });
    }

    // 6. Material, Care, Origin & Weight
    const material = toFormalTone((product.material) || (pp && pp.material) || getMaterialFallback(product));
    const care = toFormalTone((product.care) || (pp && pp.care) || (product.editorial && product.editorial.care_notice) || getCareFallback(product));
    const origin = toFormalTone((product.originCountry) || (pp && pp.originCountry) || getOriginFallback(product));
    const weight = (product.weightG) || (pp && pp.weightG);

    if (matEl) {
      matEl.textContent = material;
      matEl.setAttribute("contenteditable", "true");
    }
    if (careEl) {
      careEl.textContent = care;
      careEl.setAttribute("contenteditable", "true");
    }
    if (originWtEl) {
      let wtStr = weight ? ` · 실측 중량: 약 ${weight}g` : "";
      originWtEl.textContent = `원산지: ${origin}${wtStr} (캐나다 공식 매장 정품 매입)`;
      originWtEl.setAttribute("contenteditable", "true");
    }

    // Sync Section 05's Technical Spec Table
    const specMat = document.getElementById("rk-spec-material");
    const specOrig = document.getElementById("rk-spec-origin");
    if (specMat && material) {
      specMat.textContent = material;
      specMat.setAttribute("contenteditable", "true");
    }
    if (specOrig && origin) {
      specOrig.textContent = `${origin} (캐나다 공식 매장 정품 매입)`;
      specOrig.setAttribute("contenteditable", "true");
    }

    // 7. Source link & note
    const sourceUrl = (product.details && product.details.sourceUrl) || (pp && pp.details && pp.details.sourceUrl) || (pp && pp.officialUrl) || (product.officialUrl);
    if (sourceText) {
      sourceText.textContent = `${product.brand} 공식몰 사양을 한국어로 정밀 검증한 공식 상세 정보입니다.`;
    }
    if (sourceLink) {
      if (sourceUrl) {
        sourceLink.style.display = "inline-flex";
        sourceLink.href = sourceUrl;
      } else {
        sourceLink.style.display = "none";
      }
    }
  }

  function updateSizeTable(product) {
    const thead = document.getElementById("rk-size-thead");
    const tbody = document.getElementById("rk-size-tbody");
    const subtext = document.getElementById("rk-size-subtext");
    if (!tbody) return;

    const brand = product.brand;
    const cat = (product.category || "").toLowerCase();
    const name = (product.name || "").toLowerCase();

    // Bags & Accessories (Coach, Tumi, Backpacks)
    if (brand === "코치" || brand === "투미" || cat.includes("백팩") || cat.includes("가방") || cat.includes("캐리올") || name.includes("백팩") || name.includes("토트") || name.includes("캐리올")) {
      if (thead) {
        thead.innerHTML = `
          <tr>
            <th contenteditable="true">사이즈 구분</th>
            <th contenteditable="true">가로 길이 (Width)</th>
            <th contenteditable="true">세로 높이 (Height)</th>
            <th contenteditable="true">폭/두께 (Depth)</th>
            <th contenteditable="true">스트랩 / 손잡이 (Strap)</th>
          </tr>
        `;
      }
      if (subtext) subtext.textContent = "가방 및 가죽 잡화 실측 기준이며, 측정 방식에 따라 1~2cm의 편차가 있을 수 있습니다.";
      
      tbody.innerHTML = `
        <tr>
          <td contenteditable="true">ONE SIZE (표준)</td>
          <td contenteditable="true">약 31 ~ 38 cm</td>
          <td contenteditable="true">약 28 ~ 42 cm</td>
          <td contenteditable="true">약 10 ~ 15 cm</td>
          <td contenteditable="true">드롭 12cm / 조절 스트랩 (최장 110cm)</td>
        </tr>
        <tr>
          <td contenteditable="true">수납 가능 규격</td>
          <td contenteditable="true">최대 13~15인치 노트북</td>
          <td contenteditable="true">A4 서류 및 태블릿</td>
          <td contenteditable="true">텀블러 및 파우치</td>
          <td contenteditable="true">내외부 지퍼 멀티포켓 내장</td>
        </tr>
      `;
      return;
    }

    // Activewear (Lululemon)
    if (brand === "룰루레몬") {
      if (thead) {
        thead.innerHTML = `
          <tr>
            <th contenteditable="true">사이즈 (US / KR)</th>
            <th contenteditable="true">가슴둘레 (Bust)</th>
            <th contenteditable="true">허리둘레 (Waist)</th>
            <th contenteditable="true">엉덩이둘레 (Hips)</th>
            <th contenteditable="true">추천 체형 가이드</th>
          </tr>
        `;
      }
      if (subtext) subtext.textContent = "룰루레몬 북미 공식 신체 치수 기준이며, 여유 있는 착용감을 원하시면 한 사이즈 업을 권장합니다.";
      
      tbody.innerHTML = `
        <tr>
          <td contenteditable="true">US 4 (KR 55 / S)</td>
          <td contenteditable="true">81 cm (32")</td>
          <td contenteditable="true">64 cm (25")</td>
          <td contenteditable="true">89 cm (35")</td>
          <td contenteditable="true">신장 158~165cm / 슬림 핏</td>
        </tr>
        <tr>
          <td contenteditable="true">US 6 (KR 66 / M)</td>
          <td contenteditable="true">86 cm (34")</td>
          <td contenteditable="true">69 cm (27")</td>
          <td contenteditable="true">94 cm (37")</td>
          <td contenteditable="true">신장 163~170cm / 정사이즈</td>
        </tr>
        <tr>
          <td contenteditable="true">US 8 (KR 77 / L)</td>
          <td contenteditable="true">91 cm (36")</td>
          <td contenteditable="true">74 cm (29")</td>
          <td contenteditable="true">99 cm (39")</td>
          <td contenteditable="true">신장 168~175cm / 편안한 핏</td>
        </tr>
      `;
      return;
    }

    // Polo Ralph Lauren
    if (brand === "폴로") {
      if (thead) {
        thead.innerHTML = `
          <tr>
            <th contenteditable="true">사이즈 (SIZE)</th>
            <th contenteditable="true">가슴둘레 (Chest)</th>
            <th contenteditable="true">어깨너비 (Shoulder)</th>
            <th contenteditable="true">총장 (Length)</th>
            <th contenteditable="true">소매길이 (Sleeve)</th>
          </tr>
        `;
      }
      if (subtext) subtext.textContent = "폴로 랄프로렌 클래식 핏 실측 치수이며, 보유하신 니트나 셔츠와 대조해 보시기 바랍니다.";
      
      tbody.innerHTML = `
        <tr>
          <td contenteditable="true">S (95)</td>
          <td contenteditable="true">100 cm</td>
          <td contenteditable="true">43 cm</td>
          <td contenteditable="true">66 cm</td>
          <td contenteditable="true">63 cm</td>
        </tr>
        <tr>
          <td contenteditable="true">M (100)</td>
          <td contenteditable="true">105 cm</td>
          <td contenteditable="true">45 cm</td>
          <td contenteditable="true">68 cm</td>
          <td contenteditable="true">64 cm</td>
        </tr>
        <tr>
          <td contenteditable="true">L (105)</td>
          <td contenteditable="true">112 cm</td>
          <td contenteditable="true">47 cm</td>
          <td contenteditable="true">70 cm</td>
          <td contenteditable="true">65 cm</td>
        </tr>
        <tr>
          <td contenteditable="true">XL (110)</td>
          <td contenteditable="true">120 cm</td>
          <td contenteditable="true">49 cm</td>
          <td contenteditable="true">72 cm</td>
          <td contenteditable="true">66 cm</td>
        </tr>
      `;
      return;
    }

    // Standard Outerwear (Arc'teryx, Canada Goose, Nobis)
    if (thead) {
      thead.innerHTML = `
        <tr>
          <th contenteditable="true">사이즈 (SIZE)</th>
          <th contenteditable="true">가슴둘레 (Chest)</th>
          <th contenteditable="true">허리둘레 (Waist)</th>
          <th contenteditable="true">엉덩이둘레 (Hips)</th>
          <th contenteditable="true">소매길이 (Sleeve)</th>
        </tr>
      `;
    }
    if (subtext) subtext.textContent = "브랜드 공식 신체 조견표이며, 이너 레이어링 두께를 고려하여 선택해 주세요.";

    tbody.innerHTML = `
      <tr>
        <td contenteditable="true">S (95-100)</td>
        <td contenteditable="true">97 cm (38")</td>
        <td contenteditable="true">81 cm (32")</td>
        <td contenteditable="true">97 cm (38")</td>
        <td contenteditable="true">84 cm (33")</td>
      </tr>
      <tr>
        <td contenteditable="true">M (100-105)</td>
        <td contenteditable="true">102 cm (40")</td>
        <td contenteditable="true">86 cm (34")</td>
        <td contenteditable="true">102 cm (40")</td>
        <td contenteditable="true">86 cm (34")</td>
      </tr>
      <tr>
        <td contenteditable="true">L (105-110)</td>
        <td contenteditable="true">110 cm (43")</td>
        <td contenteditable="true">94 cm (37")</td>
        <td contenteditable="true">110 cm (43")</td>
        <td contenteditable="true">89 cm (35")</td>
      </tr>
      <tr>
        <td contenteditable="true">XL (110-115)</td>
        <td contenteditable="true">118 cm (46")</td>
        <td contenteditable="true">102 cm (40")</td>
        <td contenteditable="true">118 cm (46")</td>
        <td contenteditable="true">91 cm (36")</td>
      </tr>
    `;
  }

  // ========================================================
  // 3. PHOTO DROPZONE & REPLACEMENT
  // ========================================================
  function bindAllPhotoSlots() {
    const slots = document.querySelectorAll(".rk-photo-slot");
    slots.forEach(slot => {
      // Remove old listeners by cloning
      const newSlot = slot.cloneNode(true);
      slot.parentNode.replaceChild(newSlot, slot);

      // Drag Over
      newSlot.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.stopPropagation();
        newSlot.style.borderColor = "#000000";
        newSlot.style.backgroundColor = "rgba(0, 0, 0, 0.05)";
      });

      newSlot.addEventListener("dragleave", (e) => {
        e.preventDefault();
        e.stopPropagation();
        newSlot.style.borderColor = "";
        newSlot.style.backgroundColor = "";
      });

      // Drop
      newSlot.addEventListener("drop", (e) => {
        e.preventDefault();
        e.stopPropagation();
        newSlot.style.borderColor = "";
        newSlot.style.backgroundColor = "";
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          handleFileForSlot(newSlot, e.dataTransfer.files[0]);
        }
      });

      // Click to Replace
      newSlot.addEventListener("click", (e) => {
        // Prevent trigger if clicking an internal button
        if (e.target.closest(".rk-photo-btn")) return;
        const fileInput = document.getElementById("rk-hidden-file-input");
        if (!fileInput) return;
        fileInput.onchange = (ev) => {
          if (ev.target.files && ev.target.files[0]) {
            handleFileForSlot(newSlot, ev.target.files[0]);
            fileInput.value = "";
          }
        };
        fileInput.click();
      });
    });
  }

  function handleFileForSlot(slotEl, file) {
    if (!file.type.startsWith("image/")) {
      showToast("이미지 파일만 등록 가능합니다.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const slotId = slotEl.getAttribute("data-slot");
      currentSlotImages[slotId] = dataUrl;
      renderSlotImage(slotEl, dataUrl);
      showToast("사진이 변경되었습니다.");
    };
    reader.readAsDataURL(file);
  }

  function renderSlotImage(slotEl, src) {
    slotEl.classList.add("has-image");
    slotEl.innerHTML = `
      <img src="${encodeURI(src)}" alt="Product Photo" onerror="this.onerror=null; this.src='${src}';">
      <div class="rk-photo-actions">
        <button class="rk-photo-btn btn-change" title="사진 변경"><i class="fa-solid fa-camera"></i> 사진 교체</button>
      </div>
    `;

    const changeBtn = slotEl.querySelector(".btn-change");
    if (changeBtn) {
      changeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const fileInput = document.getElementById("rk-hidden-file-input");
        if (fileInput) {
          fileInput.onchange = (ev) => {
            if (ev.target.files && ev.target.files[0]) {
              handleFileForSlot(slotEl, ev.target.files[0]);
              fileInput.value = "";
            }
          };
          fileInput.click();
        }
      });
    }
  }

  function resetSlot(slotEl, label = "사진 등록", hint = "클릭 또는 이미지 파일을 여기에 드래그하세요") {
    slotEl.classList.remove("has-image");
    slotEl.innerHTML = `
      <div class="rk-dropzone-placeholder">
        <i class="fa-solid fa-camera"></i>
        <div class="rk-dropzone-text">${label}</div>
        <div class="rk-dropzone-hint">${hint}</div>
      </div>
    `;
  }

  // ========================================================
  // 4. QUICK PRODUCT REGISTER MODAL (NO PRICE)
  // ========================================================
  const regModal = document.getElementById("register-modal");
  const btnOpenReg = document.getElementById("btn-open-register-modal");
  const btnCloseReg = document.getElementById("register-modal-close");
  const regDropzone = document.getElementById("reg-dropzone");
  const regFileInput = document.getElementById("reg-file-input");
  const regPreviewCount = document.getElementById("reg-preview-count");
  const btnSubmitRegister = document.getElementById("btn-submit-register");

  if (btnOpenReg && regModal) {
    btnOpenReg.addEventListener("click", () => {
      regModal.classList.add("show");
    });
  }

  if (btnCloseReg && regModal) {
    btnCloseReg.addEventListener("click", () => {
      regModal.classList.remove("show");
    });
  }

  if (regDropzone && regFileInput) {
    regDropzone.addEventListener("click", () => regFileInput.click());

    regDropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      regDropzone.style.borderColor = "#FFFFFF";
    });

    regDropzone.addEventListener("dragleave", (e) => {
      e.preventDefault();
      regDropzone.style.borderColor = "";
    });

    regDropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      regDropzone.style.borderColor = "";
      if (e.dataTransfer.files) {
        handleRegisterFiles(Array.from(e.dataTransfer.files));
      }
    });

    regFileInput.addEventListener("change", (e) => {
      if (e.target.files) {
        handleRegisterFiles(Array.from(e.target.files));
      }
    });
  }

  function handleRegisterFiles(files) {
    uploadedRegisterFiles = [];
    const valid = files.filter(f => f.type.startsWith("image/"));
    let loaded = 0;
    valid.forEach(file => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        uploadedRegisterFiles.push(ev.target.result);
        loaded++;
        if (regPreviewCount) {
          regPreviewCount.textContent = `선택된 사진: ${loaded}장 준비 완료`;
        }
      };
      reader.readAsDataURL(file);
    });
  }

  if (btnSubmitRegister) {
    btnSubmitRegister.addEventListener("click", () => {
      const brand = document.getElementById("reg-brand") ? document.getElementById("reg-brand").value : "기타";
      const cat = document.getElementById("reg-cat") ? document.getElementById("reg-cat").value : "아웃도어 재킷";
      const name = document.getElementById("reg-name") ? document.getElementById("reg-name").value.trim() : "";

      if (!name) {
        alert("상품명을 입력해주세요.");
        return;
      }

      const newId = `custom_${Date.now()}`;
      const newProduct = {
        id: newId,
        brand: brand,
        brand_en: brand,
        category: cat,
        name: `${brand} ${name}`,
        original_name: name,
        sub_variant: "",
        origin: "캐나다 알버타 (Alberta)",
        tagline: "DIRECT SOURCING",
        brand_story: `${brand} 캐나다 공식 매장에서 직접 매입하여 검수 후 안전하게 직배송합니다.`,
        images: uploadedRegisterFiles.length > 0 ? uploadedRegisterFiles : [],
        image_count: uploadedRegisterFiles.length
      };

      // Prepend to catalog
      const catalog = getCatalog();
      catalog.unshift(newProduct);
      if (typeof window !== "undefined") window.RICKY_PRODUCTS = catalog;
      populateQuickSelect();
      renderCatalog(activeBrand);

      selectProduct(newId);

      if (regModal) regModal.classList.remove("show");
      const nameInput = document.getElementById("reg-name");
      if (nameInput) nameInput.value = "";
      uploadedRegisterFiles = [];
      if (regPreviewCount) regPreviewCount.textContent = "선택된 사진: 0장";
      showToast(`새 상품 '${name}' 등록 및 상세페이지가 즉시 생성되었습니다.`);
    });
  }

  // ========================================================
  // 5. HIGH-RES EXPORTERS (FULL VERTICAL & 5-SPLIT)
  // FIX FOR CUTOFF BUG: Exact scrollHeight, 860px width, Retina 2x
  // ========================================================
  const exportModal = document.getElementById("export-modal");
  const exportProgress = document.getElementById("export-progress-fill");
  const exportStatus = document.getElementById("export-modal-status");

  function openExportModal(title) {
    if (!exportModal) return;
    const titleEl = document.getElementById("export-modal-title");
    if (titleEl) titleEl.textContent = title;
    if (exportStatus) exportStatus.textContent = "고화질 렌더링 준비 중...";
    if (exportProgress) exportProgress.style.width = "10%";
    exportModal.classList.add("show");
  }

  function closeExportModal() {
    if (exportModal) exportModal.classList.remove("show");
  }

  const exportCloseBtn = document.getElementById("export-modal-close");
  if (exportCloseBtn) {
    exportCloseBtn.addEventListener("click", closeExportModal);
  }

  // Full 860px Long Canvas Export (No Clipping Top to Bottom)
  const btnExportFull = document.getElementById("btn-export-full");
  if (btnExportFull) {
    btnExportFull.addEventListener("click", async () => {
      openExportModal("860px 통이미지 고화질 렌더링 (전체 8개 섹션)");

      const savedZoom = currentZoom;
      currentZoom = 1.0;
      applyZoom();

      const canvasEl = document.getElementById("smartstore-canvas");
      if (!canvasEl) return;

      // Add exporting class to remove editing outlines
      canvasEl.classList.add("exporting");
      if (document.activeElement) document.activeElement.blur();

      try {
        if (exportProgress) exportProgress.style.width = "30%";
        if (exportStatus) exportStatus.textContent = "캔버스 전체 높이 계산 및 렌더링 준비 중...";

        // Small wait for blur/DOM layout to settle
        await new Promise(r => setTimeout(r, 200));

        const fullHeight = canvasEl.scrollHeight;
        const fullWidth = 860;

        if (exportProgress) exportProgress.style.width = "50%";
        if (exportStatus) exportStatus.textContent = `전체 높이(${fullHeight}px) 고해상도(Retina 2x) 그래픽 변환 중...`;

        const rendered = await html2canvas(canvasEl, {
          scale: 2, // 1720px width Retina crispness
          width: fullWidth,
          height: fullHeight,
          windowWidth: fullWidth,
          windowHeight: fullHeight,
          x: 0,
          y: 0,
          scrollY: 0,
          scrollX: 0,
          useCORS: true,
          allowTaint: true,
          backgroundColor: "#FFFFFF",
          logging: false
        });

        if (exportProgress) exportProgress.style.width = "85%";
        if (exportStatus) exportStatus.textContent = "고화질 JPG 파일 생성 중...";

        const imgData = rendered.toDataURL("image/jpeg", 0.95);
        const link = document.createElement("a");
        const catalog = getCatalog();
        const currentProd = catalog.find(p => p.id === activeProductId);
        const cleanName = currentProd ? currentProd.name.replace(/[\/\\:*?"<>|]/g, "_") : "상세페이지";
        link.download = `RICKY_${cleanName}_860px_전체통이미지.jpg`;
        link.href = imgData;
        link.click();

        if (exportProgress) exportProgress.style.width = "100%";
        if (exportStatus) exportStatus.textContent = "다운로드 완료!";
        setTimeout(closeExportModal, 1500);
        showToast("세로 전체 8개 섹션 통이미지 다운로드가 완료되었습니다!");
      } catch (err) {
        console.error("Export error:", err);
        if (exportStatus) exportStatus.textContent = "렌더링 중 오류 발생: " + err.message;
      } finally {
        canvasEl.classList.remove("exporting");
        currentZoom = savedZoom;
        applyZoom();
      }
    });
  }

  // Section 5-Slice Split Export (SmartEditor ONE standard)
  const btnExportSplit = document.getElementById("btn-export-split");
  if (btnExportSplit) {
    btnExportSplit.addEventListener("click", async () => {
      openExportModal("스마트스토어 규격 5분할 이미지 생성");

      const savedZoom = currentZoom;
      currentZoom = 1.0;
      applyZoom();

      const canvasEl = document.getElementById("smartstore-canvas");
      if (canvasEl) canvasEl.classList.add("exporting");
      if (document.activeElement) document.activeElement.blur();

      const slices = [
        { id: "slice-1", name: "01_브랜드_상품히어로_컬러" },
        { id: "slice-2", name: "02_착용실루엣_룩북" },
        { id: "slice-3", name: "03_정품약속_실물검수" },
        { id: "slice-4", name: "04_테크스펙_실측사이즈" },
        { id: "slice-5", name: "05_통관배송_고객센터" }
      ];

      const catalog = getCatalog();
      const currentProd = catalog.find(p => p.id === activeProductId);
      const prodName = currentProd ? currentProd.name.replace(/[\/\\:*?"<>|]/g, "_") : "상품";


      try {
        for (let i = 0; i < slices.length; i++) {
          const sl = slices[i];
          const sliceEl = document.getElementById(sl.id);
          if (!sliceEl) continue;

          if (exportStatus) exportStatus.textContent = `[${i + 1}/${slices.length}] ${sl.name} 분할 렌더링 중...`;
          if (exportProgress) exportProgress.style.width = `${Math.round(((i + 1) / slices.length) * 90)}%`;

          const sliceHeight = sliceEl.scrollHeight;
          const sliceWidth = 860;

          const sliceCanvas = await html2canvas(sliceEl, {
            scale: 2,
            width: sliceWidth,
            height: sliceHeight,
            windowWidth: sliceWidth,
            windowHeight: sliceHeight,
            scrollY: 0,
            scrollX: 0,
            useCORS: true,
            allowTaint: true,
            backgroundColor: "#FFFFFF",
            logging: false
          });

          const imgData = sliceCanvas.toDataURL("image/jpeg", 0.95);
          const link = document.createElement("a");
          link.download = `RICKY_${prodName}_${sl.name}.jpg`;
          link.href = imgData;
          link.click();

          await new Promise(r => setTimeout(r, 450));
        }

        if (exportProgress) exportProgress.style.width = "100%";
        if (exportStatus) exportStatus.textContent = "5개 분할 이미지 다운로드 완료!";
        setTimeout(closeExportModal, 1500);
        showToast("스마트스토어 업로드용 5개 분할 이미지 다운로드 완료!");
      } catch (err) {
        console.error("Split export error:", err);
        if (exportStatus) exportStatus.textContent = "분할 렌더링 중 오류 발생: " + err.message;
      } finally {
        if (canvasEl) canvasEl.classList.remove("exporting");
        currentZoom = savedZoom;
        applyZoom();
      }
    });
  }

  // ========================================================
  // 6. ZOOM & TOAST CONTROLS
  // ========================================================
  const canvas = document.getElementById("smartstore-canvas");

  const btnZoomIn = document.getElementById("zoom-in");
  if (btnZoomIn) {
    btnZoomIn.addEventListener("click", () => {
      currentZoom = Math.min(currentZoom + 0.1, 1.3);
      applyZoom();
    });
  }

  const btnZoomOut = document.getElementById("zoom-out");
  if (btnZoomOut) {
    btnZoomOut.addEventListener("click", () => {
      currentZoom = Math.max(currentZoom - 0.1, 0.4);
      applyZoom();
    });
  }

  const btnZoomReset = document.getElementById("zoom-reset");
  if (btnZoomReset) {
    btnZoomReset.addEventListener("click", () => {
      currentZoom = 1.0;
      applyZoom();
    });
  }

  function applyZoom() {
    if (!canvas) return;
    canvas.style.transform = `scale(${currentZoom})`;
    canvas.style.transformOrigin = "top center";
    const zoomText = document.getElementById("zoom-text");
    if (zoomText) {
      zoomText.textContent = `${Math.round(currentZoom * 100)}%`;
    }
  }

  function showToast(msg) {
    const toast = document.getElementById("studio-toast");
    const toastMsg = document.getElementById("toast-msg");
    if (toast && toastMsg) {
      toastMsg.textContent = msg;
      toast.classList.add("show");
      setTimeout(() => {
        toast.classList.remove("show");
      }, 3500);
    }
  }

  // ========================================================
  // 7. INITIALIZE STUDIO (Resilient Auto-Retry)
  // ========================================================
  let initAttempts = 0;
  function initStudio() {
    // Automatically convert all datasets to formal tone on startup
    if (typeof window.PARENT_CATALOG !== 'undefined' && Array.isArray(window.PARENT_CATALOG)) {
      window.PARENT_CATALOG = convertObjectToFormalTone(window.PARENT_CATALOG);
    }
    if (typeof window.RICKY_PRODUCTS !== 'undefined' && Array.isArray(window.RICKY_PRODUCTS)) {
      window.RICKY_PRODUCTS = convertObjectToFormalTone(window.RICKY_PRODUCTS);
    }

    const catalog = getCatalog();
    console.log(`[RICKY STUDIO] Initializing (Attempt ${initAttempts + 1}), catalog items:`, catalog.length);
    if (catalog.length === 0 && initAttempts < 10) {
      initAttempts++;
      setTimeout(initStudio, 100);
      return;
    }
    populateQuickSelect();
    renderCatalog("ALL");
    loadProductToCanvas("p_002"); // Initial load: Arc'teryx Beta AR
  }

  initStudio();
}

// Resilient Bootstrapping (Runs immediately if DOM is already parsed, or waits for DOMContentLoaded)
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initRickyStudio);
} else {
  initRickyStudio();
}


