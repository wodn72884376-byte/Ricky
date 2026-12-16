/**
 * 시세 가져오기 — 「RICKY 시세수집」 확장이 저장한 네이버 쇼핑 화면 → 정발가 · 경쟁가.
 *
 * 한 달에 한두 번 쓰는 도구다. 재고 감시(확장 「RICKY 재고수집」 · db:stock-load)와 따로 돈다.
 *
 * **평소에는 관리자 「시세」 화면(/admin/market)을 쓴다** — 검색 목록 · 불러오기 · 검토 · 반영이 한 화면이다.
 * 이 스크립트는 같은 해석 코드(src/lib/market)를 쓰는 예비 경로다(화면을 못 열 때, CSV 로 남기고 싶을 때).
 *
 *   1) npx tsx scripts/market-prices.mjs [캡처.json …]
 *        캡처를 읽어 우리 상품에 코드로 붙이고 검토표(CSV)를 만든다. DB 에 쓰지 않는다.
 *        파일을 안 주면 다운로드 폴더(와 그 안 `RICKY-시세수집`)의 최근 14일 `RICKY-시세-*.json` 을 전부 읽는다.
 *   2) 검토표를 엑셀로 열어 `반영` 칸을 고친다 (Y = 반영, 빈칸 = 버림).
 *   3) npx tsx scripts/market-prices.mjs --commit 검토표.csv
 *        Y 인 줄만 쓴다: 정발가 → products.kr_retail_krw, 경쟁가 → competitor_prices(확인됨).
 *   4) npm run db:stock-load -- --commit   판매가를 새 시세로 다시 계산한다.
 *
 * 네이버는 robots.txt 로 봇을 막는다. 이 도구는 페이지를 열지 않는다 — 사장님이 본 화면만 읽는다.
 */
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';
import { isMarketCapture, offersFromCaptures } from '../src/lib/market/naver-capture.ts';
import { buildIndex, matchByName, matchOffer, planCompetitors, planRetail } from '../src/lib/market/match.ts';
import { decodeCsv, parseCsv, reviewRows, toCsv, writesFromReview } from '../src/lib/market/review-csv.ts';

const args = process.argv.slice(2);
const COMMIT = args.includes('--commit');
const files = args.filter((a) => !a.startsWith('--'));
const won = (n) => (n === null || n === undefined ? '-' : `₩${Number(n).toLocaleString('ko-KR')}`);

await loadEnv();
const db = adminClient();


// ─────────────────────────────────────────────────────────────────────────────

async function findCaptures() {
  const found = [];
  const since = Date.now() - 14 * 86_400_000;
  let users = [];
  try {
    users = await readdir('/mnt/c/Users');
  } catch {
    /* 윈도우가 아니다 */
  }
  const dirs = [
    // 확장 1.4 부터 다운로드 폴더 안 한 폴더에 모은다. 그 전 파일은 다운로드 폴더 바로 아래에 있다.
    ...users.flatMap((u) => [`/mnt/c/Users/${u}/Downloads/RICKY-시세수집`, `/mnt/c/Users/${u}/Downloads`]),
    join(ROOT, '스크래핑/data/시세'),
  ];
  for (const dir of dirs) {
    let names = [];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const n of names) {
      if (!/^RICKY-시세-.*\.json$/.test(n)) continue;
      const p = join(dir, n);
      const s = await stat(p);
      if (s.mtimeMs >= since) found.push(p);
    }
  }
  return found.sort();
}

async function loadProducts() {
  const out = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await db
      .from('products')
      .select('id, slug, name, kr_retail_krw, shipping_krw, brands!inner(slug), product_variants(sku, price_krw)')
      .order('slug')
      .range(from, from + 499);
    if (error) dbUnreachable('상품 조회', error);
    out.push(...data);
    if (data.length < 500) break;
  }
  return out;
}

