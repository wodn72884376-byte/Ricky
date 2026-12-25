/**
 * 정적 카탈로그를 Supabase 에 올린다.
 *
 *   src/lib/catalog.generated.ts  →  brands · products · product_variants
 *
 * 사용:
 *   npm run db:seed              무엇이 바뀌는지만 보여준다 (기본)
 *   npm run db:seed -- --commit  실제로 쓴다
 *   npm run db:seed -- --commit --new-only
 *                                DB 에 **없는 상품만** 넣는다. 이미 있는 상품은 건드리지 않는다
 *
 * `--new-only` 는 공식몰 URL 등록(감시 서비스가 자동으로 부른다)을 위한 것이다. 전체 시드는
 * 이미 있는 상품을 카탈로그 값으로 덮어 `/admin` 에서 고친 값을 되돌리므로, 사람이 보지 않는
 * 자동 경로에서는 쓰면 안 된다.
 *
 * **기본이 미리보기다.** 운영 DB 에 쓰는 건 되돌리기 어렵다 (load-stock.mjs 와 같은 규칙).
 *
 * ## 왜 필요한가
 * 스토어는 `catalog.generated.ts` 를 읽고 `/admin` 은 DB 를 읽는다. 둘이 이어져 있지
 * 않아서, 임포트를 아무리 돌려도 관리자 화면에는 고칠 대상이 없다. 이 스크립트가
 * 그 간극을 메운다 — 카탈로그가 원본이고 DB 가 사본이다.
 *
 * ## 전부 draft 로 넣는다
 * `products_disclosure_complete` 제약이 `active` 에 원산지·소재·취급주의·제조자·
 * A/S 연락처·스마트스토어 URL 을 전부 요구한다. 카탈로그에 없는 값이 있으므로
 * (A/S 연락처는 어디에도 없다) 게시는 운영자가 `/admin` 에서 판단한다.
 * **여기서 억지로 채워 넣지 않는다** — 빈칸을 그럴듯한 문구로 메우면 표시광고법 문제다.
 *
 * ## 사이즈는 공식몰이 안다
 * `details.txt` 의 사이즈 목록은 사람이 적은 값이라 빠지는 게 있다 — 실측: 아크테릭스
 * XXL, 폴로 XS 등이 공식몰에는 있는데 카탈로그엔 없어 수집한 재고가 붙을 자리를
 * 못 찾았다. 수집 결과(`스크래핑/data/연동-*.json`)에서 실제로 관측된 사이즈를 합친다.
 * 관측된 것만 더하고, 없는 것을 만들지는 않는다.
 *
 * ## 덮어쓰기 범위
 * `slug`·`sku` 로 upsert 한다. 운영자가 `/admin` 에서 고친 값이 있으면 **되돌아간다** —
 * 카탈로그가 원본이라는 전제이므로 의도된 동작이지만, 실행 전에 무엇이 바뀌는지
 * 미리보기로 확인해라.
 *
 * **예외 — 정발가(`kr_retail_krw`)는 DB 가 정본이다** (운영자 결정 2026-12-16).
 * 정발가는 한 번 수집하면 바뀔 일이 거의 없고, 관리자 「시세」 화면(Apify·확장)에서 반영한 값이
 * 모든 브랜드 판매가의 상한이 된다. 시드는 DB 가 비어 있을 때만 카탈로그 값으로 채우고,
 * 있는 값을 덮거나 null 로 지우지 않는다. 판매가도 DB 의 정발가·경쟁가로 계산한다.
 */
import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();

const { CATALOG } = await import('../src/lib/catalog.generated.ts');
const { productRow, variantRows, canonicalSize } = await import('../src/lib/db/seed-rows.ts');
const { computeStorePrice } = await import('../src/lib/pricing/index.ts');

const COMMIT = process.argv.includes('--commit');
const NEW_ONLY = process.argv.includes('--new-only');

/**
 * 공식몰이 지금 파는 사이즈 (scripts/official-sizes.mjs — 상품마다 가장 최근 스냅숏 하나).
 * 예전에는 모든 스냅숏을 합쳤다. 그러면 단종된 사이즈와 화면 읽기가 주워 온 가짜 사이즈
 * (룰루레몬 `5`·`7`·`11`)가 옵션으로 계속 살아남았다.
 */
