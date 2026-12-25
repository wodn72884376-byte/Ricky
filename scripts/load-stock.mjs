/**
 * 수집 결과를 Supabase에 적재한다.
 *
 *   스크래핑/data/연동-*.json  →  supplier_listings (현재 상태)  +  stock_checks (관측 로그)
 *
 * 사용:
 *   npm run db:stock-load            무엇이 바뀌는지만 보여준다 (기본)
 *   npm run db:stock-load -- --commit  실제로 쓴다
 *
 * **기본이 미리보기다.** 운영 DB에 쓰는 건 되돌리기 어렵다.
 *
 * ## 이번 회차에 안 담긴 variant는 건드리지 않는다
 * 수집이 실패했거나(차단·마크업 변경) 이번 조회 대상이 아니었을 뿐인데 품절로 적으면
 * 멀쩡한 상품이 판매 중지된다 (PROJECT.md §6.3 5번). 아무것도 안 하면 그 행의
 * `last_success_at`이 저절로 낡아 신선도 게이트가 닫는다 —
 * 판매를 막는 쪽으로 저절로 기우는 것이 옳은 방향이다.
 *
 * 예외 — **수집은 성공했는데 답이 "없다"인 행**은 정리한다(src/lib/db/stock-retire.ts).
 * 읽은 페이지에서 사라진 색상·사이즈는 단종, 아무도 수집하지 않는 주소는 끈다.
 *
 * ## service_role을 쓴다
 * RLS를 우회한다. CLAUDE.md에서 허용한 "크롤러 워커" 경로다.
 * 이 스크립트는 서버에서만 돌리고, 키를 로그에 남기지 않는다.
 */
import { createClient } from '@supabase/supabase-js';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mergePayloads, toLoadInput } from '../src/lib/db/stock-load.ts';
import { canonicalSize, listingRows } from '../src/lib/db/seed-rows.ts';
import { latestReportTag, reportsToPrune, summarizeReport } from '../src/lib/db/stock-report.ts';
import { COMPETITOR_MAX_AGE_DAYS, competitorTotalKrw, holdUnpriced, latestObserved, planPriceSync } from '../src/lib/db/price-sync.ts';
import { planListingCleanup } from '../src/lib/db/stock-retire.ts';
import { colourCandidates, colourKey, goneColourListings } from '../src/lib/db/colour-sync.ts';

// 프로젝트 경로에 한글이 포함되므로 URL.pathname 대신 fileURLToPath를 쓴다
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA = join(ROOT, '스크래핑/data');

const COMMIT = process.argv.includes('--commit');

/*
 * .env 를 직접 읽는다. Next.js 는 알아서 읽어 주지만 스크립트는 아니고,
 * 이것 하나 때문에 dotenv 를 의존성에 넣을 이유는 없다.
 * 이미 들어 있는 환경변수를 덮지 않는다 — CI 나 셸에서 준 값이 우선이다.
 */
async function loadEnv() {
  for (const name of ['.env', '.env.local']) {
    let text;
    try {
      text = await readFile(join(ROOT, name), 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/i);
      if (!m) continue;
      const key = m[1];
      if (process.env[key] !== undefined) continue;
      process.env[key] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
}
await loadEnv();

function requireEnv(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`환경변수 ${name} 이 없다. .env 에 넣어라.`);
    process.exit(1);
  }
  return v;
}

// ── 수집 파일 읽기 ───────────────────────────────────────────────
const files = (await readdir(DATA)).filter((f) => f.startsWith('연동-') && f.endsWith('.json')).sort();
if (files.length === 0) {
  console.error(`${DATA} 에 연동-*.json 이 없다. 먼저 스크래핑에서 npm run stock:all 을 돌려라.`);
  process.exit(1);
}

/*
 * 낡은 회차는 읽지 않는다.
 *
 * mergePayloads 는 같은 키의 최신 값을 남기지만, **옛 파일에만 있는 키는 영원히
 * 남는다** — 색상 표기를 고치거나 상품이 단종되면 그 죽은 행이 계속 따라온다
 * (실측: 파일 19개에서 342행이 그랬다). 어차피 신선도 게이트(기본 6h)를 넘긴
 * 관측은 판매 근거가 되지 못하므로, 그보다 넉넉한 창만 본다.
 */
const MAX_AGE_H = Number(process.env.STOCK_LOAD_MAX_AGE_HOURS ?? 24);
const cutoff = Date.now() - MAX_AGE_H * 3600_000;

const payloads = [];
let skipped = 0;
for (const f of files) {
  const payload = JSON.parse(await readFile(join(DATA, f), 'utf8'));
  const at = Date.parse(payload?.meta?.generatedAt ?? '');
  if (Number.isFinite(at) && at < cutoff) { skipped += 1; continue; }
  payloads.push(payload);
}
if (skipped > 0) console.log(`${MAX_AGE_H}시간이 지난 회차 ${skipped}개는 건너뛴다`);
if (payloads.length === 0) {
  console.error(`최근 ${MAX_AGE_H}시간 안에 수집한 회차가 없다. 먼저 npm run stock:all 을 돌려라.`);
  process.exit(1);
}

