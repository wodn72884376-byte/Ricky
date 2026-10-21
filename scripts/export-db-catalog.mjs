/**
 * 관리자 화면에서 등록·수정한 상품을 재고 수집기에 넘긴다.
 *
 *   DB(products · product_variants)  →  스크래핑/data/db-catalog.json
 *
 * 감시 서비스가 수집 회차 전에 부른다. 읽기만 한다 — DB 에 쓰지 않는다.
 * 변환 규칙은 src/lib/db/db-catalog.ts.
 *
 * 사용: npm run db:export-catalog
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();
const { CATALOG } = await import('../src/lib/catalog.generated.ts');
const { toDbCatalog } = await import('../src/lib/db/db-catalog.ts');

const db = adminClient();
const rows = [];
for (let from = 0; ; from += 500) {
  const { data, error } = await db
    .from('products')
    .select('slug, name, name_en, gender, category, status, origin_country, material, care, official_url, brands(slug), product_variants(sku, size, color, official_url, active)')
    .order('slug')
    .range(from, from + 499);
  if (error) dbUnreachable('상품 조회', error);
  rows.push(...data);
  if (data.length < 500) break;
}

const file = toDbCatalog(rows, CATALOG);
const out = join(ROOT, '스크래핑', 'data', 'db-catalog.json');
await writeFile(out, `${JSON.stringify(file, null, 2)}\n`, 'utf8');
console.log(
  `DB 상품 ${rows.length}개 → 관리자 화면 등록 ${file.products.length}개 · 주소 바뀐 카탈로그 상품 ${Object.keys(file.officialUrls).length}개`,
);