async function observedSizes() {
  const { officialSizes } = await import('./official-sizes.mjs');
  const map = await officialSizes(ROOT);
  return new Map([...map].map(([slug, sizes]) => [slug, new Set(sizes.map(canonicalSize))]));
}

// ── 올릴 것 계산 ─────────────────────────────────────────────────
const observed = await observedSizes();
let products = CATALOG.map(productRow);
let variants = CATALOG.flatMap((p) => variantRows(p, observed.get(p.slug) ?? []));

const addedSizes = CATALOG.flatMap((p) => {
  const have = new Set(p.sizes.map(canonicalSize));
  return [...(observed.get(p.slug) ?? [])].filter((s) => !have.has(s)).map((s) => `${p.slug} ${s}`);
});
if (addedSizes.length > 0) {
  console.log(`공식몰에서 관측해 더한 사이즈 ${addedSizes.length}건 (카탈로그에 없던 것)`);
  for (const a of addedSizes.slice(0, 6)) console.log(`  + ${a}`);
  if (addedSizes.length > 6) console.log(`  … 외 ${addedSizes.length - 6}건`);
}
const usedBrands = [...new Set(products.map((p) => p.brand_slug))].sort();

console.log(`카탈로그 상품 ${products.length}개 · 옵션 ${variants.length}개`);
console.log(`브랜드: ${usedBrands.join(', ')}`);

/*
 * SKU 는 DB 에서 전역 unique 다. 중복이 있으면 insert 가 통째로 실패한다.
 *
 * 예전엔 여기서 전체를 멈췄다. 실측(2026-11-09): Murray Parka 한 상품의 색상이 두 폴더에 생겨
 * SKU 가 겹쳤고, 함께 등록하던 **18건이 전부** 올라가지 못했다. 이제 **겹친 상품만 빼고** 나머지는
 * 올린다. 뺀 상품은 크게 알린다 — 고칠 때까지 그 상품만 DB 에 반영되지 않는다.
 */
const skuOwners = new Map();
for (const v of variants) {
  if (!skuOwners.has(v.sku)) skuOwners.set(v.sku, []);
  skuOwners.get(v.sku).push(v.product_slug);
}
const dupes = [...skuOwners].filter(([, owners]) => owners.length > 1);
if (dupes.length > 0) {
  const blocked = new Set(dupes.flatMap(([, owners]) => owners));
  console.error(`\n⚠ SKU 중복 ${dupes.length}건 — 이 상품 ${blocked.size}개는 이번에 올리지 않는다 (나머지는 계속):`);
  for (const [sku, owners] of dupes.slice(0, 10)) console.error(`  ${sku} — ${[...new Set(owners)].join(', ')} (${owners.length}행)`);
  if (dupes.length > 10) console.error(`  … 외 ${dupes.length - 10}건`);
  console.error('  같은 색상이 두 폴더에 있거나, 같은 상품이 두 번 등록된 것이다. 폴더를 정리한 뒤 catalog:import 를 다시 돌린다.\n');
  products = products.filter((p) => !blocked.has(p.slug));
  variants = variants.filter((v) => !blocked.has(v.product_slug));
}

const missing = products.filter((p) => !(p.origin_country || p.origin_note) || !p.material || !p.care);
console.log(`고시 항목이 덜 찬 상품 ${missing.length}개 — 전부 draft 로 올라간다`);

const db = adminClient();

// ── 브랜드 ───────────────────────────────────────────────────────
/*
 * 상품이 있는 브랜드는 켠다. 마이그레이션 시드가 캐나다구스·폴로를 `active=false`
 * (출시 예정)로 넣어 뒀는데, 그 뒤 상품이 등록됐다 — 상품은 있는데 브랜드는 꺼진 상태다.
 */
const { data: brands, error: brandErr } = await db.from('brands').select('id, slug, active');
if (brandErr) dbUnreachable('brands 조회', brandErr);

