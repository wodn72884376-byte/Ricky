/**
 * 공식몰이 팔지 않는 사이즈 옵션을 판매 중지한다.
 *
 *   npm run db:retire-sizes              무엇이 꺼지는지만 보여준다 (기본)
 *   npm run db:retire-sizes -- --commit  실제로 끈다
 *
 * ## 왜 필요한가
 * 예전 시드는 사람이 적은 사이즈(룰루레몬 XS–XL)와 화면 읽기가 주워 온 사이즈(`5`·`7`·`11`·`13`)를
 * 옵션으로 넣었다. 카탈로그는 이제 공식몰 표기를 따르지만(scripts/official-sizes.mjs),
 * `db:seed --new-only` 는 있는 행을 건드리지 않으므로 그 옵션들이 DB 에 남는다.
 *
 * ## 지우지 않고 끈다 (`active = false`)
 * - `order_items` · `purchases` 가 옵션을 `on delete restrict` 로 붙잡는다 — 주문이 있으면 지울 수 없다.
 * - `wishlists` · `restock_alerts` 는 `cascade` 라 지우면 고객의 찜·재입고 알림이 소리 없이 사라진다.
 * - 스토어는 `store_variants` 뷰로만 읽고 그 뷰는 `v.active` 를 본다. 끄면 화면에서 사라진다.
 * 시드는 `active` 를 쓰지 않으므로 다시 켜지지 않는다. 되돌리려면 `/admin` 에서 켠다.
 *
 * ## 판단 기준
 * 남기는 사이즈 = 그 상품의 공식몰 최신 스냅숏 사이즈 (scripts/official-sizes.mjs).
 * 공식몰 관측이 없는 상품은 **건드리지 않는다** — 근거 없이 끄지 않는다.
 *
 * 아동(`gender: kids`)은 **괄호 앞 글자로** 비교한다(2026-12-15). DB 는 나이를 붙인 표기(`S (8)`·`XS (6)`),
 * 공식몰 수집은 `S` 라 글자 그대로 비교하면 진짜 옵션이 전부 꺼진다 — 그래서 예전엔 아동을 통째로
 * 건너뛰었고, 폴로 아동 카탈로그를 처음 만들 때 넣은 자리표시 사이즈(사이즈 가이드 전체 2T~7)가
 * DB 에 남아 관리자 목록 판매가에 범위를 만들었다(실측: The Gorham Down Vest 2T~7 ₩172,700 · S~XL ₩221,500).
 * 양쪽 다 괄호를 떼고 비교하면 `S (8)` 은 남고 `2T` 는 꺼진다.
 *
 * **품절 사이즈를 페이지에서 빼는 브랜드(랄프로렌)는 척도가 다른 사이즈만 끈다.** 그 사이트에서
 * "안 보인다"는 "안 판다"가 아니라 "지금 품절"일 수 있다 — 실측: 폴로 베이비는 대부분 3M~24M 이 다
 * 보이는데 Hooded Barn Jacket 은 18M·24M 만 보였다. 보이는 사이즈와 같은 척도(개월 · 유아 숫자 · 문자)면
 * 남기고, 다른 척도(문자 S~XL 만 보이는 페이지의 2T~7)만 끈다. 기준은 스크래핑/src/config/brands.ts
 * 의 `omitsSoldOut`. 캐나다구스는 품절도 품절로 싣으므로 그대로 비교한다.
 *
 * **같은 사이즈가 두 줄이면 카탈로그에 없는 쪽을 끈다** (2026-12-24). 캐나다구스 주니어에 `S` 와 `S (7-8)` 이
 * 함께 켜져 있었다. 재고는 `S` 에 붙고 화면은 `S (7-8)` 을 팔아서, 재고가 있어도 주문할 수 없는 상태였다.
 * 끄고 나면 load-stock.mjs 가 재고를 남은 쪽에 붙인다.
 */
import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();

const { CATALOG } = await import('../src/lib/catalog.generated.ts');
const { canonicalSize, NO_SIZE } = await import('../src/lib/db/seed-rows.ts');
const { officialSizes } = await import('./official-sizes.mjs');

const COMMIT = process.argv.includes('--commit');
const db = adminClient();

/** 아동 사이즈 비교 키 — 나이 괄호를 뗀다 (`S (8)` → `S`, `XS (6)` → `XS`). 그 밖의 표기는 그대로 */
const kidsKey = (label) => canonicalSize(label).replace(/\s*\([^)]*\)\s*$/, '');

/** 품절 사이즈를 페이지에서 빼는 브랜드 (스크래핑/src/config/brands.ts `omitsSoldOut`) */
const OMITS_SOLD_OUT = new Set(['polo']);

