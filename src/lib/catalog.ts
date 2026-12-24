/**
 * 카탈로그 조회. 화면은 이 파일만 보고, 생성 파일을 직접 import하지 않는다.
 *
 * DB를 붙이면 이 함수들의 속만 `store_variants` 뷰 조회로 바꾸면 된다 —
 * 호출하는 쪽은 그대로다. `product_variants` 직접 조회는 원가 노출이다 (PROJECT.md §3.1).
 */
import { CATALOG as GENERATED, type CatalogProduct, type CatalogVariant } from './catalog.generated';
import { koProductName } from './product-name-ko';
import { swatchHex } from './color-swatch';
import { addedAtOf, isNewProduct } from './new-products';
import { isListShot } from './model-card-shots';
import { BRAND_COLUMNS, type CategoryEntry, type Gender } from './nav';
import { type CheckoutLine } from './checkout';
import { isPurchasable, sizePriceOf, withLivePrice, type LivePriceIndex } from './live-price';
import { quoteShipping } from './shipping';
import type { CartLine } from './cart-store';
import type { ProductCardProps } from '@/components/store/product-card';

export type { CatalogProduct, CatalogVariant };

/**
 * 스토어가 보는 카탈로그. 상품명은 한국어 발음 표기로 바꾸고(`아톰 후디`) 영문 원명은 `nameEn` 에 둔다
 * (운영자 요청 2026-12-06, `product-name-ko.ts`). 생성 파일·DB·수집기·관리자는 영문 그대로다.
 *
 * **원가(`cadCents`·`costKrw`)는 여기서 뺀다** (CLAUDE.md 규칙 1). 상품 상세가 상품 객체를 통째로
 * 클라이언트 컴포넌트에 넘기므로, 남겨 두면 HTML 에 원가가 실려 나간다 (실측 2026-12-06).
 * 스토어는 원가를 쓰지 않는다 — 시드·관리자는 생성 파일을 직접 읽는다.
 */
/**
 * 폴로 아동은 공식몰이 Boys · Girls · Baby 로 나눈다. 옷만 봐서는 갈래를 모르고, 같은 이름이
 * 갈래마다 따로 있으며(`Cable-Knit Cotton Sweater` 는 세 갈래), 사이즈 범위도 다르다
 * (남아 2T~XL(18/20) · 여아 2T~XL(16) · 베이비 3M~24M). 그래서 이름 뒤에 붙인다 (운영자 2026-12-15).
 * 표기는 운영자 지정대로 라틴 단수형이다. 이름 자체에 붙여 카드·상세·장바구니·주문이 같은 이름을 쓴다.
 */
const KIDS_LINE: Record<string, string> = { boys: 'Boy', girls: 'Girl', baby: 'Baby' };

export function kidsLineOf(slug: string): string | null {
  const m = /-kids-(boys|girls|baby)$/.exec(slug);
  return m ? KIDS_LINE[m[1]!]! : null;
}

/** 스토어 상품 — 한국어 이름에 영문 원명(`nameEn`)이 붙는다 */
export type StoreProduct = CatalogProduct & { nameEn: string };

const CATALOG: StoreProduct[] = GENERATED.map(({ cadCents: _c, costKrw: _k, ...p }) => ({
  ...p,
  name: [koProductName(p.name), kidsLineOf(p.slug)].filter(Boolean).join(' '),
  nameEn: p.name,
  variants: p.variants.map(({ cadCents: _vc, costKrw: _vk, ...v }) => v),
})) as StoreProduct[];

/**
 * 색상별 판매가. 코치는 소재가 다르면 값이 다르므로 상품 하나에 가격 하나가 아니다.
 * 색상별 값이 없으면 상품 대표가를 쓴다.
 */
export function priceOf(p: CatalogProduct, variant?: CatalogVariant): number {
  return variant?.priceKrw ?? p.priceKrw;
}

/** 한 상품 안에서 색상마다 값이 다른가 */
export function hasVariantPricing(p: CatalogProduct): boolean {
  return new Set(p.variants.map((v) => v.priceKrw ?? p.priceKrw)).size > 1;
}