const brandId = new Map(brands.map((b) => [b.slug, b.id]));
const unknown = usedBrands.filter((s) => !brandId.has(s));
if (unknown.length > 0) {
  console.error(`\nDB 에 없는 브랜드: ${unknown.join(', ')} — 마이그레이션에 먼저 추가해라.`);
  process.exit(1);
}
const toActivate = brands.filter((b) => usedBrands.includes(b.slug) && !b.active).map((b) => b.slug);
if (toActivate.length > 0) console.log(`활성화할 브랜드: ${toActivate.join(', ')}`);

// ── 현재 DB 상태와 비교 ──────────────────────────────────────────
const { data: existing, error: exErr } = await db.from('products').select('slug, status, kr_retail_krw, price_manual');
if (exErr) dbUnreachable('products 조회', exErr);

const known = new Set(existing.map((p) => p.slug));
if (NEW_ONLY) {
  /*
   * 없는 것만 넣는다 — 새 상품, 그리고 **이미 있는 상품의 새 옵션**(색상·사이즈).
   * 공식몰 URL 등록에 이미 있는 상품의 다른 색상 주소를 넣으면 폴더에 색상이 더해진다.
   * 상품만 보면 그 색상이 DB 에 영영 안 들어간다. 있는 행은 하나도 고치지 않는다.
   */
  const have = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('product_variants').select('size, color, products(slug)').range(from, from + 999);
    if (error) dbUnreachable('옵션 조회', error);
    for (const v of data) have.add(`${v.products?.slug}|${v.size}|${v.color}`);
    if (data.length < 1000) break;
  }
  products = products.filter((p) => !known.has(p.slug));
  const fresh = new Set(products.map((p) => p.slug));
  variants = variants.filter(
    (v) => fresh.has(v.product_slug) || (known.has(v.product_slug) && !have.has(`${v.product_slug}|${v.size}|${v.color}`)),
  );
  const extra = variants.filter((v) => known.has(v.product_slug));
  console.log(`--new-only: 새 상품 ${products.length}개 · 기존 상품의 새 옵션 ${extra.length}개만 넣는다 (있는 행은 빈 칸만 채운다)`);
  for (const v of extra.slice(0, 8)) console.log(`  + ${v.product_slug} ${v.color} ${v.size}`);
  /*
   * 비어 있는 칸은 채운다 — **DB 값이 null 일 때만.** 사람이 넣은 값은 덮지 않는다.
   *   - official_url: 예전 임포터가 아크테릭스 intake 상품의 주소를 못 읽어 null 로 들어갔다
   *     (2026-11-07: 7건). 주소가 없으면 재고 수집도, 등록 확인도 그 상품을 못 찾는다.
   *   - origin_country · material · care: 공식몰 URL 로 등록한 상품이 상세 수집 전에 시드돼
   *     고시가 빈 채로 들어갔다(2026-11-07: 아크테릭스 7건 — 관리자 화면 '원산지·소재·취급주의 없음').
   *     값은 공식몰 상품 페이지 표기다(규칙 5). 칸마다 따로 본다 — 사람이 하나만 채웠어도 나머지는 채운다.
   */
  const FILLABLE = ['official_url', 'origin_country', 'origin_note', 'material', 'care', 'kr_retail_krw'];
  /*
   * 수집값이 아니라 코드가 정하는 칸 — 브랜드와 상관없이 채운다.
   * origin_note 는 disclosure.ts 의 브랜드 단위 나열 표기다(2026-11-16 운영자 결정).
   */
  const CODE_DERIVED = new Set(['official_url', 'origin_note']);
  /** 브랜드와 상관없이 빈 칸이면 채우는 칸. 정발가는 DB 가 정본이라 비었을 때만 채운다 (2026-12-16) */
  const ANY_BRAND = new Set([...CODE_DERIVED, 'kr_retail_krw']);
  /*
   * 고시 칸은 **아크테릭스만** 자동으로 채운다. 아크테릭스 값은 상세 수집기가 공식몰의
   * Materials & Care 구획을 항목별로 읽어 온 것이다. 다른 브랜드는 페이지 문단을 통째로
   * 걷어 와서, 캐나다구스 소재 칸에 'Designed to protect you…' 같은 홍보 문장이 들어 있다
   * (2026-11-07 미리보기에서 10건). 그게 DB 에 들어가면 고시가 '채워진' 것으로 보여 게시
   * 조건을 통과한다. 그 브랜드들은 고시-검토표.csv 를 사람이 확인한 뒤 넣는다.
   *
   * **2026-12-23: 폴로 · 캐나다구스 · 룰루레몬을 더한다.** 상세 수집기(스크래핑/src/details/disclose.ts)가
   * 이제 혼용률 줄과 세탁 줄만 골라 부위·항목 전부를 싣는다. 확보된 캡처 166개를 새 파서로 다시 읽어
   * 소재·취급 127칸이 나아지고 사라진 값 0, 바뀐 원산지 0, 홍보 문장 0 을 확인했다.
   * 노비스(문단 파서) · 투미(캡처 없음) · 코치(페이지에 고시 없음)는 여전히 검토표로 간다.
   * 알로(2026-12-23 추가): details.txt 가 빈 상품은 확장이 공식몰 FABRICATION 목록을 읽어 채운다
   * (혼용률·세탁 줄만 남기고 원단 설명은 뗀다 — 스크래핑/src/details/disclose.ts).
   */
  const DISCLOSURE_AUTOFILL = new Set(['arcteryx', 'polo', 'canada-goose', 'lululemon', 'alo']);
  /*
   * 한국 공식몰 고시를 사람이 옮겨 적은 상품은 브랜드와 상관없이 채운다
   * (scripts/korean-disclosure.json — 원문 확인을 거친 값이라 검토표를 다시 거칠 이유가 없다).
   */
  const { readFile: readKr } = await import('node:fs/promises');
  const { join: joinKr } = await import('node:path');
  const koreanReviewed = new Set(
    Object.keys(
      JSON.parse(await readKr(joinKr(ROOT, 'scripts/korean-disclosure.json'), 'utf8').catch(() => '{}')),
    ).filter((k) => !k.startsWith('_')),
  );
  const rowOf = new Map(CATALOG.map((c) => [c.slug, productRow(c)]));
  const brandOf = new Map(CATALOG.map((c) => [c.slug, c.brandSlug]));
  const { data: rows, error: bErr } = await db
    .from('products')
    .select(`id, slug, ${FILLABLE.join(', ')}`)
    .or(FILLABLE.map((c) => `${c}.is.null`).join(','));
  if (bErr) dbUnreachable('빈 칸 있는 상품 조회', bErr);
  const fills = [];
  for (const r of rows) {
    const row = rowOf.get(r.slug);
    if (!row) continue;
    const patch = {};
    for (const c of FILLABLE) {
      if (!ANY_BRAND.has(c) && !DISCLOSURE_AUTOFILL.has(brandOf.get(r.slug)) && !koreanReviewed.has(r.slug)) continue;
      if (r[c] == null && row[c] != null) patch[c] = row[c];
    }
    if (Object.keys(patch).length) fills.push({ id: r.id, slug: r.slug, patch });
  }
  if (fills.length) {
    console.log(`비어 있는 칸을 채울 상품 ${fills.length}개${COMMIT ? '' : ' (미리보기)'}`);
    for (const f of fills) console.log(`  ~ ${f.slug}: ${Object.keys(f.patch).join(', ')}`);
  }
  if (COMMIT) {
    let filled = 0;
    for (const f of fills) {
      let q = db.from('products').update(f.patch).eq('id', f.id);
      for (const c of Object.keys(f.patch)) q = q.is(c, null); // 그사이 사람이 채웠으면 덮지 않는다
      const { error } = await q;
      if (!error) filled += 1;
    }
    if (filled) console.log(`비어 있던 칸 채움 — 상품 ${filled}개`);
  }

  /*
   * 한국 공식몰 고시는 **있는 값도 바꾼다** (운영자 지시 2026-11-10: "코치 원산지·소재·취급주의는
   * 한국 공식홈페이지에서 가져와서 적용해"). 캐나다 공식몰 영문을 옮긴 값보다 법정 고시 원문이 맞다.
   * 바뀌는 칸마다 전후를 보여 준다.
   */
  if (koreanReviewed.size) {
    const { data: krRows, error: krErr } = await db
      .from('products')
      .select('id, slug, origin_country, material, care')
      .in('slug', [...koreanReviewed]);
    if (krErr) dbUnreachable('한국 고시 상품 조회', krErr);
    let changed = 0;
    for (const r of krRows) {
      const row = rowOf.get(r.slug);
      if (!row) continue;
      const patch = {};
      for (const c of ['origin_country', 'material', 'care']) {
        if (row[c] != null && r[c] !== row[c]) patch[c] = row[c];
      }
      if (!Object.keys(patch).length) continue;
      console.log(`한국 공식몰 고시로 바꿈${COMMIT ? '' : ' (미리보기)'} — ${r.slug}`);
      for (const c of Object.keys(patch)) {
        console.log(`    ${c}: ${String(r[c] ?? '(빈 칸)').slice(0, 60)} → ${String(patch[c]).slice(0, 60)}`);
      }
      if (COMMIT) {
        const { error } = await db.from('products').update(patch).eq('id', r.id);
        if (error) console.error(`    실패: ${error.message}`);
        else changed += 1;
      }
    }
    if (COMMIT && changed) console.log(`한국 공식몰 고시 반영 — 상품 ${changed}개`);
  }
  if (products.length === 0 && variants.length === 0) {
    console.log('새로 넣을 것이 없다.');
    process.exit(0);
  }
}
const added = products.filter((p) => !known.has(p.slug));
const updated = products.filter((p) => known.has(p.slug));
const published = existing.filter((p) => p.status === 'active').length;