const variants = mergePayloads(payloads);

// 공식몰이 404 를 돌려준 주소 → 가장 최근 그 시각. 옛 연동 파일엔 goneUrls 가 없다
const goneUrls = new Map();
for (const p of payloads) {
  for (const g of p.goneUrls ?? []) {
    if (!goneUrls.has(g.url) || g.checkedAt > goneUrls.get(g.url)) goneUrls.set(g.url, g.checkedAt);
  }
}
// 페이지는 열렸는데 옵션을 하나도 못 읽은 주소 → 가장 최근 그 시각 (2026-12-16, stock-retire.ts)
const unreadableUrls = new Map();
for (const p of payloads) {
  for (const g of p.unreadableUrls ?? []) {
    if (!unreadableUrls.has(g.url) || g.checkedAt > unreadableUrls.get(g.url)) unreadableUrls.set(g.url, g.checkedAt);
  }
}
const { linked } = toLoadInput(variants);
const rows = listingRows(linked);

console.log(`수집 파일 ${files.length}개 → variant ${variants.length}건 → 적재 후보 ${rows.length}행`);

/*
 * DB 없이도 알 수 있는 건 먼저 보여준다.
 * Supabase 를 아직 안 만들었어도 "무엇이 올라갈지"는 확인할 수 있어야 한다.
 */
const byAvail = {};
const byBrand = {};
for (const r of rows) {
  byAvail[r.availability] = (byAvail[r.availability] ?? 0) + 1;
  byBrand[r.brand_slug] = (byBrand[r.brand_slug] ?? 0) + 1;
}
console.log('  재고 상태:', byAvail);
console.log('  브랜드   :', byBrand);
console.log();

// ── DB ───────────────────────────────────────────────────────────
const db = createClient(
  requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
  requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
  { auth: { persistSession: false } },
);

/**
 * DB 에 닿지 못한 이유를 분명히 말한다.
 * "fetch failed" 만 던지면 키가 틀린 건지 프로젝트가 없는 건지 알 수 없다.
 */
function dbUnreachable(what, err) {
  console.error(`${what}: ${err.message}`);
  console.error(`  URL ${process.env.NEXT_PUBLIC_SUPABASE_URL}`);
  console.error('  Supabase 프로젝트를 만들고 .env 에 실제 키를 넣어야 한다.');
  console.error('  마이그레이션 검증만 하려면 npm run db:stock-check (PGlite, 프로젝트 불필요)');
  // 미리보기 단계에서는 여기까지가 정상 종료다 — 위에서 이미 쓸 내용을 보여줬다.
  process.exit(COMMIT ? 1 : 0);
}

const { data: brands, error: brandErr } = await db.from('brands').select('id, slug');
if (brandErr) dbUnreachable('브랜드를 읽지 못했다', brandErr);
const brandId = new Map(brands.map((b) => [b.slug, b.id]));

/*
 * 재고 리포트도 올린다 — 관리자 화면(/admin/monitoring/report)이 읽는다.
 * 리포트 파일은 이 PC 에만 있고 배포된 관리자 화면은 그 디스크를 못 읽는다.
 *
 * 실패해도 재고 적재는 계속한다. 리포트는 보기용이고, 재고는 판매 게이트다 —
 * 보기용 때문에 판매 게이트가 낡으면 안 된다.
 */
await uploadReport();

async function uploadReport() {
  const tag = latestReportTag(await readdir(DATA));
  if (!tag) {
    console.log('올릴 재고 리포트가 없다 (재고-*.json + .html 한 쌍)');
    return;
  }
  const snap = JSON.parse(await readFile(join(DATA, `재고-${tag}.json`), 'utf8'));
  const html = await readFile(join(DATA, `재고-${tag}.html`), 'utf8');
  const summary = summarizeReport(snap);
  console.log(
    `재고 리포트 ${tag}: 상품 ${summary.products} · 실패 ${summary.failed} · 칸 ${summary.cells} · 변화 ${summary.events}` +
      (summary.alerts.length ? ` · 경고 ${summary.alerts.length}` : ''),
  );
  if (!COMMIT) return;

  const { error } = await db.from('stock_reports').upsert(
    { tag, generated_at: snap.meta.startedAt, summary, html },
    { onConflict: 'tag' },
  );
  if (error) {
    console.error(`  재고 리포트를 올리지 못했다: ${error.message}`);
    if (/stock_reports/.test(error.message)) {
      console.error('  마이그레이션 20261008000018_stock_reports.sql 을 아직 적용하지 않았을 수 있다.');
    }
    return;
  }
  const { data: all } = await db.from('stock_reports').select('tag');
  const old = reportsToPrune((all ?? []).map((r) => r.tag));
  if (old.length > 0) {
    const { error: delErr } = await db.from('stock_reports').delete().in('tag', old);
    if (delErr) console.error(`  지난 리포트 정리 실패: ${delErr.message}`);
  }
  console.log(`  관리자 화면에 올림${old.length ? ` (지난 회차 ${old.length}개 정리)` : ''}`);
}

