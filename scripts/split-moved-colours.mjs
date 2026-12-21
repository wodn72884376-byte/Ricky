/**
 * 다른 상품으로 옮겨 간 색상을 원래 상품에서 끈다 (운영자 결정 2026-12-21).
 *
 * 폴로가 이름은 같고 정가가 다른 스타일을 한 이름으로 판다 — 색상 폴더를
 * `상품명 [페이지번호]` 새 상품으로 옮겼다(scripts/parse-brands.mjs). 새 상품은
 * `db:seed -- --commit --new-only` 가 넣지만, **원래 상품에 남은 옛 옵션은 시드가 지우지 않는다.**
 * 그대로 두면 같은 색상이 두 상품에 걸리고 옛 쪽은 틀린 정가로 팔린다.
 *
 * 사용:
 *   npx tsx scripts/split-moved-colours.mjs            미리보기
 *   npx tsx scripts/split-moved-colours.mjs --commit   옵션·리스팅을 끈다 (지우지 않는다)
 */
import { adminClient, dbUnreachable, loadEnv } from './db-env.mjs';
await loadEnv();

const COMMIT = process.argv.includes('--commit');

/** 원래 상품 slug → 옮겨 간 색상 */
const MOVED = {
  'polo-mini-cable-cotton-cardigan-kids-girls': ['Outback Green'], // → polo-mini-cable-cotton-cardigan-658170-kids-girls (65 CAD)
  'polo-polo-bear-cotton-sweater-kids-baby': ['Antique Cream'], // → polo-polo-bear-cotton-sweater-100108713-kids-baby (190 CAD)
};

const db = adminClient();
const ids = [];
for (const [slug, colours] of Object.entries(MOVED)) {
  const { data: p, error } = await db.from('products').select('id').eq('slug', slug).maybeSingle();
  if (error) dbUnreachable('상품 조회', error);
  if (!p) { console.log(`${slug}: DB 에 없다 — 건너뜀`); continue; }
  const { data: v, error: e2 } = await db
    .from('product_variants')
    .select('id, color, size, active')
    .eq('product_id', p.id)
    .in('color', colours);
  if (e2) dbUnreachable('옵션 조회', e2);
  const on = v.filter((x) => x.active);
  console.log(`${slug}: ${colours.join(', ')} 옵션 ${v.length}개 (켜진 것 ${on.length}개)`);
  ids.push(...v.map((x) => x.id));
}

if (!COMMIT) {
  console.log(`\n미리보기다. 옵션 ${ids.length}개와 그 리스팅을 끄려면 --commit 을 붙여라.`);
  process.exit(0);
}
if (ids.length) {
  const { error: e3 } = await db.from('supplier_listings').update({ active: false }).in('variant_id', ids);
  if (e3) dbUnreachable('리스팅 끄기', e3);
  const { error: e4 } = await db.from('product_variants').update({ active: false }).in('id', ids);
  if (e4) dbUnreachable('옵션 끄기', e4);
}
console.log(`옵션 ${ids.length}개와 리스팅을 껐다.`);