console.log(`\nDB 현재 상품 ${existing.length}개 (게시 ${published}개)`);
console.log(`  새로 추가 ${added.length}개 · 덮어쓰기 ${updated.length}개`);
if (updated.length > 0 && published > 0) {
  console.log('  주의: 덮어쓰기는 /admin 에서 수정한 값을 카탈로그 값으로 되돌린다');
}

{
  // 정발가는 DB 가 정본 — 덮어쓰기 대상이 아니다 (파일 머리 주석, 2026-12-16)
  const dbRetail = new Map(existing.map((p) => [p.slug, p.kr_retail_krw]));
  const keep = updated.filter((p) => dbRetail.get(p.slug) != null && dbRetail.get(p.slug) !== p.kr_retail_krw).length;
  const fill = updated.filter((p) => dbRetail.get(p.slug) == null && p.kr_retail_krw != null).length;
  const guarded = updated.filter((p) => dbRetail.get(p.slug) != null && p.kr_retail_krw == null).length;
  console.log(`  정발가: DB 값 유지 ${keep}개 (그중 카탈로그에 없어 예전엔 지워지던 ${guarded}개) · 빈 칸 채움 ${fill}개`);
  const manual = updated.filter((p) => existing.find((e) => e.slug === p.slug)?.price_manual).length;
  console.log(`  판매가를 직접 정한 상품 ${manual}개 — 판매가는 DB 값 그대로 둔다`);
}