/**
 * 공식몰 표기 무게가 없는 상품의 대체값. 카테고리 평균이라 어디까지나 추정이다.
 * TODO(data): 남은 브랜드도 실측값으로 교체 (생성 파일 주석 참조)
 */
const FALLBACK_WEIGHT_G: Record<string, number> = {
  outerwear: 650, top: 420, bag: 900, accessory: 150, bottom: 350,
  wallet: 200, shoes: 900,
};

/**
 * 배송비 산정용 무게.
 *
 * 공식몰이 밝힌 값이 있으면 그것을 쓴다 — 아크테릭스는 상품 상세에서 읽어 왔다.
 * 추정값과 실제가 꽤 벌어진다(예: Squamish Hoody는 추정 420g, 실제 123g).
 */
export function weightGOf(p: CatalogProduct): number {
  return p.weightG ?? FALLBACK_WEIGHT_G[p.category] ?? 500;
}

/**
 * 이 상품 한 점의 배송비.
 *
 * 운영자가 상품 등록 화면에서 넣은 값이 우선이고, 없으면 무게 기준 계산값을 쓴다.
 * **`?? `로 판단한다** — 0은 무료배송이라는 뜻이므로 falsy로 다루면 계산값에 덮인다.
 */
export function shippingKrwOf(p: CatalogProduct): number {
  return p.shippingKrw ?? quoteShipping(weightGOf(p)).shippingKrw;
}

/**
 * 상품 카드 props로 변환. 카드는 첫 색상의 대표 이미지를 쓴다.
 *
 * **상품명에 색상을 붙이지 않는다.** 카드 하나가 색상 하나를 뜻하지 않기 때문이다 —
 * 어떤 색이 있는지는 이름이 아니라 컬러칩이 말한다.
 */
export function toCardProps(p: CatalogProduct): ProductCardProps & {
  id: string; category: string; arrivedAt: string; brandSlug: string;
} {
  /*
    대표는 첫 색상의 공식 사진이다. 우리 착용 컷은 `modelShot` 으로 따로 넘기고, 실제로 쓸지는
    그리드가 정한다 — 한 줄에 한 장까지라 순서를 알아야 고를 수 있다 (`model-card-shots.ts`).
    후보가 여럿이면 무작위로 하나 고른다. 목록은 요청마다 그려져 들어올 때마다 바뀐다 (운영자 2026-12-15).
  */
  const v = p.variants[0]!;
  const pool = p.variants.flatMap((x) =>
    (x.modelCardImages ?? []).filter(isListShot).map((src) => ({ v: x, src })),
  );
  const shot = pool.length ? pool[Math.floor(Math.random() * pool.length)]! : null;
  return {
    id: p.slug,
    href: `/products/${p.slug}`,
    imageUrl: v.cardImage,
    // 카드 컷은 detailImages[0] 을 4:5 로 자른 것이라 그다음 컷을 쓴다 — 같은 사진이면 안 바뀐 것처럼 보인다
    hoverUrl: v.detailImages[1],
    imageAlt: `${p.name} ${v.colorKo}`,
    // 착용 컷에 올리면 같은 색상의 공식 사진이 나온다
    modelShot: shot
      ? { src: shot.src, alt: `${p.name} ${shot.v.colorKo} 착용`, hoverUrl: shot.v.cardImage }
      : undefined,
    brand: p.brand,
    brandSlug: p.brandSlug,
    name: p.name,
    priceKrw: p.priceKrw,
    // 한국 정발가를 비교가로 보여준다 — 우리가 만든 할인이 아니라 실제 가격 차이다
    compareAtKrw: p.krRetailKrw && p.krRetailKrw > p.priceKrw ? p.krRetailKrw : undefined,
    colors: colorChips(p),
    category: p.category,
    // 등록일을 아는 상품만 실제 날짜다. 모르는 상품은 첫 입고일로 둔다 — 신상품순에서 뒤로 간다
    arrivedAt: addedAtOf(p.slug) ?? '2026-08-27',
    isNew: isNewProduct(p.slug),
  };
}