async function preview(paths) {
  if (!paths.length) paths = await findCaptures();
  if (!paths.length) {
    console.error('캡처 파일이 없습니다. 확장 팝업에서 「파일로 저장」을 누른 뒤 다시 실행해 주십시오.');
    console.error('  또는 파일을 직접 주십시오: npx tsx scripts/market-prices.mjs /mnt/c/Users/…/Downloads/RICKY-시세-….json');
    process.exit(1);
  }
  const captures = [];
  for (const p of paths) {
    const json = JSON.parse(await readFile(p, 'utf8'));
    if (!isMarketCapture(json)) {
      console.error(`건너뜀 — 시세수집 파일이 아닙니다: ${p}`);
      continue;
    }
    captures.push(json);
    console.log(`읽음  ${basename(p)}  카드 ${json.cards.length} · 페이지 ${json.snapshots?.length ?? json.pages.length}`);
  }

  const offers = offersFromCaptures(captures);
  const rows = await loadProducts();
  const products = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    brand: r.brands.slug,
    name: r.name,
    krRetailKrw: r.kr_retail_krw,
    skus: r.product_variants.map((v) => v.sku).filter(Boolean),
  }));
  const idx = buildIndex(products);

  const matched = [];
  let unmatched = 0;
  for (const offer of offers) {
    // 품번이 먼저다. 이름은 해외 판매처만 — 검토표에서 사람이 Y 를 친다.
    const match = matchOffer(offer, idx) ?? (offer.overseas && !offer.bundle ? matchByName(offer, idx) : null);
    if (match) matched.push({ offer, match });
    else unmatched++;
  }
  const retail = planRetail(matched);
  const competitors = planCompetitors(matched);

  console.log(`\n판매처 가격 ${offers.length}건 → 우리 상품에 붙은 것 ${matched.length}건 (코드 없음·못 붙임 ${unmatched}건)`);
  const byName = competitors.filter((c) => c.how.startsWith('이름')).length;
  console.log(`  상품 ${new Set(matched.map((m) => m.match.product.id)).size}개 · 정발가 후보 ${retail.length}개 · 해외 경쟁가 ${competitors.length}건 (이름으로 붙인 것 ${byName}건)`);

  if (competitors.length) {
    console.log('\n해외 경쟁가 — 상품별 가장 싼 합계 (판매가 상한에 쓰이는 값)');
    const seen = new Set();
    for (const c of competitors) {
      if (seen.has(c.product.id) || c.totalKrw === null) continue;
      seen.add(c.product.id);
      console.log(`  ${c.confident ? '자동' : '확인'}  ${c.product.slug}  ${won(c.totalKrw)}  ${c.offer.mall} · ${c.how}`);
    }
  }

  if (retail.length) {
    console.log('\n정발가 (국내 판매처 정가)');
    for (const r of retail) {
      const mark = r.proposedKrw === r.product.krRetailKrw ? '  같음' : r.confident ? '  변경' : '  확인 필요';
      console.log(`${mark}  ${r.product.slug}  ${won(r.product.krRetailKrw)} → ${won(r.proposedKrw)}  (${r.agree}/${r.sellers}곳)`);
    }
  }

  // 국내 할인 판매가가 우리 합계보다 싸면 알린다 — 경쟁가 상한에는 넣지 않는다(국내 재고 할인은 해외 판매처와 다른 시장이다).
  const ours = new Map(
    rows.map((r) => {
      const prices = r.product_variants.map((v) => v.price_krw).filter((n) => Number.isInteger(n) && n > 0);
      return [r.id, prices.length ? Math.min(...prices) + (r.shipping_krw ?? 0) : null];
    }),
  );
  const cheaper = matched.filter(({ offer, match }) => {
    const total = ours.get(match.product.id);
    return !offer.overseas && !offer.bundle && total && offer.priceKrw + (offer.shippingKrw ?? 0) < total;
  });
  if (cheaper.length) {
    console.log('\n국내 판매처가 우리 합계보다 싼 것 (참고 — 판매가에 자동 반영하지 않음)');
    for (const { offer, match } of cheaper.slice(0, 30)) {
      console.log(`  ${match.product.slug}  우리 ${won(ours.get(match.product.id))}  ·  ${offer.mall ?? '?'} ${won(offer.priceKrw + (offer.shippingKrw ?? 0))}`);
    }
    if (cheaper.length > 30) console.log(`  … 외 ${cheaper.length - 30}건`);
  }

  const review = reviewRows(retail, competitors);
  // 캡처 파일 옆에 둔다 — 사장님이 그 파일을 찾은 폴더다(보통 윈도우 다운로드).
  const outDir = dirname(paths[paths.length - 1]);
  const out = join(outDir, `RICKY-시세검토-${new Date().toISOString().slice(0, 10)}.csv`);
  await writeFile(out, toCsv(review));
  const yes = review.filter((r) => r.반영 === 'Y').length;
  console.log(`\n검토표  ${out}`);
  console.log(`  ${review.length}줄 중 ${yes}줄이 반영(Y)으로 미리 체크되어 있습니다. DB 에는 아직 쓰지 않았습니다.`);
  console.log(`  확인 후:  npx tsx scripts/market-prices.mjs --commit "${out}"`);
}