if (!COMMIT) {
  console.log('\n미리보기다. 실제로 쓰려면 --commit 을 붙여라.');
  process.exit(0);
}

// ── 쓰기 ─────────────────────────────────────────────────────────
if (toActivate.length > 0) {
  const { error } = await db.from('brands').update({ active: true }).in('slug', toActivate);
  if (error) dbUnreachable('brands 활성화', error);
  console.log(`\n브랜드 ${toActivate.length}개 활성화`);
}

/*
 * 이미 있는 상품의 status 는 **DB 값을 그대로 되돌려 넣는다.**
 * 운영자가 게시한 상품을 시드가 draft 로 되돌리면 판매가 멈춘다 — 카탈로그는
 * 게시 여부를 모르므로 판단할 자격이 없다.
 *
 * 빼는 것으로는 안 된다. upsert 는 INSERT … ON CONFLICT 라 INSERT 절이
 * 모든 열을 요구하고, payload 에서 빠진 열은 NULL 이 되어
 * `null value in column "status" violates not-null` 로 죽는다(실측).
 */
const statusOf = new Map(existing.map((p) => [p.slug, p.status]));
// 정발가는 DB 가 정본이다 — 있으면 그대로 되돌려 넣고, 비었을 때만 카탈로그 값 (파일 머리 주석)
const dbRetailOf = new Map(existing.filter((p) => p.kr_retail_krw != null).map((p) => [p.slug, p.kr_retail_krw]));
let retailKept = 0;
let retailFilled = 0;
const productPayload = products.map(({ brand_slug, status, kr_retail_krw, ...rest }) => {
  const dbRetail = dbRetailOf.get(rest.slug);
  if (dbRetail != null && dbRetail !== kr_retail_krw) retailKept += 1;
  if (dbRetail == null && kr_retail_krw != null && known.has(rest.slug)) retailFilled += 1;
  return {
    ...rest,
    kr_retail_krw: dbRetail ?? kr_retail_krw,
    brand_id: brandId.get(brand_slug),
    status: statusOf.get(rest.slug) ?? status,
  };
});
if (retailKept) console.log(`정발가 ${retailKept}개는 카탈로그와 달라도 DB 값을 지킨다`);
if (retailFilled) console.log(`비어 있던 정발가 ${retailFilled}개를 카탈로그 값으로 채운다`);

