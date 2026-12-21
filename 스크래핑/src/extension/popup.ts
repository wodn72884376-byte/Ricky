/**
 * 확장 팝업. 상태를 보여주고 수동 실행·주기 변경만 한다.
 *
 * 여기서 수집 규칙을 건드리지 않는다 — 화면은 배경 스크립트가 하는 일을 비출 뿐이다.
 */
export const POPUP_HTML = String.raw`<!doctype html>
<meta charset="utf-8">
<style>
  body{font:13px/1.6 -apple-system,"Segoe UI","Malgun Gothic",sans-serif;width:340px;margin:0;padding:14px;color:#16181d}
  h1{font-size:14px;margin:0 0 10px}
  .row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:3px 0}
  [hidden]{display:none !important}
  .dim{color:#6b7280}
  .warn{color:#e8005d}
  button{width:100%;padding:8px;margin-top:10px;border:1px solid #d1d5db;border-radius:6px;background:#111;color:#fff;font:inherit;cursor:pointer}
  button:disabled{background:#9ca3af;cursor:default}
  button.ghost{background:#fff;color:#111}
  button.link{width:auto;margin:0;padding:0;border:0;background:transparent;color:#6b7280;font-size:12px;text-decoration:underline}
  select{font:inherit;padding:2px}
  .sep{margin:10px 0 8px;border-top:1px solid #e5e7eb;padding-top:8px}
  .toggle{display:flex;align-items:center;gap:6px;cursor:pointer}
  .qlist{list-style:none;margin:8px 0 0;padding:0;max-height:180px;overflow-y:auto;border:1px solid #e5e7eb;border-radius:6px}
  .qitem{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-bottom:1px solid #f3f4f6}
  .qitem:last-child{border-bottom:0}
  .qlink{flex:1;min-width:0;color:#111;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
  .qlink:hover{text-decoration:underline}
  .qbrand{color:#6b7280;font-size:11px;margin-right:4px}
  .brands{display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;margin:4px 0}
  .note{margin-top:10px;padding-top:8px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px}
  details.note summary{cursor:pointer;color:#16181d;font-weight:600}
  .cmd{margin-top:6px}
  .cmd-head{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#6b7280}
  .cmd code{display:block;margin-top:2px;padding:5px 6px;background:#f3f4f6;color:#111;border-radius:4px;font-size:11px;word-break:break-all;user-select:all}
</style>
<h1>RICKY 재고수집</h1>
<div class="row"><span class="dim">상태</span><b id="st">—</b></div>
<div class="row"><span class="dim">마지막 수집</span><span id="last">—</span></div>
<div class="row"><span class="dim">받은 상품</span><span id="got">—</span></div>
<div class="row" id="errrow" hidden><span class="warn">실패 사유</span><span id="err"></span></div>
<div class="row" id="retryrow" hidden><span class="dim">다시 시도</span><span id="retry"></span></div>
<div class="row" id="blockrow" hidden><span class="warn">robots 가 막음</span><span id="blocked"></span></div>
<div class="row" id="unkrow" hidden><span class="warn">robots 못 읽음</span><span id="unknown"></span></div>
<div class="row" id="imgrow" hidden><span id="imglabel" class="dim">신규 상품 이미지</span><span id="imgs"></span></div>
<div class="row"><span class="dim">주기</span>
  <select id="hours">
    <option value="0">끔 (수동만)</option>
    <option value="2">2시간</option><option value="3">3시간</option><option value="6">6시간</option>
    <option value="12">12시간</option><option value="24">24시간</option>
  </select>
</div>
<div class="sep">
  <div class="row"><b>이 컴퓨터가 수집할 브랜드</b><span class="dim" id="bcount"></span></div>
  <div id="brands" class="brands"></div>
  <div class="dim" style="font-size:11px">컴퓨터 두 대가 같은 브랜드를 같이 열면 방문이 두 배가 되어 빨리 막힌다. 나눠 맡긴다.</div>
</div>
<button id="run">지금 수집</button>
<button id="stop" hidden>정지</button>
<div class="sep">
  <div class="row">
    <label class="toggle"><input type="checkbox" id="passive"><span>패시브 수집</span></label>
    <span class="dim" id="pcount">대기 0건</span>
  </div>
  <div class="row" id="plastrow" hidden><span class="dim">최근 열람</span><span id="plast"></span></div>
  <button id="pflush" class="ghost" hidden>모은 결과 지금 저장</button>
</div>
<div class="sep" id="qbox" hidden>
  <div class="row">
    <b class="warn" id="qtitle">직접 열기 필요</b>
    <button id="qclear" class="link" type="button">비우기</button>
  </div>
  <button id="qnext" type="button">다음 상품 열기</button>
  <ul class="qlist" id="qlist"></ul>
</div>
<button id="save" hidden>저장하지 못한 결과 내려받기</button>
<div class="note">받은 파일은 다운로드 폴더에 저장된다.<br>터미널에서 <code>npm run stock:all</code>.</div>
<details class="note">
  <summary>WSL 감시 끄기·켜기 명령어</summary>
  <div class="cmd">
    <div class="cmd-head"><span>멈춤 + 부팅 자동실행 끄기</span><button type="button" class="link copycmd" data-cmd="systemctl --user disable --now ricky-stock-watch.service">복사</button></div>
    <code>systemctl --user disable --now ricky-stock-watch.service</code>
  </div>
  <div class="cmd">
    <div class="cmd-head"><span>다시 켜기</span><button type="button" class="link copycmd" data-cmd="systemctl --user enable --now ricky-stock-watch.service">복사</button></div>
    <code>systemctl --user enable --now ricky-stock-watch.service</code>
  </div>
</details>
<script src="popup.js"></script>
`;

