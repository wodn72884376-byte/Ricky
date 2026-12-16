/**
 * 관리자 화면에서 등록·수정한 상품을 재고 수집기가 읽을 모양으로 바꾸는 순수 변환.
 *
 * 수집기는 원래 `catalog.generated.ts`(원본 폴더에서 만든 카탈로그)만 봤다. 그래서
 * `/admin/products/new` 로 등록한 상품은 재고·가격이 따라오지 않았다. 감시 서비스가
 * 회차 전에 `npm run db:export-catalog` 로 이 파일을 만들고, 수집기는 카탈로그에 이것을
 * 더해 대상으로 삼는다 (스크래핑/src/stock/products.ts).
 *
 * DB 자격증명은 이 프로젝트 스크립트에만 둔다 — 수집기가 운영 DB 키를 들고 다니지 않게.
 * 원가·판매가는 싣지 않는다. 수집기는 공식몰가를 볼 뿐이고 판매가는 적재 단계가 정한다.
 */

export type DbProductRow = {
  slug: string;
  name: string;
  name_en: string | null;
  gender: 'men' | 'women' | 'unisex' | 'kids';
  category: string;
  status: string;
  origin_country: string | null;
  material: string | null;
  care: string | null;
  official_url: string | null;
  brands: { slug: string } | { slug: string }[] | null;
  product_variants: { sku: string; size: string | null; color: string | null; official_url: string | null; active: boolean }[];
};

/** 수집기가 쓰는 상품 모양 — `CatalogProduct` 중 수집에 필요한 것만. */
export type DbCatalogProduct = {
  slug: string;
  brandSlug: string;
  name: string;
  gender: DbProductRow['gender'];
  category: string;
  originCountry: string | null;
  material: string | null;
  care: string | null;
  officialUrl: string | null;
  sizes: string[];
  variants: { color: string; sku: string; officialUrl: string | null }[];
};

export type DbCatalogFile = {
  generatedAt: string;
  /** 카탈로그에 없는 상품 — 관리자 화면에서만 등록된 것 */
  products: DbCatalogProduct[];
  /** 카탈로그에 있는 상품의 공식몰 주소를 관리자 화면에서 바꾼 것 (slug → 주소) */
  officialUrls: Record<string, string>;
  /**
   * 보관(archived)한 상품 slug. 사진 폴더 카탈로그에 있는 상품도 수집기가 건너뛴다 —
   * 실측(2026-12-15 룰루레몬 Extra Large Claw Hair Clip): 공식몰 품절로 내린 상품이
   * 카탈로그에 남아 회차당 30페이지인 룰루레몬 수집 자리를 차지했다.
   */
  archived?: string[];
};

const one = <T>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

/**
 * SKU 는 수집기에서 "브랜드 상품코드"로 읽힌다(접두어). 관리자 화면 SKU 는
 * `CANADA-GOOSE-…` 처럼 시작해 `CANADA` 를 상품코드로 오인할 수 있다. 그래서
 * 상품코드로 읽히지 않는 접두어(`DB`, 4자 미만)를 붙인 이름표를 따로 만든다.
 */
function scrapeSku(slug: string, color: string): string {
  const part = (s: string) => s.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toUpperCase() || 'X';
  return `DB-${part(slug)}-${part(color)}`;
}

export function toDbCatalog(
  rows: readonly DbProductRow[],
  catalog: readonly { slug: string; officialUrl: string | null }[],
  now: Date = new Date(),
): DbCatalogFile {
  const known = new Map(catalog.map((p) => [p.slug, p.officialUrl]));
  const products: DbCatalogProduct[] = [];
  const officialUrls: Record<string, string> = {};
  const archived: string[] = [];

  for (const r of rows) {
    if (r.status === 'archived') {
      archived.push(r.slug);
      continue;
    }
    const brandSlug = one(r.brands)?.slug;
    if (!brandSlug) continue;

    if (known.has(r.slug)) {
      // 카탈로그 상품은 주소만 넘긴다. 나머지는 카탈로그가 원본이다.
      if (r.official_url && r.official_url !== known.get(r.slug)) officialUrls[r.slug] = r.official_url;
      continue;
    }

    const active = r.product_variants.filter((v) => v.active);
    const colours = new Map<string, string | null>();
    for (const v of active) {
      const c = v.color?.trim();
      if (!c) continue;
      if (!colours.has(c) || (!colours.get(c) && v.official_url)) colours.set(c, v.official_url);
    }
    const hasUrl = r.official_url || [...colours.values()].some(Boolean);
    // 주소가 하나도 없으면 수집기가 열 곳이 없다 — 넘겨 봐야 "주소 없음"만 쌓인다.
    if (!hasUrl) continue;

    products.push({
      slug: r.slug,
      brandSlug,
      // 공식몰 표기와 대조하므로 영문명이 있으면 그쪽이 낫다
      name: r.name_en?.trim() || r.name,
      gender: r.gender,
      category: r.category,
      originCountry: r.origin_country,
      material: r.material,
      care: r.care,
      officialUrl: r.official_url,
      sizes: [...new Set(active.map((v) => v.size?.trim()).filter((s): s is string => !!s))],
      variants: [...colours].map(([color, officialUrl]) => ({ color, sku: scrapeSku(r.slug, color), officialUrl })),
    });
  }

  return { generatedAt: now.toISOString(), products, officialUrls, archived };
}