if (productPayload.length > 0) {
  const { error: pErr } = await db.from('products').upsert(productPayload, { onConflict: 'slug' });
  if (pErr) dbUnreachable('products 적재', pErr);
}
console.log(`상품 ${productPayload.length}개 적재`);

// variant 는 product_id 가 필요하므로 방금 쓴 것을 다시 읽는다.
const { data: saved, error: sErr } = await db.from('products').select('id, slug');
if (sErr) dbUnreachable('products 재조회', sErr);
const productId = new Map(saved.map((p) => [p.slug, p.id]));

/*
 * 공식몰 가격으로 이미 맞춰진 판매가는 **되돌리지 않는다.**
 *
 * 적재(load-stock)가 공식몰 가격을 보고 원가·판매가를 옮겨 둔다(price-sync). 카탈로그는
 * 처음 등록할 때의 가격이라 그보다 낡았다 — 시드가 덮으면 다음 수집 회차까지 옛 가격으로
 * 팔린다(실측: Alpha SL 아울렛 CA$448 → 본몰 CA$640). 공식몰 관측이 붙은 옵션만 DB 값을 지킨다.
 */
const synced = new Map();
for (let from = 0; ; from += 1000) {
  const { data, error } = await db
    .from('product_variants')
    .select('product_id, size, color, cost_cad_cents, price_krw, supplier_listings(current_price_cad_cents)')
    .range(from, from + 999);
  if (error) dbUnreachable('옵션 가격 조회', error);
  for (const v of data) {
    const observedPrice = (v.supplier_listings ?? []).some((l) => l.current_price_cad_cents != null);
    if (observedPrice && v.cost_cad_cents != null && v.price_krw != null) {
      synced.set(`${v.product_id}|${v.size}|${v.color}`, v);
    }
  }
  if (data.length < 1000) break;
}

/*
 * 공식몰에서 본 원가는 지키되 **판매가는 그 원가로 새 공식을 다시 계산한다** (2026-11-16).
 * 예전엔 DB 판매가를 통째로 지켰는데, 그러면 판매가 공식을 바꿔도 공식몰 관측이 붙은
 * 옵션(거의 전부)이 옛 판매가로 남는다. 재고 적재(price-sync)도 같은 공식을 쓴다.
 */
const categoryOf = new Map(products.map((p) => [p.slug, p.category]));
const brandOf = new Map(CATALOG.map((p) => [p.slug, p.brandSlug]));
// 판매가는 시세 상한을 따른다 — 정발가는 위에서 정한 값(DB 우선), 경쟁가는 DB 의 확인된 값 (2026-12-16)
const retailOf = new Map(productPayload.map((p) => [p.slug, p.kr_retail_krw ?? null]));
for (const p of CATALOG) if (!retailOf.has(p.slug)) retailOf.set(p.slug, dbRetailOf.get(p.slug) ?? p.krRetailKrw ?? null);
const { competitorTotalKrw } = await import('../src/lib/db/price-sync.ts');
const competitorRows = new Map();
{
  const { data, error } = await db
    .from('competitor_prices')
    .select('product_id, price_krw, shipping_krw, tax_included, confirmed, checked_at')
    .eq('confirmed', true);
  if (error) console.log(`경쟁가 표를 읽지 못해 정발가만으로 계산한다 (${error.message})`);
  for (const r of data ?? []) competitorRows.set(r.product_id, [...(competitorRows.get(r.product_id) ?? []), r]);
}
/*
 * 판매가를 직접 정한 상품(price_manual)은 DB 판매가를 그대로 둔다 (운영자 결정 2026-12-16).
 * 시세 반영(repriceProduct)과 같은 규칙이다 — 시드만 공식으로 되돌리면 운영자가 정한 값이 사라진다.
 */