/*
 * PostgREST 는 한 응답을 1000행에서 자른다 — 조용히. variant 가 1058개가 되자
 * 58개가 목록에 없어 그 재고가 "DB 에 없는 옵션"으로 버려졌다(실측).
 * 끝까지 읽는다.
 */
const dbVariants = [];
let varErr = null;
for (let from = 0; ; from += 1000) {
  const { data, error } = await db
    .from('product_variants')
    .select('id, sku, size, color, active, stock_type, cost_cad_cents, price_krw, products!inner(id, slug, brand_id, category, price_manual, shipping_krw, kr_retail_krw, brands(slug))')
    .range(from, from + 999);
  if (error) { varErr = error; break; }
  dbVariants.push(...data);
  if (data.length < 1000) break;
}
if (varErr) dbUnreachable('variant 를 읽지 못했다', varErr);
console.log(`DB variant ${dbVariants.length}개 읽음`);
const variantId = new Map(
  dbVariants.map((v) => [`${v.products.slug}|${v.color}|${canonicalSize(v.size)}`, v.id]),
);
const dbVariantById = new Map(dbVariants.map((v) => [v.id, v]));
/*
 * 공식몰이 괄호 없이 적는 사이즈. 실측(2026-12-15 랄프로렌 아동): 페이지는 `S·M·L·XL` 만 보여 주고
 * DB 옵션은 공식 사이즈 표대로 `S (8)`·`M (10/12)` 이라 145행이 '못 붙음'이었다.
 * 정확히 맞는 옵션이 없을 때만, 괄호를 뗀 값이 그 상품·색상 안에서 **하나뿐일** 때 붙인다.
 * 둘 이상이면(어느 쪽인지 모른다) 붙이지 않는다.
 */
const bareSize = (s) => s.replace(/\s*\([^)]*\)\s*$/, '').trim();
const looseVariantId = new Map();
for (const v of dbVariants) {
  const size = canonicalSize(v.size);
  const bare = bareSize(size);
  if (bare === size) continue;
  const key = `${v.products.slug}|${v.color}|${bare}`;
  looseVariantId.set(key, looseVariantId.has(key) ? null : v.id);
}

// ── 적재 ─────────────────────────────────────────────────────────
const listings = [];
const missing = [];

for (const r of rows) {
  // listingRows 가 이미 canonicalSize 를 태웠다. 여기서 또 하지 않는다.
  const exact = variantId.get(`${r.product_slug}|${r.color}|${r.size}`);
  const loose = looseVariantId.get(`${r.product_slug}|${r.color}|${r.size}`);
  // `S` 를 끄고 `S (7-8)` 만 파는 상품 — 꺼진 옵션에 재고를 붙이면 파는 옵션은 영영 '확인 안 됨'이다
  const retired = exact && !dbVariantById.get(exact)?.active && dbVariantById.get(loose)?.active;
  const id = (retired ? loose : exact ?? loose) ?? null;
  if (!id) {
    missing.push(`${r.product_slug} | ${r.color} | ${r.size}`);
    continue;
  }
  /*
   * 브랜드는 그 옵션이 속한 **DB 상품의 브랜드**를 쓴다. 수집기의 브랜드 키는 DB slug 와
   * 다를 수 있다 — 실측(2026-10-09): 수집기 `canadagoose` ↔ DB `canada-goose` 라서
   * 캐나다구스 재고 360행이 "브랜드 없음"으로 통째로 버려지고 있었다.
   */
  const bid = dbVariantById.get(id)?.products?.brand_id ?? brandId.get(r.brand_slug);
  if (!bid) {
    missing.push(`${r.product_slug} | 브랜드 ${r.brand_slug} 없음`);
    continue;
  }
  listings.push({
    variant_id: id,
    brand_id: bid,
    product_url: r.product_url,
    availability: r.availability,
    current_price_cad_cents: r.current_price_cad_cents,
    on_sale: r.on_sale,
    list_price_cad_cents: r.list_price_cad_cents ?? null,
    last_checked_at: r.last_checked_at,
    last_success_at: r.last_success_at,
    active: true,
  });
}

console.log(`variant 대조: 붙음 ${listings.length}행 · 못 붙음 ${missing.length}행`);
for (const m of missing.slice(0, 8)) console.log(`    못 붙음: ${m}`);
if (missing.length > 8) console.log(`    … 외 ${missing.length - 8}행`);

/*
 * DB 에 더 최근 관측이 있으면 덮지 않는다 (2026-12-20).
 * 수집하는 컴퓨터가 둘(PC·노트북)이 되면서 각자 **자기 파일의 24시간 창**을 매 회차 다시 적재한다.
 * 그대로 두면 한쪽의 몇 시간 묵은 '재고 있음'이 다른 쪽이 방금 본 '품절'을 덮고, 다음 회차에
 * 다시 뒤집힌다. 시각이 같거나 더 새로운 관측만 쓴다 — 한 대로 돌 때는 아무것도 바뀌지 않는다.
 */
{
  const dbChecked = new Map();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('supplier_listings')
      .select('variant_id, product_url, last_checked_at')
      .not('last_checked_at', 'is', null)
      .order('id')
      .range(from, from + 999);
    if (error) dbUnreachable('기존 확인 시각을 읽지 못했다', error);
    for (const r of data) dbChecked.set(`${r.variant_id}|${r.product_url}`, Date.parse(r.last_checked_at));
    if (data.length < 1000) break;
  }
  const before = listings.length;
  const kept = listings.filter((l) => {
    const known = dbChecked.get(`${l.variant_id}|${l.product_url}`);
    return known === undefined || !(Date.parse(l.last_checked_at) < known);
  });
  listings.splice(0, listings.length, ...kept);
  if (listings.length < before) {
    console.log(`  DB 에 더 최근 관측이 있어 건너뜀 ${before - listings.length}행 (다른 컴퓨터가 먼저 읽음) — 판매가·재고 모두 쓰지 않는다`);
  }
}

