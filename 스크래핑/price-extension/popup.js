const FOLDER = 'RICKY-시세수집';

async function all() {
  const items = await chrome.storage.local.get(null);
  const cards = [], pages = [], snapshots = [];
  for (const [k, v] of Object.entries(items)) {
    if (k.startsWith('c:')) cards.push(v);
    else if (k.startsWith('p:')) pages.push(v);
    else if (k.startsWith('h:')) snapshots.push(v);
  }
  return { cards, pages, snapshots };
}

async function refresh() {
  const { cards, snapshots } = await all();
  document.getElementById('cards').textContent = cards.length.toLocaleString();
  document.getElementById('pages').textContent = snapshots.length.toLocaleString();
}

document.getElementById('save').addEventListener('click', async () => {
  const { cards, pages, snapshots } = await all();
  const body = JSON.stringify({ kind: 'ricky-market-capture', version: 1, savedAt: new Date().toISOString(), pages, cards, snapshots });
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  // 다운로드 폴더 바로 아래가 아니라 한 폴더에 모은다 (운영자 요청 2026-12-15)
  chrome.downloads.download(
    { url, filename: `${FOLDER}/RICKY-시세-${stamp}.json`, saveAs: false, conflictAction: 'uniquify' },
    () => setTimeout(() => URL.revokeObjectURL(url), 10_000),
  );
});

document.getElementById('clear').addEventListener('click', async () => {
  if (!confirm('모은 카드를 모두 지웁니다. 저장하지 않은 것은 사라집니다. 계속하시겠습니까?')) return;
  await chrome.storage.local.clear();
  refresh();
});

refresh();