/** 사이즈 척도 — 개월(`3M`) · 유아 숫자(`2T`·`4`·`6X`) · 문자(`S`·`XL`) · 그 밖 */
const scaleOf = (key) =>
  /^\d+M$/i.test(key) ? 'month' : /^\d+[TX]?$/i.test(key) ? 'toddler' : /^X*[SML]$|^X+L$/i.test(key) ? 'alpha' : 'other';

const official = await officialSizes(ROOT);
/** slug → 보이는 사이즈의 척도들. 품절을 빼는 브랜드에서만 쓴다 */
const seenScales = new Map();
const keep = new Map();
const isKids = new Set();
for (const p of CATALOG) {
  const fromSite = official.get(p.slug);
  if (!fromSite) continue; // 관측 없음 → 판단하지 않는다
  if (p.gender === 'kids') isKids.add(p.slug);
  const key = p.gender === 'kids' ? kidsKey : canonicalSize;
  keep.set(p.slug, new Set(fromSite.map(key)));
  if (OMITS_SOLD_OUT.has(p.brandSlug)) seenScales.set(p.slug, new Set(fromSite.map((x) => scaleOf(key(x)))));
}

/** 모든 옵션 (1000행씩) */
const variants = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db
    .from('product_variants')
    .select('id, sku, size, color, active, products(slug)')
    .range(from, from + 999);
  if (error) dbUnreachable('옵션 조회', error);
  variants.push(...data);
  if (data.length < 1000) break;
}

/** 괄호 붙은 짝이 켜져 있는 아동 옵션 `slug|색상|S` */
const withAge = new Set(
  variants.filter((v) => v.active && v.size && kidsKey(v.size) !== canonicalSize(v.size)).map((v) => `${v.products?.slug}|${v.color}|${kidsKey(v.size)}`),
);
const catalogSizes = new Map(CATALOG.map((p) => [p.slug, new Set(p.sizes.map(canonicalSize))]));
const isTwin = (v) => {
  const slug = v.products?.slug;
  const s = canonicalSize(v.size);
  return isKids.has(slug) && kidsKey(v.size) === s && withAge.has(`${slug}|${v.color}|${s}`) && !catalogSizes.get(slug)?.has(s);
};

const targets = variants.filter((v) => {
  if (!v.active || !v.size) return false;
  const k = keep.get(v.products?.slug);
  if (!k) return false;
  const s = canonicalSize(v.size);
  if (s === NO_SIZE) return false;
  const key = isKids.has(v.products?.slug) ? kidsKey(v.size) : s;
  if (k.has(key)) return isTwin(v);
  // 품절을 빼는 사이트: 같은 척도면 지금 품절일 수 있다 — 끄지 않는다
  const scales = seenScales.get(v.products?.slug);
  return !scales || !scales.has(scaleOf(key));
});

/** 고객·주문 기록이 붙은 옵션 수 — 끄는 데는 지장 없지만 알고 끈다 */
async function referenced(table) {
  const ids = targets.map((v) => v.id);
  const hit = new Set();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from(table).select('variant_id').in('variant_id', ids.slice(i, i + 200));
    if (error) dbUnreachable(`${table} 조회`, error);
    for (const r of data) hit.add(r.variant_id);
  }
  return hit;
}

const bySlug = new Map();
for (const v of targets) {
  const slug = v.products.slug;
  const e = bySlug.get(slug) ?? { sizes: new Set(), n: 0 };
  e.sizes.add(v.size);
  e.n += 1;
  bySlug.set(slug, e);
}

console.log(`옵션 ${variants.length}개 중 공식몰이 팔지 않거나 두 줄로 들어간 사이즈 ${targets.length}개 · 상품 ${bySlug.size}개`);
const off = new Set(targets.map((v) => v.id));
const left = (slug) => [...new Set(variants.filter((v) => v.active && v.products?.slug === slug && !off.has(v.id)).map((v) => v.size))].join(' · ');
for (const [slug, e] of [...bySlug].sort()) {
  console.log(`  ${slug}: ${[...e.sizes].join(' ')} (${e.n}개) — 남는 사이즈 ${left(slug)}`);
}

if (targets.length > 0) {
  for (const table of ['order_items', 'purchases', 'wishlists', 'restock_alerts']) {
    const hit = await referenced(table);
    if (hit.size > 0) console.log(`  ! ${table} 에 걸린 옵션 ${hit.size}개 — 꺼도 기록은 남는다`);
  }
}

if (!COMMIT) {
  console.log('\n미리보기다. 실제로 끄려면 --commit 을 붙여라.');
  process.exit(0);
}

const ids = targets.map((v) => v.id);
for (let i = 0; i < ids.length; i += 200) {
  const { error } = await db.from('product_variants').update({ active: false }).in('id', ids.slice(i, i + 200));
  if (error) dbUnreachable('옵션 판매 중지', error);
}
console.log(`\n${ids.length}개 옵션을 판매 중지했다 (active = false).`);
