/**
 * 등록된 스마트스토어 상품의 옵션 재고를 웹사이트 판정에 맞추는 수정용 엑셀을 만든다.
 *
 *   네이버에서 받은 파일 (상품 조회/수정 → 전체 선택 → 엑셀 일괄작업 → 다운로드, 스마트스토어상품_*.xlsx)
 *     + 옵션맵(다운로드/RICKY-스마트스토어/**\/*옵션맵.json, 등록 엑셀을 만들 때 나온 것)
 *     + DB 재고 (규칙 6: 공식몰 재고 있음 + 마지막 성공 확인이 판매 유효 기간 안)
 *     → 다운로드/RICKY-스마트스토어/재고동기화/RICKY-재고수정-<시각>.xlsx  (바뀐 상품만)
 *       + 같은 이름의 -시험1개.xlsx, -내역.csv
 *
 * 읽기만 한다 — DB 에 쓰지 않고, 네이버에는 사람이 올린다.
 * 옵션별 최종 금액은 바꾸지 않는다. 웹사이트와 금액이 다르면 내역에 적기만 한다
 * (상세페이지 이미지에 가격이 박혀 있어 같이 바꿔야 한다).
 *
 * 사용: npx tsx scripts/smartstore-stock.mjs [--file <받은파일.xlsx>] [--stock <옵션당 재고>] [--out <폴더>]
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();
const { planStock } = await import('../src/lib/smartstore/stock-sync.ts');

const DOWNLOADS = '/mnt/c/Users/kjw92/Downloads';
const STORE_DIR = join(DOWNLOADS, 'RICKY-스마트스토어');
const PY = join(ROOT, 'scripts', 'smartstore-stock-xlsx.py');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

const config = JSON.parse(await readFile(join(ROOT, 'scripts', 'smartstore-config.json'), 'utf8'));
const target = Number(arg('--stock') ?? config.stockPerOption);
const outDir = arg('--out') ?? join(STORE_DIR, '재고동기화');

const newest = async (dir, re) => {
  const names = (await readdir(dir)).filter((n) => re.test(n));
  const dated = await Promise.all(names.map(async (n) => ({ path: join(dir, n), at: (await stat(join(dir, n))).mtimeMs })));
  return dated.sort((a, b) => b.at - a.at)[0]?.path;
};
const file = arg('--file') ?? (await newest(DOWNLOADS, /^스마트스토어상품_.*\.xlsx$/));
if (!file) fail('네이버에서 받은 스마트스토어상품_*.xlsx 가 다운로드 폴더에 없습니다.');
const ageHours = (Date.now() - (await stat(file)).mtimeMs) / 3_600_000;

// ── 네이버 파일 ─────────────────────────────────────────────────────────────
const { head, rows } = JSON.parse(execFileSync('python3', ['-I', PY, 'read', file], { maxBuffer: 1 << 28, encoding: 'utf8' }));
const EXPECT = { A: '상품번호', B: '판매자 상품코드', F: '판매가', M: '재고수량', N: '옵션형태', P: '옵션번호', Q: '옵션값', R: '옵션가', S: '옵션 재고수량', T: '옵션 사용여부', AK: '배송비 템플릿코드', AO: '기본배송비' };
for (const [col, name] of Object.entries(EXPECT)) {
  if (head[col] !== name) fail(`양식이 바뀌었습니다: ${col}열이 「${name}」이 아니라 「${head[col] ?? '빈칸'}」입니다.`);
}

// ── 옵션맵: 오래된 것부터 읽어 새 것이 이긴다 ─────────────────────────────────
const maps = new Map();
const mapFiles = (await readdir(STORE_DIR, { recursive: true })).filter((n) => n.endsWith('옵션맵.json'));
mapFiles.sort((a, b) => (a.match(/\d{12}/)?.[0] ?? '').localeCompare(b.match(/\d{12}/)?.[0] ?? ''));
for (const n of mapFiles) {
  for (const [code, m] of Object.entries(JSON.parse(await readFile(join(STORE_DIR, n), 'utf8')))) {
    maps.set(code, { slug: m.slug, options: { ...maps.get(code)?.options, ...m.options } });
  }
}

// ── DB 재고 (smartstore-excel.mjs 와 같은 판정. 원가 열은 고르지 않는다) ────────
const db = adminClient();
const { data: windowRow, error: windowError } = await db.from('settings').select('value').eq('key', 'stock_sell_window').maybeSingle();
if (windowError) dbUnreachable('판매 유효 기간 조회', windowError);
const windowHours = Number(windowRow?.value?.hours) > 0 ? Number(windowRow.value.hours) : 48;
const sellSince = Date.now() - windowHours * 3_600_000;

const slugs = [...new Set(rows.map((r) => maps.get(r.B)?.slug).filter(Boolean))];
const products = [];
for (let i = 0; i < slugs.length; i += 100) {
  const { data, error } = await db.from('products').select('id, slug, name, status, shipping_krw').in('slug', slugs.slice(i, i + 100));
  if (error) dbUnreachable('상품 조회', error);
  products.push(...data);
}
const productBySlug = new Map(products.map((p) => [p.slug, p]));
const variants = new Map();
const fetchVariants = async (ids) => {
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('product_variants')
      .select('product_id, sku, price_krw, stock_type, supplier_listings(active, availability, last_success_at)')
      .in('product_id', ids)
      .eq('active', true)
      .order('sku')
      .range(from, from + 999);
    if (error) dbUnreachable('옵션 조회', error);
    for (const v of data) {
      const inStock = (v.supplier_listings ?? []).filter((l) => l.active && ['in_stock', 'low_stock'].includes(l.availability));
      const fresh = inStock.some((l) => l.last_success_at && new Date(l.last_success_at).getTime() > sellSince);
      const state = v.stock_type !== 'on_demand' ? '선매입' : fresh ? '판매' : inStock.length ? '확인 만료' : '품절';
      variants.set(v.sku, { product: v.product_id, price: v.price_krw, state });
    }
    if (data.length < 1000) break;
  }
};
const chunks = [];
for (let i = 0; i < products.length; i += 40) chunks.push(products.slice(i, i + 40).map((p) => p.id));
await Promise.all(chunks.map(fetchVariants));

// ── 계획 ───────────────────────────────────────────────────────────────────
const lines = (s) => String(s ?? '').split('\n');
const patches = {};
const report = [];
const count = { closed: 0, expired: 0, opened: 0, soldOut: 0, rebased: 0, price: 0, manual: 0, options: 0 };
const note = (row, slug, kind, option, detail) => report.push([row.A, slug, row.D, kind, option, detail]);

for (const row of rows) {
  const map = maps.get(row.B);
  const product = map && productBySlug.get(map.slug);
  const manual = (why) => {
    count.manual += 1;
    note(row, map?.slug ?? '', '직접 확인', '', why);
  };
  if (!product) {
    manual('우리 상품과 연결되지 않음 (옵션맵 또는 DB 에 없음)');
    continue;
  }
  const [idsL, labels, adds, stocks, used] = ['P', 'Q', 'R', 'S', 'T'].map((c) => lines(row[c]));
  if (row.N !== '조합형' || new Set([idsL, labels, adds, stocks, used].map((x) => x.length)).size !== 1) {
    manual('옵션 칸의 줄 수가 서로 다르거나 조합형이 아님');
    continue;
  }
  const unknown = labels.filter((l) => !map.options[l]);
  if (unknown.length) {
    manual(`우리 SKU 를 모르는 옵션: ${unknown.slice(0, 3).join(' · ')}`);
    continue;
  }
  const base = Number(row.F);
  const options = labels.map((label, i) => ({ id: idsL[i], label, addKrw: Number(adds[i]), stock: Number(stocks[i]), used: used[i] === 'Y' }));
  if (![base, ...options.flatMap((o) => [o.addKrw, o.stock])].every(Number.isInteger)) {
    manual('금액이나 재고가 숫자가 아님');
    continue;
  }
  count.options += options.length;
  const archived = product.status === 'archived';
  const stateOf = (label) => (archived ? '보관된 상품' : (variants.get(map.options[label])?.state ?? '웹사이트에 없는 옵션'));
  const plan = planStock(base, options, (label) => stateOf(label) === '판매', target);

  options.forEach((o) => {
    const price = variants.get(map.options[o.label])?.price;
    if (stateOf(o.label) === '판매' && price !== base + o.addKrw) {
      count.price += 1;
      note(row, map.slug, '금액 다름', o.label, `네이버 ${base + o.addKrw} / 웹사이트 ${price}`);
    }
  });
  if (!plan) {
    manual('0원 옵션이 모두 품절인데 판매가 기준을 옮길 수 없음 (옵션가 ±50% 제한)');
    continue;
  }
  if (!plan.changed) continue;
  for (const l of plan.closed) {
    if (stateOf(l) === '확인 만료') count.expired += 1;
    note(row, map.slug, '닫음', l, stateOf(l));
  }
  for (const l of plan.opened) note(row, map.slug, '엶', l, '재고 있음');
  count.closed += plan.closed.length;
  count.opened += plan.opened.length;
  if (plan.soldOut) {
    count.soldOut += 1;
    note(row, map.slug, '전체 품절', '', '올리면 네이버 판매상태가 품절로 바뀜');
  }
  if (plan.rebased) {
    count.rebased += 1;
    note(row, map.slug, '판매가 기준 이동', '', `${base} → ${plan.base} (옵션별 최종 금액은 그대로)`);
  }
  patches[row.A] = {
    F: plan.base,
    M: plan.options.reduce((a, o) => a + o.stock, 0),
    R: plan.options.map((o) => o.addKrw).join('\n'),
    S: plan.options.map((o) => o.stock).join('\n'),
    T: plan.options.map((o) => (o.used ? 'Y' : 'N')).join('\n'),
  };
  // 해외 출고지는 템플릿으로만 지정된다. 받은 파일에는 템플릿 코드가 비어 나오므로 등록 때 쓴 코드를 다시 적는다
  const template = config.shippingTemplate[row.AO];
  if (!row.AK && template) patches[row.A].AK = template;
  else if (!row.AK) note(row, map.slug, '직접 확인', '', `배송비 ${row.AO}원에 맞는 템플릿 코드가 설정에 없음 — 올린 뒤 출고지 확인`);
}

// ── 쓰기 ───────────────────────────────────────────────────────────────────
const ids = Object.keys(patches);
await mkdir(outDir, { recursive: true });
const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'America/Edmonton' }).replace(/\D/g, '').slice(0, 12);
const basePath = join(outDir, `RICKY-재고수정-${stamp}`);
const write = async (path, subset) => {
  const tmp = `${path}.patch.json`;
  await writeFile(tmp, JSON.stringify(subset));
  try {
    execFileSync('python3', ['-I', PY, 'write', file, tmp, path]);
  } finally {
    await rm(tmp, { force: true });
  }
};
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
if (ids.length) {
  await write(`${basePath}.xlsx`, patches);
  // 시험용: 옵션이 적고 닫거나 여는 것이 있는 상품 하나
  const trial = [...ids].sort((a, b) => lines(patches[a].S).length - lines(patches[b].S).length).find((id) => patches[id].M > 0) ?? ids[0];
  await write(`${basePath}-시험1개.xlsx`, { [trial]: patches[trial] });
}
await writeFile(
  `${basePath}-내역.csv`,
  `\uFEFF${[['상품번호', 'slug', '상품명', '구분', '옵션', '내용'], ...report].map((r) => r.map(csv).join(',')).join('\r\n')}\r\n`,
);

console.log(`받은 파일: ${file} (${ageHours.toFixed(1)}시간 전) · 상품 ${rows.length}개 · 옵션 ${count.options}개`);
if (ageHours > 3) console.log('  ! 받은 지 오래됐습니다. 그사이 네이버에서 바꾼 내용이 되돌아갈 수 있으니 새로 받아 주십시오.');
console.log(`수정할 상품 ${ids.length}개 — 닫을 옵션 ${count.closed}개(그중 ${windowHours}시간 확인 만료 ${count.expired}개), 열 옵션 ${count.opened}개`);
console.log(`전체 품절 상품 ${count.soldOut}개 · 판매가 기준 이동 ${count.rebased}개 · 금액이 다른 옵션 ${count.price}개 · 직접 확인 ${count.manual}개`);
console.log(ids.length ? `만든 파일: ${basePath}.xlsx` : '바뀐 재고가 없어 엑셀을 만들지 않았습니다.');