/*
 * 공식몰 가격으로 판매가를 정한다 (src/lib/db/price-sync.ts · src/lib/pricing computeStorePrice).
 * 2026-11-16 운영자 결정: 전 상품 같은 공식 — 환율 1,000원 고정, GST 환급, 수수료 6.63%(2026-12-15),
 * 순마진은 브랜드마다(STORE_PRICING). 원가가 그대로여도 옛 공식의 판매가면 새 공식으로 옮긴다.
 * 2026-10-09 사장님 결정: "재고수집은 가격과 색상별 재고를 업데이트하는 것" — PROJECT.md §6.6.
 */
/*
 * 모든 브랜드가 정발가·경쟁가를 넘지 않게 내려간다 (src/lib/pricing computeStorePrice 시세 상한, 2026-12-16).
 * 경쟁가는 사람이 같은 상품이라고 확인했고(confirmed), 30일 안에 본 것만, 관부가세 포함가가 아닌
 * 것만 쓴다 — 포함가는 우리(관부가세 별도)와 그대로 비교할 수 없다.
 */
const competitorTotal = new Map();
{
  const since = new Date(Date.now() - COMPETITOR_MAX_AGE_DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from('competitor_prices')
    .select('product_id, price_krw, shipping_krw, tax_included, confirmed, checked_at')
    .eq('confirmed', true)
    .gte('checked_at', since);
  if (error) {
    console.log(`경쟁가를 읽지 못했다 — 정발가만으로 정한다 (${error.message})`);
  } else {
    const byProduct = new Map();
    for (const c of data) byProduct.set(c.product_id, [...(byProduct.get(c.product_id) ?? []), c]);
    for (const [pid, rows] of byProduct) {
      const t = competitorTotalKrw(rows);
      if (t != null) competitorTotal.set(pid, t);
    }
    console.log(`경쟁가: 확인된 ${COMPETITOR_MAX_AGE_DAYS}일 이내 ${competitorTotal.size}개 상품`);
  }
}

const observed = latestObserved(listings);
/*
 * 배송비는 상품 단위로 바뀌는데 판매가는 옵션 단위다. 이번에 읽힌 옵션만 옮기면 안 읽힌 옵션은
 * 옛 판매가 + 새 배송비가 된다(2026-12-24 배송비표 변경 때 아톰 후디 단종 색상이 39,000원 비싸게 남았다).
 * 그래서 읽힌 상품의 나머지 옵션도 지금 원가 그대로 다시 계산한다.
 */
const readProducts = new Set([...observed.keys()].map((id) => dbVariantById.get(id)?.products?.id).filter(Boolean));
const siblings = dbVariants
  .filter((v) => v.active && v.cost_cad_cents != null && !observed.has(v.id) && readProducts.has(v.products.id))
  .map((v) => ({ variant_id: v.id, product_url: '', current_price_cad_cents: v.cost_cad_cents }));
const { changes: priceChanges, skipped: priceSkipped, shipping: shippingChanges } = planPriceSync(
  [...observed.values(), ...siblings].map((l) => {
    const v = dbVariantById.get(l.variant_id);
    return {
      variantId: l.variant_id,
      listingId: l.product_url, // 적재 뒤 실제 listing id 로 바꾼다
      stockType: v?.stock_type ?? 'on_demand',
      category: v?.products?.category ?? null,
      brandSlug: v?.products?.brands?.slug ?? null,
      costCadCents: v?.cost_cad_cents ?? null,
      priceKrw: v?.price_krw ?? null,
      observedCadCents: l.current_price_cad_cents,
      // 공식몰 세일은 반영하지 않는다 — 세일 중이면 정가로 계산한다 (2026-12-14)
      onSale: l.on_sale === true,
      listCadCents: l.list_price_cad_cents,
      priceManual: v?.products?.price_manual === true,
      productId: v?.products?.id,
      productShippingKrw: v?.products?.shipping_krw ?? null,
      anchors: {
        krRetailKrw: v?.products?.kr_retail_krw ?? null,
        competitorTotalKrw: competitorTotal.get(v?.products?.id) ?? null,
        productSlug: v?.products?.slug ?? null,
      },
    };
  }),
);
console.log(`판매가 연동: 바뀔 옵션 ${priceChanges.length}개${priceSkipped.length ? ` · 기준 없음 ${priceSkipped.length}개` : ''}`);
for (const c of priceChanges.slice(0, 10)) {
  const v = dbVariantById.get(c.variantId);
  console.log(
    `    ${v?.products?.slug ?? c.variantId} ${v?.color ?? ''} ${v?.size ?? ''}: ` +
      `CA$${c.before.cost_cad_cents == null ? '—' : c.before.cost_cad_cents / 100} → CA$${c.after.cost_cad_cents / 100} · ` +
      `₩${c.before.price_krw == null ? '—' : c.before.price_krw.toLocaleString('ko-KR')} → ₩${c.after.price_krw.toLocaleString('ko-KR')}`,
  );
}
if (priceChanges.length > 10) console.log(`    … 외 ${priceChanges.length - 10}개`);
{
  const slugOf = new Map(dbVariants.map((v) => [v.products.id, v.products.slug]));
  console.log(`배송비 연동: 바뀔 상품 ${shippingChanges.length}개`);
  for (const c of shippingChanges.slice(0, 10))
    console.log(`    ${slugOf.get(c.productId) ?? c.productId}: ₩${c.before == null ? '—' : c.before.toLocaleString('ko-KR')} → ₩${c.after.toLocaleString('ko-KR')}`);
  if (shippingChanges.length > 10) console.log(`    … 외 ${shippingChanges.length - 10}개`);
}

/*
 * 고칠 길이 없는 리스팅 정리 (src/lib/db/stock-retire.ts, 2026-11-10).
 * 읽은 페이지에서 사라진 색상·사이즈는 단종으로, 아무도 수집하지 않는 주소는 끈다.
 * 수집은 됐는데 옵션과 안 맞은 주소(수집기가 못 읽은 것)는 건드리지 않는다.
 */
const activeListings = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db
    .from('supplier_listings')
    .select('id, variant_id, product_url, last_success_at, availability, product_variants!inner(color)')
    .eq('active', true)
    .range(from, from + 999);
  if (error) dbUnreachable('리스팅을 읽지 못했다', error);
  activeListings.push(...data);
  if (data.length < 1000) break;
}
const cleanup = planListingCleanup({
  active: activeListings.map((l) => ({
    id: l.id,
    variant_id: l.variant_id,
    product_url: l.product_url,
    last_success_at: l.last_success_at,
    color: l.product_variants.color,
    availability: l.availability,
  })),
  observed: listings,
  collectedUrls: new Set(variants.map((v) => v.supplierUrl).filter(Boolean)),
  now: new Date(),
  gone: goneUrls,
  unreadable: unreadableUrls,
});
/*
 * 공식몰 페이지에서 빠진 색상 (src/lib/db/colour-sync.ts, 2026-12-22).
 * 위 정리는 그 페이지의 다른 우리 색상이 이번에 읽혔을 때만 '빠짐' 을 안다. 우리 색상이 하나도
 * 안 남은 페이지는 '수집기가 못 읽은 것' 으로 남겨 뒀다 — 실측: 폴로 Sweater Jacket 은
 * Dark Granite Heather 가 빠지고 Hunter Navy 만 남았는데 4일째 12-18 의 '재고 있음' 이었다.
 * 수집기가 회차마다 싣는 colourChanges.missing 을 모아, 48시간·3회 넘게 안 보인 것만 단종으로 적는다.
 */
{
  const planned = new Set([...cleanup.discontinue, ...cleanup.deactivate, ...cleanup.unconfirm].map((x) => x.id));
  const missing = payloads.flatMap((p) => p.colourChanges?.missing ?? []).map((m) => ({ slug: m.slug, color: m.color, url: m.url, readAt: m.readAt }));
  const gone = goneColourListings({
    active: activeListings.flatMap((l) => {
      const slug = dbVariantById.get(l.variant_id)?.products?.slug;
      return slug ? [{ id: l.id, slug, color: l.product_variants.color, product_url: l.product_url, last_success_at: l.last_success_at, availability: l.availability }] : [];
    }),
    missing,
    now: new Date(),
  }).filter((g) => !planned.has(g.id));
  for (const g of gone) cleanup.discontinue.push({ id: g.id, at: g.at, why: 'colour' });
  if (gone.length > 0) console.log(`  공식몰에서 빠진 색상(48시간·3회 넘게 안 보임) ${gone.length}행 → 단종`);
}