/**
 * 카드의 컬러칩. 색 이름과 근사 색을 함께 넘긴다 —
 * 칩만으로 색을 판단하게 두지 않는다 (`swatchHex`의 주석 참고).
 */
export function colorChips(p: CatalogProduct) {
  return p.variants.map((v) => ({ label: v.colorKo, hex: swatchHex(v.color) }));
}

export function allProducts() {
  return CATALOG;
}

/**
 * 브랜드를 번갈아 섞은 순서 — 홈 '전체 상품' 그리드 (운영자 요청 2026-11-16).
 *
 * 카탈로그 파일은 브랜드별로 이어 붙어 있어 아크테릭스가 앞 수십 칸을 다 차지했다. 첫 화면에
 * 아크테릭스만 보이면 다른 브랜드를 취급한다는 사실이 안 보인다. 브랜드마다 한 개씩 돌아가며 놓고,
 * 같은 브랜드 안의 순서는 카탈로그 순서를 지킨다. 무작위로 섞지 않는다 — 새로고침마다 바뀌면
 * 서버·클라이언트 렌더가 어긋나고, 운영자가 "아까 본 상품" 을 다시 못 찾는다.
 */
export function mixedByBrand<T extends { brandSlug: string }>(items: readonly T[]): T[] {
  const queues = new Map<string, T[]>();
  for (const p of items) queues.set(p.brandSlug, [...(queues.get(p.brandSlug) ?? []), p]);
  const out: T[] = [];
  const lists = [...queues.values()];
  for (let i = 0; out.length < items.length; i++) {
    for (const q of lists) if (i < q.length) out.push(q[i]!);
  }
  return out;
}

/**
 * 브랜드 목록의 `전체` 는 성별을 번갈아 놓는다 (운영자 요청 2026-12-15).
 * 카탈로그 순서대로 두면 아동 → 남성 → 여성이 덩어리로 나뉘어 첫 화면이 한 성별뿐이었다.
 * `mixedByBrand` 와 같은 이유로 무작위가 아니라 교차다.
 */
export function mixedByGender<T extends { gender: string }>(items: readonly T[]): T[] {
  const queues = new Map<string, T[]>();
  for (const p of items) queues.set(p.gender, [...(queues.get(p.gender) ?? []), p]);
  const out: T[] = [];
  const lists = [...queues.values()];
  for (let i = 0; out.length < items.length; i++) {
    for (const q of lists) if (i < q.length) out.push(q[i]!);
  }
  return out;
}

/** 브랜드 안에 있는 쇼핑 축. 둘 이상일 때만 성별 줄을 그린다. unisex 는 남녀 양쪽에 센다. */
export function genderTabs(products: readonly { gender: string }[]): Gender[] {
  const has = (g: Gender) =>
    products.some((p) => (g === 'kids' ? p.gender === 'kids' : p.gender === g || p.gender === 'unisex'));
  return (['men', 'women', 'kids'] as const).filter(has);
}

export function byBrand(brandSlug: string) {
  return CATALOG.filter((p) => p.brandSlug === brandSlug);
}

export function byGender(gender: Gender) {
  return filterGender(CATALOG, gender);
}

/**
 * 성별 필터.
 *
 * `unisex` 는 **어른 목록 양쪽에** 나온다 (마이그레이션 20260826000004 주석).
 * 아동 목록에는 나오지 않는다 — 성인 프리 사이즈 옷이 아동 목록에 섞이면 부모가
 * 사이즈를 착각한다. 아동은 어른과 겹치는 축이 아니라 별개의 축이다 (20260830000014).
 */
export function filterGender<T extends { gender: CatalogProduct['gender'] }>(
  items: T[],
  gender: Gender | null,
): T[] {
  if (!gender) return items;
  if (gender === 'kids') return items.filter((p) => p.gender === 'kids');
  return items.filter((p) => p.gender === gender || p.gender === 'unisex');
}

