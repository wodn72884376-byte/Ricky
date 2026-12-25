// 네이버 탭에서 카드를 모을 때마다 그 탭의 툴바 아이콘에 '이 페이지에서 모은 카드 수'를 띄운다.
// 운영자 요청(2026-12-16): 패시브로 모였는지 팝업을 열지 않고 확인하고 싶다.
// 숫자는 탭마다 따로다 — 다른 탭으로 가면 그 탭의 숫자가 보인다. 전체 누적은 팝업에 있다.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'scanned' || !sender.tab || sender.tab.id == null) return;
  const tabId = sender.tab.id;
  const text = msg.cards > 0 ? (msg.cards > 999 ? '999+' : String(msg.cards)) : '0';
  chrome.action.setBadgeBackgroundColor({ tabId, color: msg.cards > 0 ? '#000000' : '#949494' });
  chrome.action.setBadgeText({ tabId, text });
  if (msg.store) { // 세레나마켓 · 찰스월드 (store.js) — 배송비까지 읽은 상품 수
    chrome.action.setTitle({ tabId, title: `RICKY 시세수집 — 상품 ${msg.seen}개 중 배송비까지 읽은 것 ${msg.cards}개` });
    return;
  }
  chrome.action.setTitle({
    tabId,
    title: msg.cards > 0
      ? `RICKY 시세수집 — 이 페이지에서 상품 카드 ${msg.cards}개를 모았습니다`
      : 'RICKY 시세수집 — 이 페이지에서 상품 카드를 찾지 못했습니다',
  });
});

// ── 파일로 저장 ───────────────────────────────────────────────
// 팝업에서 blob 주소로 내려받으면 크롬이 이름을 무시하고 다운로드 폴더 바로 아래에
// 'f73dc35e-….json' 처럼 저장했다(실측 2026-12-16) — 팝업이 닫히며 이름을 정하는 단계를 놓친다.
// 그래서 저장은 여기(서비스워커)서 하고, 이름 정하는 단계에서도 한 번 더 우리 이름을 건다.
const FOLDER = 'RICKY-시세수집';
const stampOf = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`;
};
const nameFor = (d) => `${FOLDER}/RICKY-시세-${stampOf(d)}.json`;

async function saveCapture() {
  const items = await chrome.storage.local.get(null);
  const cards = [], pages = [], snapshots = [], store = [];
  for (const [k, v] of Object.entries(items)) {
    if (k.startsWith('c:')) cards.push(v);
    else if (k.startsWith('p:')) pages.push(v);
    else if (k.startsWith('h:')) snapshots.push(v);
    else if (k.startsWith('s:')) store.push(v); // 세레나마켓 · 찰스월드 목록 (store.js)
  }
  const body = JSON.stringify({ kind: 'ricky-market-capture', version: 1, savedAt: new Date().toISOString(), pages, cards, snapshots, store });
  const url = 'data:application/json;charset=utf-8,' + encodeURIComponent(body);
  const id = await chrome.downloads.download({ url, filename: nameFor(new Date()), saveAs: false, conflictAction: 'uniquify' });
  // 파일 쓰기가 끝난 것을 크롬이 확인해 준 뒤에만 비운다 — 저장에 실패했는데 비우면 모은 것을 잃는다.
  const state = await downloadFinished(id);
  if (state !== 'complete') return { ok: false, error: '저장이 끝나지 않았습니다 (' + state + ')', cards: cards.length };
  const keys = Object.keys(items).filter((k) => /^[cphs]:/.test(k));
  await chrome.storage.local.remove(keys);
  return { ok: true, id, cards: cards.length, store: storeCount(store), cleared: true };
}

/** 한 상품이 화면 글자·데이터 두 줄로 들어 있어 상품 번호로 센다 */
const storeCount = (rows) => new Set(rows.map((r) => r.store + r.id)).size;

/** 다운로드가 끝나거나 실패할 때까지 기다린다. 'complete' · 'interrupted' · 'timeout' */
function downloadFinished(id) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { chrome.downloads.onChanged.removeListener(on); resolve('timeout'); }, 120_000);
    function on(delta) {
      if (delta.id !== id || !delta.state) return;
      if (delta.state.current === 'in_progress') return;
      clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(on);
      resolve(delta.state.current);
    }
    chrome.downloads.onChanged.addListener(on);
    // 아주 작은 파일은 듣기 전에 끝났을 수 있다
    chrome.downloads.search({ id }).then(([d]) => {
      if (d && d.state !== 'in_progress') { clearTimeout(timer); chrome.downloads.onChanged.removeListener(on); resolve(d.state); }
    });
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.type !== 'save') return;
  saveCapture().then(reply, (e) => reply({ ok: false, error: String(e) }));
  return true;
});

if (chrome.downloads.onDeterminingFilename) {
  chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
    if (item.byExtensionId !== chrome.runtime.id) return; // 남의 다운로드는 건드리지 않는다
    const want = /RICKY-시세-\d{12}\.json$/.test(item.filename || '') ? null : nameFor(new Date(item.startTime || Date.now()));
    if (want) suggest({ filename: want, conflictAction: 'uniquify' });
    else suggest();
  });
}