/*
 * 새 색상 후보 (20261222000034). 카탈로그에 넣지 않고 관리자 화면 「새 색상 후보」 에 적는다.
 * 같은 상품·색상은 마지막에 본 값으로 갱신하고 status(사람이 고른 것)는 건드리지 않는다.
 */
const productRows = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from('products').select('id, slug, status').range(from, from + 999);
  if (error) dbUnreachable('상품을 읽지 못했다', error);
  productRows.push(...data);
  if (data.length < 1000) break;
}
const coloursOf = new Map();
for (const v of dbVariants) coloursOf.set(v.products.id, [...(coloursOf.get(v.products.id) ?? []), v.color]);
const candidateProducts = productRows.map((p) => ({ id: p.id, slug: p.slug, status: p.status, colours: coloursOf.get(p.id) ?? [] }));
const candidates = colourCandidates(payloads.flatMap((p) => p.colourChanges?.fresh ?? []), candidateProducts);
console.log(`새 색상 후보 ${candidates.length}건 (상품 ${new Set(candidates.map((c) => c.product_id)).size}개) — 관리자 「새 색상 후보」`);

{
  const count = (xs, why) => xs.filter((x) => x.why === why).length;
  const urlOf = new Map(activeListings.map((l) => [l.id, l.product_url]));
  console.log(
    `리스팅 정리: 단종 ${cleanup.discontinue.length}행 (색상 ${count(cleanup.discontinue, 'colour')} · 사이즈 ${count(cleanup.discontinue, 'size')} · 페이지 없음(404) ${count(cleanup.discontinue, 'gone')})` +
      ` · 끔 ${cleanup.deactivate.length}행 (다른 주소로 옮김 ${count(cleanup.deactivate, 'superseded')} · 수집 안 함 ${count(cleanup.deactivate, 'abandoned')})` +
      ` · 미확인 ${cleanup.unconfirm.length}행 (옵션 못 읽음)`,
  );
  const perUrl = new Map();
  for (const x of [...cleanup.discontinue.map((d) => ({ ...d, kind: '단종' })), ...cleanup.deactivate.map((d) => ({ ...d, kind: '끔' })), ...cleanup.unconfirm.map((d) => ({ ...d, kind: '미확인' }))]) {
    const k = `${x.kind} ${urlOf.get(x.id)}`;
    perUrl.set(k, (perUrl.get(k) ?? 0) + 1);
  }
  for (const [k, n] of perUrl) console.log(`    ${k} (${n})`);
}