export type MenuBrand = {
  slug: string;
  label: string;
  categories: CategoryEntry[];
};

/**
 * 메가 드롭다운의 내용. **성별마다 다르다** —
 * `Men's`에 여성 숄더백 카테고리를 띄우면 눌렀을 때 빈 목록이 나온다.
 *
 * 상품이 한 점도 없는 브랜드·카테고리는 아예 만들지 않는다 (DESIGN.md §12-8).
 * 라벨과 순서는 nav.ts가 정하고, 존재 여부는 카탈로그가 정한다.
 */
export function brandMenu(gender: Gender): MenuBrand[] {
  const menu: MenuBrand[] = [];

  for (const brand of BRAND_COLUMNS) {
    const products = filterGender(byBrand(brand.slug), gender);
    if (products.length === 0) continue;

    const present = new Set(products.map((p) => p.category));
    const categories = brand.categories.filter((c) => c.value === null || present.has(c.value));
    // `전체` 하나만 남으면 목록이 아니라 링크다 — 그래도 컬럼은 남긴다
    menu.push({ slug: brand.slug, label: brand.label, categories });
  }

  return menu;
}

/** 브랜드 목록의 한 줄 — 홈 `브랜드` 섹션과 헤더 Brands 메뉴가 같이 쓴다 */
export type BrandEntry = { slug: string; label: string; count: number; imageUrl: string };

/**
 * 상품이 있는 브랜드와 그 수, 많은 순. 재고로 거른 목록을 넘겨야 숫자가 목록 화면과 맞는다.
 * 사진은 그 브랜드의 첫 성인 상품이다 — 아기 옷이 브랜드를 대표하면 무엇을 파는지 오해한다.
 */
export function brandIndex(products: readonly CatalogProduct[]): BrandEntry[] {
  return BRAND_COLUMNS.flatMap(({ slug, label }) => {
    const mine = products.filter((p) => p.brandSlug === slug);
    if (mine.length === 0) return [];
    const face = mine.find((p) => p.gender !== 'kids') ?? mine[0]!;
    return [{ slug, label, count: mine.length, imageUrl: face.variants[0]!.cardImage }];
  }).sort((a, b) => b.count - a.count);
}

export type CategoryCount = { value: string; label: string; count: number };

export function categoryCounts(products: CatalogProduct[]): CategoryCount[] {
  return categoryTabs(products).flatMap((t) =>
    t.value === null ? [] : [{ value: t.value, label: t.label, count: products.filter((p) => p.category === t.value).length }],
  );
}

export function findProduct(slug: string) {
  return CATALOG.find((p) => p.slug === slug);
}

/**
 * BEST. TODO(data): featured_rank 또는 판매량으로 교체 (수동 큐레이션 우선).
 *
 * 주문이 없으니 판매량을 알 수 없다. 그래서 **정발가와의 차이가 큰 순**으로 둔다 —
 * 지어낸 인기 순위보다 정직하고, 이 브랜드를 찾는 이유와도 맞는다.
 * 정발가를 아직 확인하지 못한 상품은 뒤로 보낸다.
 */
export function bestSellers<P extends CatalogProduct>(n = 6, pool: readonly P[] = CATALOG as unknown as P[]) {
  const gap = (p: CatalogProduct) => (p.krRetailKrw ? p.krRetailKrw - p.priceKrw : -1);
  // pool — 공식몰 재고로 거른 목록(`withStock`)을 넘기면 빠진 상품 대신 다음 순위가 올라온다
  return [...pool].sort((a, b) => gap(b) - gap(a)).slice(0, n);
}

export type ListSort = 'recommended' | 'price_low' | 'price_high' | 'discount' | 'newest';

