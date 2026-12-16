/**
 * 수집 대상 상품 = 원본 폴더 카탈로그 + 관리자 화면에서 등록한 상품.
 *
 * 카탈로그(`catalog.generated.ts`)는 사진 폴더로 등록한 상품만 안다. 관리자 화면
 * (`/admin/products/new`)으로 등록한 상품은 DB 에만 있어서, 예전엔 재고·가격이 따라오지
 * 않았다. 감시 서비스가 회차 전에 `npm run db:export-catalog` 로 `data/db-catalog.json` 을
 * 만들어 두고, 여기서 둘을 합친다.
 *
 * **매번 파일을 다시 읽는다.** 감시 서비스는 몇 주씩 떠 있는 프로세스라, 처음 한 번만
 * 읽으면 그 뒤에 등록한 상품은 서비스를 다시 켤 때까지 보이지 않는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CATALOG, type CatalogProduct } from '@app/lib/catalog.generated.ts';
import type { DbCatalogFile } from '@app/lib/db/db-catalog.ts';
import { runtime } from '../config/runtime.ts';

export const DB_CATALOG_FILE = 'db-catalog.json';

/** db-catalog.json 을 읽는다. 없거나 깨졌으면 null — 카탈로그만으로 돈다. */
export function readDbCatalog(dir = fileURLToPath(runtime.paths.data)): DbCatalogFile | null {
  try {
    const parsed = JSON.parse(readFileSync(join(dir, DB_CATALOG_FILE), 'utf8')) as DbCatalogFile;
    return Array.isArray(parsed?.products) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 카탈로그에 DB 상품을 더한다.
 *
 * - 같은 slug 면 카탈로그가 이긴다. 다만 관리자 화면에서 바꾼 공식몰 주소는 받는다
 *   (상품이 아울렛에서 본몰로 옮기는 일이 실제로 있다 — Alpha SL·Therme, 2026-10).
 * - DB 상품에는 이미지·가격이 없다. 수집기는 그걸 쓰지 않으므로 빈 값으로 채운다.
 */
export function mergeCatalog(
  catalog: readonly CatalogProduct[],
  db: DbCatalogFile | null,
): CatalogProduct[] {
  if (!db) return [...catalog];
  const archived = new Set(db.archived ?? []);
  const merged = catalog.filter((p) => !archived.has(p.slug)).map((p) =>
    db.officialUrls?.[p.slug] ? { ...p, officialUrl: db.officialUrls[p.slug]! } : p,
  );
  const known = new Set(catalog.map((p) => p.slug));
  for (const d of db.products) {
    if (known.has(d.slug)) continue;
    merged.push({
      slug: d.slug,
      brand: d.brandSlug,
      brandSlug: d.brandSlug,
      name: d.name,
      gender: d.gender,
      category: d.category,
      originCountry: d.originCountry,
      material: d.material,
      care: d.care,
      manufacturer: null,
      cadCents: 0,
      costKrw: 0,
      priceKrw: 0,
      krRetailKrw: null,
      shippingKrw: null,
      smartstoreUrl: null,
      officialUrl: d.officialUrl,
      sizes: d.sizes,
      variants: d.variants.map((v) => ({
        color: v.color,
        colorKo: v.color,
        sku: v.sku,
        cardImage: '',
        detailImages: [],
        officialUrl: v.officialUrl,
        smartstoreUrl: null,
      })),
    } as CatalogProduct);
  }
  return merged;
}

/** 지금 수집 대상 상품 전부. 부를 때마다 db-catalog.json 을 다시 읽는다. */
export function catalogProducts(): CatalogProduct[] {
  return mergeCatalog(CATALOG, readDbCatalog());
}
