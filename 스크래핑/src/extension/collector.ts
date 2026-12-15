/**
 * 페이지 안에서 도는 수집 코드.
 *
 * 추출 규칙은 **북마클릿과 한 벌**이다(`collectorSource()`). 여기서는 그 위에
 * "색상을 돌아야 하는가"만 판단해 붙인다 — 목록수집 북마클릿과 같은 판단이다.
 *
 * 랄프로렌은 색상이 6개 이상이면 JSON-LD 에서 사이즈를 통째로 뺀다(실측).
 * 그때만 색상을 눌러 가며 읽는다. 5개 이하면 JSON-LD 로 충분하고, 순회는 색상 수만큼
 * 시간이 늘어난다.
 *
 * **경로가 바뀌면 순회를 멈춘다.** 코치는 색상 클릭이 다른 상품 URL 로 이동한다
 * (실측: reagan-penny-loafer/CAP31 → reagan-loafer/CCN27-CBD). 그대로 읽으면
 * 다른 상품의 사이즈를 이 색상 것으로 기록한다 — 없는 재고를 만드는 셈이다.
 * 그 판단은 `readColours` 안에 이미 들어 있다.
 */
export const COLLECTOR_TAIL = String.raw`
/**
 * @param want 고시 항목(소재·취급주의·원산지)도 걷을지. 카탈로그에 아직 빈 항목이
 *   있는 상품만 true 다 — 소재는 안 바뀌므로 매 회차 걷을 이유가 없다.
 * @param wantImages 상품 이미지 **주소**도 걷을지. 아직 등록되지 않은 상품
 *   (신규상품.txt)만 true 다 — 이미지도 한 번 받으면 되는 값이다.
 */
/** 색상 전용 페이지 읽기의 시간 상한·간격. background 의 READ_TIMEOUT_MS 안에 들어가야 한다. */
var COLOUR_BUDGET_MS = 80000;
var COLOUR_GAP_MS = 800;

window.__rickyCollect = function (want, wantImages) {
  var r = readDoc(document, window);

  // JSON-LD 에 색상×사이즈가 이미 있으면 순회하지 않는다. 판정은 북마클릿과 한 벌이다.
  var needsCycle = typeof ldHasSizes === 'function' ? !ldHasSizes(r.jsonld) : true;

  /*
   * 고시 항목(소재·취급주의·원산지)도 같은 방문에서 걷는다. 추가 요청이 없다 —
   * 이걸 따로 받으러 가면 같은 페이지를 두 번 여는 셈이다.
   */
  var base = {
    title: document.title,
    jsonld: r.jsonld,
    dom: r.dom,
    probe: r.probe,
    sizeProbe: r.sizeProbe,
  };

  /*
   * 이미지는 **색상 순회와 상관없이** 지금 화면에서 한 벌 먼저 담는다.
   *
   * 실측 사고: 캐나다구스 색상 페이지는 스와치가 하나뿐이라 readColours 가
   * 곧바로 빈손으로 돌아온다. 그런데 갤러리를 담는 자리가 순회 안에만 있어서,
   * 5건이 전부 이미지 0장으로 왔고 오류는 하나도 없었다.
   * 순회가 성공하면 색상별 컷이 이걸 대신한다 — 그때만 더 낫기 때문이다.
   */
  var baseShots = [];
  if (wantImages && typeof readGallery === 'function') {
    var shot = readGallery(document, window);
    if (shot.length) baseShots.push({ colour: r.dom.selectedColour || null, images: shot });
  }

  /*
   * 색상이 곧 주소인 브랜드가 있다. 그런 곳은 주소 하나에 색상 하나뿐이라,
   * 나머지 색상 주소를 여기서 적어 온다 — 사람이 손으로 찾아 적을 일이 없어진다.
   *
   * **회차마다 걷는다.** 신규 상품만 걷게 두면, 이미 등록된 상품에 색상이 새로
   * 생겨도 영영 모른다 — 실측: 캐나다구스 3상품이 색상 1~2개로 등록을 마쳐 버렸다.
   * 값은 주소 몇 줄이라 캡처가 커지지 않는다.
   */
  if (typeof readColourLinks === 'function') {
    var links = readColourLinks(document, window);
    if (links.length) base.colourUrls = links;
  }

  /*
   * **여기서부터 화면을 건드린다.** 위의 이미지·색상 주소를 다 읽은 뒤라야 한다 —
   * 아코디언을 펼치면 화면이 다시 그려지고 갤러리가 자리표시(w_0)로 바뀐다(실측:
   * 캐나다구스 7장이 한 장이 됐다). 펼치기가 필요한 것은 고시 항목뿐이다.
   *
   * 접혀 있으면 본문이 DOM 에 없어 제목만 걷힌다 — 실측: 소재로
   * "Size & Fit Shipping & Returns Product Warranty" 가 저장됐다. 옆 항목 제목들이다.
   */
  var opened = want && typeof expandSections === 'function'
    ? expandSections(document)
    : Promise.resolve();

  /*
   * 색상을 돌지 않는 상품(색상이 하나이거나 JSON-LD 가 이미 완전한 경우)은
   * 지금 보이는 화면이 곧 그 색상이다. 한 벌만 담는다.
   */
  var readLate = function () {
    if (want && typeof readSections === 'function') base.sections = readSections(document);
  };

  if (!needsCycle) {
    if (baseShots.length) base.gallery = baseShots;
    return opened.then(function () { readLate(); return base; });
  }

  return opened.then(function () {
    readLate();
    return cycle();
  });

  function cycle() {
  return new Promise(function (resolve) {
    var settled = false;
    var finish = function (byColour) {
      if (settled) return;
      settled = true;
      if (byColour) base.dom.byColour = byColour;
      if (wantImages) {
        var shots = [];
        for (var i = 0; byColour && i < byColour.length; i++) {
          if (byColour[i].images && byColour[i].images.length) {
            shots.push({ colour: byColour[i].colour, images: byColour[i].images });
          }
        }
        // 순회가 빈손이어도(스와치가 하나거나 시간이 끊겨도) 처음 화면은 남긴다.
        if (shots.length) base.gallery = shots;
        else if (baseShots.length) base.gallery = baseShots;
      }

      /*
       * 색상을 눌러도 사이즈를 하나도 못 읽었으면, 사이트가 JSON-LD 로 알려 준
       * **색상별 전용 주소**를 읽는다. 목록수집 북마클릿과 같은 함수다.
       *
       * 처음엔 북마클릿에만 넣었다. 그런데 3시간마다 실제로 도는 건 확장이라,
       * 고친 뒤에도 랄프로렌 세 스웨터가 그대로 사이즈 없이 들어왔다(실측 2026-10-06).
       */
      var got = 0;
      for (var b = 0; byColour && b < byColour.length; b++) {
        if (byColour[b].sizes && byColour[b].sizes.length) got++;
      }
      if (got || (base.dom.sizes && base.dom.sizes.length) || typeof readColourPages !== 'function') {
        resolve(base);
        return;
      }
      var here = (typeof location !== 'undefined' && location.href) || '';
      readColourPages(base.jsonld, here, COLOUR_BUDGET_MS, COLOUR_GAP_MS, null, function (acc) {
        if (acc) base.colourJsonld = acc;
        resolve(base);
      });
    };
    // 색상당 약 1.4초. 넉넉히 잡지 않으면 멀쩡한 수집이 잘린다.
    setTimeout(function () { finish(null); }, 45000);
    readColours(
      function () { return document; },
      function () { return window; },
      14,
      finish,
      wantImages
    );
  });
  }
};

/**
 * 패시브 수집용 읽기 전용 함수.
 *
 * 사람이 직접 열어 보고 있는 탭에서 호출된다. 화면을 건드리면 안 된다 —
 * 색상 클릭·아코디언 펼치기·추가 색상 페이지 요청을 일절 하지 않고,
 * 이미 렌더된 문서의 JSON-LD 와 현재 화면 상태만 그대로 읽는다.
 */
window.__rickyCollectPassive = function () {
  var r = readDoc(document, window);
  return {
    title: document.title,
    jsonld: r.jsonld,
    dom: r.dom,
  };
};
`;