if (!COMMIT) {
  console.log('\n미리보기다. 실제로 쓰려면 --commit 을 붙여라.');
  process.exit(0);
}

/*
 * 같은 (variant, 주소) 가 한 배치에 두 번 들어가면 Postgres 가 거부한다 —
 * `ON CONFLICT DO UPDATE command cannot affect row a second time`.
 * 회차를 여러 개 읽으면 실제로 그렇게 된다(실측: 파일 19개). 최근 관측만 남긴다.
 */
const byKey = new Map();
for (const l of listings) {
  const k = `${l.variant_id}|${l.product_url}`;
  const prev = byKey.get(k);
  if (!prev || (l.last_checked_at ?? '') > (prev.last_checked_at ?? '')) byKey.set(k, l);
}
const deduped = [...byKey.values()];
if (deduped.length < listings.length) {
  console.log(`  같은 (variant, 주소) 중복 ${listings.length - deduped.length}행 → 최근 것만 남김`);
}

// ── 판매가 연동 ──────────────────────────────────────────────────
/*
 * **판매가 → 배송비 → 재고 순서로 쓴다** (2026-12-24). 재고를 먼저 쓰면 단종됐다가 돌아온 색상이
 * 판매가를 고치기 전까지 옛 가격으로 열리고, 그 사이 오류로 멈추면 다음 회차까지 그대로 팔린다.
 * 판매가·배송비를 못 쓴 옵션은 `unpriced` 에 모아 재고를 '모름' 으로 적는다(holdUnpriced).
 *
 * 같은 (원가, 판매가) 로 가는 옵션은 한 번에 고친다 — 한 상품의 사이즈들이 대개 그렇다.
 */