const manualSlugs = new Set(existing.filter((p) => p.price_manual).map((p) => p.slug));
const dbPrice = new Map();
if (manualSlugs.size) {
  const ids = [...manualSlugs].map((slug) => productId.get(slug)).filter(Boolean);
  const { data, error } = await db.from('product_variants').select('product_id, size, color, price_krw').in('product_id', ids);
  if (error) dbUnreachable('직접 정한 판매가 조회', error);
  for (const v of data) if (v.price_krw != null) dbPrice.set(`${v.product_id}|${v.size}|${v.color}`, v.price_krw);
}
let kept = 0;
let manualKept = 0;
const variantPayload = variants.map(({ product_slug, ...rest }) => {
  const product_id = productId.get(product_slug);
  const live = synced.get(`${product_id}|${rest.size}|${rest.color}`);
  const manual = manualSlugs.has(product_slug) ? dbPrice.get(`${product_id}|${rest.size}|${rest.color}`) : undefined;
  if (manual != null) {
    manualKept += 1;
    return { ...rest, product_id, cost_cad_cents: live?.cost_cad_cents ?? rest.cost_cad_cents, price_krw: manual };
  }
  if (!live) return { ...rest, product_id };
  if (live.cost_cad_cents !== rest.cost_cad_cents) kept += 1;
  return {
    ...rest,
    product_id,
    cost_cad_cents: live.cost_cad_cents,
    price_krw: computeStorePrice(live.cost_cad_cents, categoryOf.get(product_slug) ?? '', brandOf.get(product_slug) ?? '', {
      krRetailKrw: retailOf.get(product_slug),
      competitorTotalKrw: competitorTotalKrw(competitorRows.get(product_id) ?? []),
      productSlug: product_slug,
    }).priceKrw,
  };
});
if (kept > 0) console.log(`공식몰에서 본 원가 ${kept}개 옵션은 그 원가로 판매가를 계산한다`);
if (manualKept > 0) console.log(`판매가를 직접 정한 상품의 옵션 ${manualKept}개는 DB 판매가를 그대로 둔다`);

/*
 * 한 번에 다 보내면 요청이 커져 타임아웃이 난다. 200 개씩 끊는다.
 * 실패해도 앞 묶음은 남는다 — 이 스크립트는 몇 번을 돌려도 같은 결과다(멱등).
 *
 * 충돌 기준은 `sku` 가 아니라 **(상품, 사이즈, 색상)** 이다. 그게 옵션의 정체이고
 * SKU 는 거기 붙은 이름표라서 고쳐질 수 있다 — 실측: Beta Jacket 의 Headwaters 는
 * 상품 대표 코드(X000010878)를 쓰다가 제 코드(X000010511)로 바로잡혔는데,
 * `sku` 로 충돌을 보면 같은 칸에 새 행을 넣으려다
 * `product_variants_product_id_size_color_key` 에 걸려 적재가 통째로 멈춘다.
 */
const CHUNK = 200;
for (let i = 0; i < variantPayload.length; i += CHUNK) {
  const slice = variantPayload.slice(i, i + CHUNK);
  const { error } = await db
    .from('product_variants')
    .upsert(slice, { onConflict: 'product_id,size,color' });
  if (error) dbUnreachable(`옵션 적재 (${i + 1}~${i + slice.length})`, error);
  process.stdout.write(`\r옵션 ${Math.min(i + CHUNK, variantPayload.length)}/${variantPayload.length} 적재`);
}
console.log();

console.log('\n완료. /admin/products 에서 확인하고, 고시 항목을 채운 뒤 게시해라.');