/** 목록 정렬. 브랜드·전체·검색·BEST가 같은 규칙을 쓴다. */
export function sortCards<T extends { priceKrw: number; compareAtKrw?: number; arrivedAt: string }>(
  items: T[],
  sort: ListSort,
): T[] {
  const rate = (p: T) => (p.compareAtKrw ? 1 - p.priceKrw / p.compareAtKrw : 0);
  switch (sort) {
    case 'price_low':
      return [...items].sort((a, b) => a.priceKrw - b.priceKrw);
    case 'price_high':
      return [...items].sort((a, b) => b.priceKrw - a.priceKrw);
    case 'discount':
      return [...items].sort((a, b) => rate(b) - rate(a));
    case 'newest':
      return [...items].sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt));
    default:
      return items;
  }
}

/**
 * 검색. 상품명·브랜드·색상(한글/영문)을 본다.
 * 형태소 분석 없이 부분 일치만 한다 — 카탈로그가 48개인 지금은 이걸로 충분하다.
 */
export function searchProducts(query: string): CatalogProduct[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/);
  return CATALOG.filter((p) => {
    const haystack = [
      // 영문으로 검색해도 찾는다 — 공식몰 이름을 아는 손님은 영문으로 친다
      p.name, p.nameEn, p.brand, p.category,
      ...p.variants.flatMap((v) => [v.color, v.colorKo]),
    ].join(' ').toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}

/** 카탈로그에 실제로 존재하는 카테고리만 탭으로 노출한다 */
export function categoryTabs(products: CatalogProduct[]) {
  const LABEL: Record<string, string> = {
    outerwear: '아우터', top: '상의', bottom: '하의', bag: '가방', accessory: '악세서리',
  };
  const present = [...new Set(products.map((p) => p.category))];
  return [
    { value: null, label: '전체' },
    ...present.map((c) => ({ value: c, label: LABEL[c] ?? c })),
  ];
}


/**
 * 장바구니 저장 항목 → 결제 계산용 줄.
 *
 * **가격은 저장소가 아니라 여기서 카탈로그를 다시 읽어 정한다** (docs/IA.md §5-6).
 * 색상까지 맞춰야 값이 맞는다 — 코치는 소재가 다르면 가격이 다르다.
 * 색상 없이 저장된 예전 항목은 첫 색상으로 본다.
 *
 * **서버에서만 부른다** (`cart/resolve-action.ts`) — 카탈로그 파일이 약 2MB 라 브라우저로 보내지 않는다.
 * 장바구니와 결제가 같은 함수를 쓴다. 두 곳에서 따로 계산하면 금액이 갈린다.
 */
export function resolveCartLines(stored: CartLine[], prices: LivePriceIndex | null): CheckoutLine[] {
  return stored.flatMap((line) => {
    const found = findProduct(line.id);
    const p = found && withLivePrice(found, prices);
    if (!p) return []; // 카탈로그에서 사라진 항목은 조용히 제외한다
    const v = p.variants.find((x) => x.color === line.color) ?? p.variants[0]!;
    return [
      {
        id: p.slug,
        slug: p.slug,
        brand: p.brand,
        name: `${p.name} ${v.colorKo}`,
        // 저장된 값 그대로 — 수량 변경·삭제가 이 값으로 줄을 찾는다
        color: line.color ?? null,
        colorIndex: p.variants.indexOf(v),
        imageUrl: v.cardImage,
        imageAlt: `${p.name} ${v.colorKo}`,
        size: line.size,
        qty: line.qty,
        unitPriceKrw: sizePriceOf(p, v, line.size),
        category: p.category,
        // 원산지 미확인이면 CKFTA를 적용하지 않는다 (PROJECT.md §3.3)
        originCountry: p.originCountry ?? '',
        weightG: weightGOf(p),
        shippingKrw: shippingKrwOf(p),
        // 색상 전용 주소가 있으면 그것이 이긴다 — 장바구니는 색상이 확정된 화면이다
        smartstoreUrl: v.smartstoreUrl ?? p.smartstoreUrl,
        // 재고를 못 읽었으면 막지 않는다 — 결제 주문서가 다시 확인한다
        purchasable: isPurchasable(prices, p.slug, v.color, line.size) ?? true,
      },
    ];
  });
}