async function commit(path) {
  if (!path) {
    console.error('검토표를 주십시오: npx tsx scripts/market-prices.mjs --commit RICKY-시세검토-….csv');
    process.exit(1);
  }
  const { retail, competitors, skipped } = writesFromReview(parseCsv(decodeCsv(await readFile(path))));
  for (const s of skipped) console.log(`건너뜀  ${s}`);

  const slugs = [...new Set([...retail, ...competitors].map((w) => w.slug))];
  const { data, error } = await db.from('products').select('id, slug').in('slug', slugs.length ? slugs : ['-']);
  if (error) dbUnreachable('상품 조회', error);
  const idOf = new Map(data.map((p) => [p.slug, p.id]));
  for (const s of slugs) if (!idOf.has(s)) console.log(`건너뜀  ${s}: 그런 상품이 없습니다`);

  let n = 0;
  for (const w of retail) {
    const id = idOf.get(w.slug);
    if (!id) continue;
    const { error: e } = await db.from('products').update({ kr_retail_krw: w.krRetailKrw }).eq('id', id);
    if (e) dbUnreachable(`정발가 ${w.slug}`, e);
    n++;
  }
  console.log(`정발가  ${n}개 상품`);

  const rowsOut = competitors
    .filter((w) => idOf.has(w.slug))
    .map((w) => ({
      product_id: idOf.get(w.slug),
      mall: w.mall,
      title: w.title,
      url: w.url,
      price_krw: w.priceKrw,
      shipping_krw: w.shippingKrw,
      tax_included: w.taxIncluded,
      confirmed: true,
      source: 'naver_capture',
      checked_at: w.checkedAt,
    }));
  // 같은 판매처·주소가 한 파일에 두 번 있으면 upsert 가 거절한다 — 싼 쪽을 남긴다.
  const uniq = new Map();
  for (const r of rowsOut) {
    const k = `${r.product_id}|${r.mall}|${r.url}`;
    const prev = uniq.get(k);
    if (!prev || r.price_krw + r.shipping_krw < prev.price_krw + prev.shipping_krw) uniq.set(k, r);
  }
  if (uniq.size) {
    const { error: e } = await db.from('competitor_prices').upsert([...uniq.values()], { onConflict: 'product_id,mall,url' });
    if (e) {
      if (/competitor_prices/.test(e.message)) console.error('competitor_prices 표가 없습니다. 마이그레이션 20261215000027 을 먼저 적용해 주십시오.');
      dbUnreachable('경쟁가 저장', e);
    }
  }
  console.log(`경쟁가  ${uniq.size}건`);
  console.log('\n다음: npm run db:stock-load -- --commit   (판매가를 새 시세로 다시 계산)');
}

if (COMMIT) await commit(files[0]);
else await preview(files);