export const POPUP_JS = String.raw`
const $ = (id) => document.getElementById(id);
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { hour12: false }) : '—');
const BRAND_KO = {
  lululemon: '룰루레몬', polo: '폴로', canadagoose: '캐나다구스',
  tumi: '투미', arcteryx: '아크테릭스', coach: '코치', nobis: '노비스', alo: '알로',
};
let latestQueue = [];
let renderedQueueKey = '';

function renderQueue(queue) {
  latestQueue = Array.isArray(queue) ? queue : [];
  $('qbox').hidden = latestQueue.length === 0;
  if (latestQueue.length === 0) { renderedQueueKey = ''; return; }
  $('qtitle').textContent = '직접 열기 필요 (' + latestQueue.length + '건)';
  const key = latestQueue.map((q) => q.url).join('\n');
  if (key === renderedQueueKey) return;
  renderedQueueKey = key;
  const ul = $('qlist');
  ul.textContent = '';
  for (const item of latestQueue) {
    const li = document.createElement('li');
    li.className = 'qitem';
    const a = document.createElement('a');
    a.className = 'qlink';
    a.href = item.url;
    a.title = (item.name || item.url) + (item.reason ? ' — ' + item.reason : '');
    const b = document.createElement('span');
    b.className = 'qbrand';
    b.textContent = BRAND_KO[item.brand] || item.brand || '';
    a.appendChild(b);
    a.appendChild(document.createTextNode(item.name || item.url));
    a.addEventListener('click', async (e) => {
      e.preventDefault();
      await chrome.runtime.sendMessage({ type: 'openManualUrl', url: item.url });
    });
    li.appendChild(a);
    ul.appendChild(li);
  }
}

let renderedBrandsKey = '';
function renderBrands(all, off) {
  const offSet = new Set(off || []);
  const list = Array.isArray(all) ? all : [];
  $('bcount').textContent = list.length ? (list.length - list.filter((b) => offSet.has(b)).length) + '/' + list.length : '';
  const key = list.join(',') + '|' + [...offSet].sort().join(',');
  if (key === renderedBrandsKey) return;
  renderedBrandsKey = key;
  const box = $('brands');
  box.textContent = '';
  for (const b of list) {
    const label = document.createElement('label');
    label.className = 'toggle';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !offSet.has(b);
    cb.addEventListener('change', async () => {
      const next = new Set(offSet);
      if (cb.checked) next.delete(b); else next.add(b);
      await chrome.runtime.sendMessage({ type: 'brandsOff', brands: [...next].sort() });
      paint();
    });
    const span = document.createElement('span');
    span.textContent = BRAND_KO[b] || b;
    label.appendChild(cb);
    label.appendChild(span);
    box.appendChild(label);
  }
}

async function paint() {
  const s = await chrome.runtime.sendMessage({ type: 'state' });
  $('st').textContent = s.running ? '수집 중 ' + (s.done || 0) + '/' + (s.total || 0)
    : s.lastError ? '실패' : s.stopped ? '정지됨' : '대기';
  $('last').textContent = fmt(s.finishedAt);
  $('got').textContent = s.collected == null ? '—' : s.collected + '건';
  // '실패' 한 단어로는 고칠 방법을 모른다 — 사유와 자동 재시도 시각을 같이 보인다
  $('errrow').hidden = !s.lastError || !!s.running;
  $('err').textContent = s.lastError || '';
  $('retryrow').hidden = !s.nextRetryAt || !!s.running;
  $('retry').textContent = fmt(s.nextRetryAt);
  /*
   * 둘을 합치면 안 된다 — 고치는 방법이 정반대다.
   *   막음     = 공식몰이 그 경로를 금지했다. 우리가 할 일은 없다.
   *   못 읽음  = robots 를 못 봤으니 안전하게 건너뛴 것. 다시 돌리면 될 수 있다.
   * 합쳐 놨더니 캐나다구스 14건이 '막힌' 것으로 읽혔는데 실제로는 못 읽은 것이었다.
   */
  $('blockrow').hidden = !s.skippedRobots;
  $('blocked').textContent = (s.skippedRobots || 0) + '건';
  $('unkrow').hidden = !s.skippedUnknown;
  $('unknown').textContent = (s.skippedUnknown || 0) + '건 · 건너뜀';
  /*
   * 신규 상품 이미지는 한 번만 걷는다 — 실패하면 다음 회차도 같은 자리에서 실패한다.
   * 0/8 은 '완료' 가 아니라 고장이므로 회차 요약과 따로 세워 눈에 띄게 둔다.
   */
  $('imgrow').hidden = !s.imagesWanted;
  $('imgs').textContent = (s.imagesGot || 0) + '/' + (s.imagesWanted || 0) + '건';
  $('imglabel').className = s.imagesWanted && !s.imagesGot ? 'warn' : 'dim';
  /*
   * 정지는 도는 중에만 보인다. 늘 띄워 두면 눌러도 아무 일이 없어 고장으로 읽힌다.
   * 멈춘 회차는 '정지됨' 으로 적는다 — '완료' 로 적으면 덜 받은 걸 다 받은 줄 안다.
   */
  $('stop').hidden = !s.running;
  $('run').disabled = !!s.running;
  $('save').hidden = !s.pendingSave;
  if (s.hours !== undefined && s.hours !== null) $('hours').value = String(s.hours);
  $('passive').checked = s.passiveEnabled !== false;
  const pc = s.passiveCount || 0;
  $('pcount').textContent = pc > 0 ? '대기 ' + pc + '건' : '대기 0건';
  $('pflush').hidden = pc === 0;
  $('pflush').textContent = '패시브 ' + pc + '건 지금 저장';
  $('plastrow').hidden = !s.passiveLastAt;
  $('plast').textContent = fmt(s.passiveLastAt);
  renderQueue(s.manualQueue || []);
  renderBrands(s.brandsAll, s.brandsOff);
}

/*
 * 서비스 워커에서 내려받기가 막힌 경우의 대비책.
 * 팝업에는 DOM 이 있어 blob 을 만들 수 있다 — 수집해 놓은 결과를 잃지 않는다.
 */
$('save').onclick = async () => {
  const p = await chrome.runtime.sendMessage({ type: 'pending' });
  if (!p) return;
  const url = URL.createObjectURL(new Blob([p.json], { type: 'application/json' }));
  await chrome.downloads.download({ url, filename: p.filename, saveAs: false });
  await chrome.runtime.sendMessage({ type: 'saved' });
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  paint();
};

$('run').onclick = async () => {
  await chrome.runtime.sendMessage({ type: 'run' });
  setTimeout(paint, 300);
};
$('stop').onclick = async () => {
  /*
   * 열려 있는 탭은 끝까지 읽고 멈춘다 — 이미 연 페이지를 버리면 남의 사이트만
   * 두드리고 얻는 게 없다. 그때까지 받은 것은 저장된다.
   */
  $('stop').disabled = true;
  $('stop').textContent = '멈추는 중…';
  await chrome.runtime.sendMessage({ type: 'stop' });
  setTimeout(() => {
    $('stop').disabled = false;
    $('stop').textContent = '정지';
    paint();
  }, 600);
};
$('hours').onchange = async (e) => {
  await chrome.runtime.sendMessage({ type: 'schedule', hours: Number(e.target.value) });
  paint();
};
$('passive').onchange = async (e) => {
  await chrome.runtime.sendMessage({ type: 'passiveToggle', enabled: e.target.checked });
  paint();
};
$('pflush').onclick = async () => {
  $('pflush').disabled = true;
  await chrome.runtime.sendMessage({ type: 'passiveFlush' });
  $('pflush').disabled = false;
  paint();
};
$('qnext').onclick = async () => {
  if (latestQueue.length === 0) return;
  await chrome.runtime.sendMessage({ type: 'openManualUrl', url: latestQueue[0].url });
};
$('qclear').onclick = async () => {
  await chrome.runtime.sendMessage({ type: 'clearManualQueue' });
  paint();
};
for (const btn of document.querySelectorAll('.copycmd')) {
  btn.addEventListener('click', async () => {
    const cmd = btn.getAttribute('data-cmd') || '';
    try {
      await navigator.clipboard.writeText(cmd);
      btn.textContent = '복사됨';
      setTimeout(() => { btn.textContent = '복사'; }, 1200);
    } catch (e) {}
  });
}

paint();
setInterval(paint, 1500);
`;
