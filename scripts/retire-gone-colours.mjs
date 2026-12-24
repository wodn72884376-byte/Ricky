/**
 * 공식몰에서 내려간 색상 옵션을 판매 중지한다 (2026-12-14).
 *
 *   npx tsx scripts/retire-gone-colours.mjs            무엇이 꺼지는지만 보여준다 (기본)
 *   npx tsx scripts/retire-gone-colours.mjs --commit   실제로 끈다
 *
 * 알로는 색상마다 상품 주소가 따로라, 색상을 내리면 그 주소만 404 가 된다.
 * 아래 목록은 404 를 직접 확인한 색상이다 — 근거 없이 늘리지 않는다.
 *
 * ## 지우지 않고 끈다 (`active = false`) — retire-unofficial-sizes.mjs 와 같은 이유
 * - `order_items` · `purchases` 가 옵션을 `on delete restrict` 로 붙잡는다.
 * - `wishlists` · `restock_alerts` 는 `cascade` 라 지우면 고객의 찜·재입고 알림이 사라진다.
 * - 스토어는 `store_variants` 뷰로만 읽고 그 뷰는 `v.active` 를 본다. 끄면 화면에서 사라진다.
 * 되돌리려면 `/admin` 에서 켠다.
 */
import { adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();
const COMMIT = process.argv.includes('--commit');
const db = adminClient();

const GONE = [
  // 404 확인: 2026-12-14 19:35 MST 부터. 마지막 정상 수집 14:19 (XXS 만 재고)
  { slug: 'alo-7-8-high-waist-airlift-legging-women', color: 'Dune Grass' },
  // 404 확인: 2026-12-14 19:43 MST 부터. 마지막 정상 수집 14:19 (XS 만 재고)
  { slug: 'alo-sway-bootcut-sweatpant-women', color: 'Java Brown' },
  // 폴로는 한 페이지에 색상 여럿 — 페이지는 살아 있고 이 색상만 빠졌다. 2026-12-22 05:43Z 수집에서
  // 100103909 에 Hunter Navy 만 남음. 마지막 정상 수집 12-18 20:43Z (전 사이즈 품절). 운영자 확인 2026-12-22
  { slug: 'polo-relaxed-fit-cable-knit-sweater-jacket-men', color: 'Dark Granite Heather' },
  /*
   * 캐나다구스 줄임 표기 중복 — 내려간 색이 아니라 같은 색이 두 번 있던 것이다 (운영자 승인 2026-12-24
   * "같은 색이면 하나로 합침"). 공식몰 주소와 사진으로 같은 색임을 확인했고(Wyndham 은 사진 md5 동일),
   * 남기는 쪽은 줄이지 않은 이름이다. 카탈로그에서는 import-catalog.mjs DUPLICATE_COLOURS 가 뺀다.
   * 재고 수집은 줄임 표기를 남긴 색에 붙인다(스크래핑 테스트로 확인).
   */
  { slug: 'canada-goose-wyndham-parka-men', color: 'Classic Disc / Atlantic Nvy' }, // ← Classic Disc / Atlantic Navy
  { slug: 'canada-goose-youth-expedition-parka', color: 'Nrth Star Wh' }, // ← North Star White
  { slug: 'canada-goose-youth-logan-parka', color: 'Nrth Star Wh' }, // ← North Star White
  { slug: 'canada-goose-youth-vanier-vest', color: 'Northstar White' }, // ← North Star White
  { slug: 'canada-goose-kids-vanier-vest', color: 'Northstar White' }, // ← North Star White
];

const ids = [];
for (const g of GONE) {
  const { data, error } = await db
    .from('product_variants')
    .select('id, size, color, active, products!inner(slug)')
    .eq('products.slug', g.slug)
    .eq('color', g.color);
  if (error) dbUnreachable('옵션을 읽지 못했다', error);
  if (data.length === 0) {
    console.log(`  없음: ${g.slug} | ${g.color} — 이미 정리됐거나 이름이 다르다`);
    continue;
  }
  const on = data.filter((v) => v.active);
  console.log(`  ${g.slug} | ${g.color} — 옵션 ${data.length}개 중 켜진 것 ${on.length}개 (${on.map((v) => v.size).join(', ') || '없음'})`);
  ids.push(...on.map((v) => v.id));
}

if (ids.length === 0) {
  console.log('끌 옵션이 없다.');
  process.exit(0);
}
if (!COMMIT) {
  console.log(`\n미리보기다. 옵션 ${ids.length}개를 끄려면 --commit 을 붙인다.`);
  process.exit(0);
}

const { error } = await db.from('product_variants').update({ active: false }).in('id', ids);
if (error) dbUnreachable('옵션을 끄지 못했다', error);
console.log(`\n옵션 ${ids.length}개를 껐다. 스토어 화면에서 사라진다. 되돌리려면 /admin 에서 켠다.`);