const unpriced = new Set();
const pricedChanges = [];
if (priceChanges.length > 0) {
  const groups = new Map();
  for (const c of priceChanges) {
    const k = `${c.after.cost_cad_cents}|${c.after.price_krw}`;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  // 100개씩 — id 가 많으면 요청 URL 이 길어져 실패한다(아래 관측 로그와 같은 이유). 실패하면 판매가 닫힌다
  const batches = [...groups.values()].flatMap((g) =>
    Array.from({ length: Math.ceil(g.length / 100) }, (_, i) => g.slice(i * 100, (i + 1) * 100)),
  );
  for (const cs of batches) {
    const { error } = await db
      .from('product_variants')
      .update({ cost_cad_cents: cs[0].after.cost_cad_cents, price_krw: cs[0].after.price_krw })
      .in('id', cs.map((c) => c.variantId));
    if (error) {
      for (const c of cs) unpriced.add(c.variantId);
      console.error(`  판매가 갱신 실패: ${error.message}`);
      continue;
    }
    pricedChanges.push(...cs);
  }
  console.log(`판매가 ${pricedChanges.length}개 옵션 갱신${unpriced.size ? ` · 실패 ${unpriced.size}` : ''}`);
}
// ── 배송비 연동 ──────────────────────────────────────────────────
// 판매가와 같은 공식이 정한 배송비. 스마트스토어 배송비도 따로 바꿔야 한다.
if (shippingChanges.length > 0) {
  const groups = new Map();
  for (const c of shippingChanges) groups.set(c.after, [...(groups.get(c.after) ?? []), c.productId]);
  let done = 0;
  for (const [after, ids] of groups) {
    const { error } = await db.from('products').update({ shipping_krw: after }).in('id', ids);
    if (error) {
      // 판매가와 한 쌍이다 — 새 판매가 + 옛 배송비로 팔지 않는다
      for (const v of dbVariants) if (ids.includes(v.products.id)) unpriced.add(v.id);
      console.error(`  배송비 갱신 실패: ${error.message}`);
    } else done += ids.length;
  }
  console.log(`배송비 ${done}개 상품 갱신 — 스마트스토어 배송비도 바꿔야 한다`);
}

/*
 * 결제는 스마트스토어에서도 하므로 거기 가격은 따로 바꿔야 한다. 그래서 변동마다
 * 확인 대기(needs_review) 이벤트를 남긴다 — /admin/monitoring/events?review=1 에 쌓인다.
 * 리스팅 id 가 있어야 적을 수 있어 재고를 쓴 뒤에 부른다. 재고 쓰기가 실패하면 이미 있던 id 로라도 남긴다 —
 * 판매가는 이미 바뀌었고, 다음 회차에는 바뀐 것이 없어 다시 알려 주지 않는다.
 */
async function recordPriceEvents(rowsWithId) {
  const listingIdOf = new Map(rowsWithId.map((w) => [`${w.variant_id}|${w.product_url}`, w.id]));
  const events = pricedChanges.flatMap((c) => {
    const listingId = listingIdOf.get(`${c.variantId}|${c.listingId}`);
    return listingId
      ? [{
          listing_id: listingId,
          type: c.type,
          before: c.before,
          after: c.after,
          action_taken: '판매가를 자동 조정했습니다. 스마트스토어 가격도 바꿔 주십시오.',
          needs_review: true,
        }]
      : [];
  });
  if (events.length === 0) return;
  const { error } = await db.from('listing_events').insert(events);
  if (error) console.error(`  가격 변동 기록 실패: ${error.message}`);
  else console.log(`스마트스토어 가격 확인 대기 ${events.length}건`);
}

const toWrite = holdUnpriced(deduped, unpriced);
const heldCount = toWrite.filter((l, i) => l !== deduped[i]).length;
if (heldCount > 0) console.log(`  판매가를 못 쓴 ${heldCount}행은 이번 회차에 팔지 않는다 — 다음 회차에 다시 쓴다`);

const { data: written, error: upsertErr } = await db
  .from('supplier_listings')
  .upsert(toWrite, { onConflict: 'variant_id,product_url' })
  .select('id, variant_id, product_url, availability, current_price_cad_cents, on_sale, last_checked_at');
if (upsertErr) {
  console.error('supplier_listings 적재 실패:', upsertErr.message);
  await recordPriceEvents(activeListings);
  process.exit(1);
}
console.log(`supplier_listings ${written.length}행 적재`);
await recordPriceEvents(written);

/*
 * 관측 로그를 남긴다. supplier_listings 는 현재 상태만 들고 있어서,
 * "언제부터 품절이었나" 같은 건 여기서만 답할 수 있다.
 * 같은 회차를 두 번 돌려도 로그가 겹치지 않게 (listing_id, checked_at) 로 거른다.
 */
/*
 * id 를 한 번에 다 넣으면 요청 URL 이 너무 길어져 `fetch failed` 로 죽는다
 * (실측: 445개에서 그랬다). PostgREST 는 `in` 을 쿼리스트링으로 만든다.
 */
const seen = [];
let seenErr = null;
for (let i = 0; i < written.length; i += 100) {
  const ids = written.slice(i, i + 100).map((w) => w.id);
  const { data, error } = await db.from('stock_checks').select('listing_id, checked_at').in('listing_id', ids);
  if (error) { seenErr = error; break; }
  seen.push(...data);
}
if (seenErr) {
  console.error('기존 관측 로그를 읽지 못했다:', seenErr.message);
  process.exit(1);
}
const already = new Set(seen.map((s) => `${s.listing_id}|${new Date(s.checked_at).toISOString()}`));

const checks = written
  .filter((w) => !already.has(`${w.id}|${new Date(w.last_checked_at).toISOString()}`))
  .map((w) => ({
    listing_id: w.id,
    checked_at: w.last_checked_at,
    status: 'ok',
    availability: w.availability,
    price_cad_cents: w.current_price_cad_cents,
    on_sale: w.on_sale,
  }));

if (checks.length > 0) {
  const { error: checkErr } = await db.from('stock_checks').insert(checks);
  if (checkErr) {
    console.error('stock_checks 적재 실패:', checkErr.message);
    process.exit(1);
  }
}
console.log(`stock_checks ${checks.length}행 기록 (중복 ${written.length - checks.length}행 건너뜀)`);

// ── 오래된 관측 로그 정리 (최근 30일만 유지 — Supabase 용량 보호) ──
const STOCK_CHECKS_RETENTION_DAYS = 30;
{
  const cutoff = new Date(Date.now() - STOCK_CHECKS_RETENTION_DAYS * 86_400_000).toISOString();
  const { count: pruned, error: pruneErr } = await db
    .from('stock_checks')
    .delete({ count: 'exact' })
    .lt('checked_at', cutoff);
  if (pruneErr) console.error('오래된 stock_checks 정리 실패:', pruneErr.message);
  else if (pruned) console.log(`오래된 stock_checks ${pruned}행 정리 (${STOCK_CHECKS_RETENTION_DAYS}일 이전)`);
}

// ── 리스팅 정리 적용 ─────────────────────────────────────────────
/*
 * 단종은 그 페이지를 읽은 시각으로 성공 처리한다 — "확인했고, 없다"는 신선한 관측이다.
 * 그래서 관리자 화면의 '확인 만료'에서 빠지고, 스토어는 품절로 보여 준다.
 * 다음 회차에 다시 보이면 위 upsert 가 재고로 되돌린다.
 */
{
  const byAt = new Map();
  for (const d of cleanup.discontinue) byAt.set(d.at, [...(byAt.get(d.at) ?? []), d.id]);
  let done = 0;
  for (const [at, ids] of byAt) {
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { error } = await db
        .from('supplier_listings')
        .update({ availability: 'discontinued', last_checked_at: at, last_success_at: at, fail_count: 0 })
        .in('id', chunk);
      if (error) { console.error(`  단종 처리 실패: ${error.message}`); continue; }
      const { error: logErr } = await db
        .from('stock_checks')
        .insert(chunk.map((id) => ({ listing_id: id, checked_at: at, status: 'ok', availability: 'discontinued' })));
      if (logErr) console.error(`  단종 관측 기록 실패: ${logErr.message}`);
      done += chunk.length;
    }
  }
  const off = cleanup.deactivate.map((d) => d.id);
  let offDone = 0;
  for (let i = 0; i < off.length; i += 100) {
    const { error } = await db.from('supplier_listings').update({ active: false }).in('id', off.slice(i, i + 100));
    if (error) console.error(`  리스팅 끄기 실패: ${error.message}`);
    else offDone += Math.min(100, off.length - i);
  }
  /*
   * 옵션을 못 읽은 페이지 — 판매만 닫는다 (2026-12-16). 성공이 아니므로 last_success_at 은 두고
   * 확인 시각만 적는다. 다시 읽히면 위 upsert 가 실제 재고로 덮는다.
   */
  let unDone = 0;
  const byUnAt = new Map();
  for (const d of cleanup.unconfirm) byUnAt.set(d.at, [...(byUnAt.get(d.at) ?? []), d.id]);
  for (const [at, ids] of byUnAt) {
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { error } = await db.from('supplier_listings').update({ availability: 'unknown', last_checked_at: at }).in('id', chunk);
      if (error) { console.error(`  미확인 처리 실패: ${error.message}`); continue; }
      const { error: logErr } = await db
        .from('stock_checks')
        .insert(chunk.map((id) => ({ listing_id: id, checked_at: at, status: 'parse_error', availability: 'unknown' })));
      if (logErr) console.error(`  미확인 관측 기록 실패: ${logErr.message}`);
      unDone += chunk.length;
    }
  }
  console.log(`리스팅 정리: 단종 ${done}행 · 끔 ${offDone}행 · 미확인 ${unDone}행`);
}

