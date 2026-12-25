async function all() {
  const items = await chrome.storage.local.get(null);
  const cards = [], pages = [], snapshots = [], store = new Set();
  for (const [k, v] of Object.entries(items)) {
    if (k.startsWith('c:')) cards.push(v);
    else if (k.startsWith('p:')) pages.push(v);
    else if (k.startsWith('h:')) snapshots.push(v);
    else if (k.startsWith('s:')) store.add(v.store + v.id);
  }
  return { cards, pages, snapshots, store };
}

async function refresh() {
  const { cards, snapshots, store } = await all();
  document.getElementById('cards').textContent = cards.length.toLocaleString();
  document.getElementById('pages').textContent = snapshots.length.toLocaleString();
  document.getElementById('store').textContent = store.size.toLocaleString();
}

document.getElementById('save').addEventListener('click', async () => {
  // 저장은 background.js 가 한다 — 팝업이 닫혀도 이름(RICKY-시세수집/RICKY-시세-….json)이 지켜진다.
  const btn = document.getElementById('save');
  btn.disabled = true;
  try {
    const r = await chrome.runtime.sendMessage({ type: 'save' });
    btn.textContent = r && r.ok
      ? `저장하고 비웠습니다 (카드 ${r.cards.toLocaleString()}개 · 스토어 상품 ${r.store.toLocaleString()}개)`
      : '저장 실패 — 비우지 않았습니다. 다시 눌러 주십시오';
  } finally {
    btn.disabled = false;
    refresh();
  }
});

document.getElementById('clear').addEventListener('click', async () => {
  if (!confirm('모은 카드를 모두 지웁니다. 저장하지 않은 것은 사라집니다. 계속하시겠습니까?')) return;
  await chrome.storage.local.clear();
  refresh();
});

refresh();