// ── 새 색상 후보 ────────────────────────────────────────────────
{
  const known = [];
  let readable = true;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('colour_candidates').select('id, product_id, colour, status, last_seen_at').range(from, from + 999);
    if (error) {
      console.error(`  새 색상 후보를 읽지 못했다(마이그레이션 20261222000034 적용 전이면 정상): ${error.message}`);
      readable = false;
      break;
    }
    known.push(...data);
    if (data.length < 1000) break;
  }
  if (readable) {
  const byKey = new Map(known.map((k) => [`${k.product_id}|${k.colour}`, k]));
  const inserts = [];
  let refreshed = 0;
  for (const c of candidates) {
    const prev = byKey.get(`${c.product_id}|${c.colour}`);
    if (!prev) { inserts.push(c); continue; }
    if (c.last_seen_at <= prev.last_seen_at) continue;
    const { error } = await db
      .from('colour_candidates')
      .update({ url: c.url, sizes: c.sizes, in_stock: c.in_stock, cad_cents: c.cad_cents, list_cad_cents: c.list_cad_cents, on_sale: c.on_sale, last_seen_at: c.last_seen_at })
      .eq('id', prev.id);
    if (!error) refreshed += 1;
  }
  for (let i = 0; i < inserts.length; i += 200) {
    const { error } = await db.from('colour_candidates').insert(inserts.slice(i, i + 200));
    if (error) console.error(`  새 색상 후보 저장 실패: ${error.message}`);
  }
  // 카탈로그에 그 색상이 생겼으면 끝난 후보다
  const added = known
    .filter((k) => (k.status === 'new' || k.status === 'requested') && (coloursOf.get(k.product_id) ?? []).some((c) => colourKey(c) === colourKey(k.colour)))
    .map((k) => k.id);
  if (added.length) await db.from('colour_candidates').update({ status: 'added' }).in('id', added);
  console.log(`새 색상 후보: 새로 ${inserts.length}건 · 갱신 ${refreshed}건 · 카탈로그에 생김 ${added.length}건`);
  }
}
console.log('\n완료. 스토어 노출 여부는 store_variants 뷰가 요청 시점에 판정한다.');
