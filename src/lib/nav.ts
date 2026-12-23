/**
 * 내비게이션 구조. 라우트와 라벨의 단일 출처다.
 *
 * 상단 축은 성별·큐레이션이고, 브랜드는 드롭다운의 컬럼으로 들어간다.
 * 홈은 여전히 브랜드 3분할이다 — 홈은 "무엇을 파는가"를 보여주고,
 * 내비게이션은 "어떻게 찾는가"를 맡는다 (docs/IA.md §2).
 */

/**
 * 쇼핑 축. `unisex` 는 여기 없다 — 그건 상품의 속성이지 고객이 고르는 축이 아니다.
 * `kids` 는 어른 축과 겹치지 않는다: unisex 상품이 아동 목록에 나오지 않는다 (`filterGender`).
 */
export type Gender = 'men' | 'women' | 'kids';

/** 화면에 쓰는 표기. 잡지 목차 레지스터라 라틴이다 (DESIGN.md §3). */
export const GENDER_LABEL: Record<Gender, string> = {
  men: "Men's",
  women: "Women's",
  kids: 'Kids',
};

/**
 * URL 검색 파라미터 → 쇼핑 축. 모르는 값은 null(= 전체)이다.
 *
 * 목록 페이지 셋이 각자 파싱하다가 값이 셋으로 늘었다. 한 곳에서 하지 않으면
 * `?gender=kids` 를 아는 페이지와 모르는 페이지가 갈린다.
 */
export function parseGender(value: unknown): Gender | null {
  return value === 'men' || value === 'women' || value === 'kids' ? value : null;
}

/** 카테고리는 브랜드마다 다르다. 코치에 `아우터`를, 아크테릭스에 `지갑`을 두지 않는다. */
export type CategoryEntry = { label: string; value: string | null };

export type BrandColumn = {
  slug: string;
  /** 드롭다운 컬럼 헤더. 브랜드 공식 표기를 그대로 쓴다 (`lululemon` 소문자, `Arc'teryx` 아포스트로피) */
  label: string;
  /**
   * 헤더 3행처럼 조밀한 줄에서 쓰는 짧은 표기.
   * `Polo Ralph Lauren`을 7개 브랜드와 한 줄에 세우면 줄이 넘친다 — 없으면 `label`을 쓴다.
   */
  short?: string;
  categories: CategoryEntry[];
  /** 아직 매입하지 않은 브랜드. 목록은 열어 두되 빈 상태를 그대로 쓴다 (DESIGN.md §12-8) */
  comingSoon?: boolean;
};

const APPAREL: CategoryEntry[] = [
  { label: '전체', value: null },
  { label: '아우터', value: 'outerwear' },
  { label: '상의', value: 'top' },
  { label: '하의', value: 'bottom' },
  { label: '악세서리', value: 'accessory' },
];

const LEATHER_GOODS: CategoryEntry[] = [
  { label: '전체', value: null },
  { label: '가방', value: 'bag' },
  { label: '지갑', value: 'wallet' },
  { label: '신발', value: 'shoes' },
  { label: '악세서리', value: 'accessory' },
];

/** 아우터가 주력인 브랜드. 하의를 두지 않는다 — 없는 카테고리를 열어 두지 않는다 */
const OUTERWEAR_LED: CategoryEntry[] = [
  { label: '전체', value: null },
  { label: '아우터', value: 'outerwear' },
  { label: '상의', value: 'top' },
  { label: '악세서리', value: 'accessory' },
];

/** 가방이 전부인 브랜드. 의류 칸을 열어 두면 늘 비어 있는 목록이 생긴다 */
const BAGS: CategoryEntry[] = [
  { label: '전체', value: null },
  { label: '가방', value: 'bag' },
  { label: '악세서리', value: 'accessory' },
];

export const BRAND_COLUMNS: BrandColumn[] = [
  { slug: 'arcteryx', label: "Arc'teryx", categories: APPAREL },
  { slug: 'canada-goose', label: 'Canada Goose', categories: OUTERWEAR_LED },
  { slug: 'nobis', label: 'Nobis', categories: OUTERWEAR_LED },
  { slug: 'polo', label: 'Polo Ralph Lauren', short: 'Polo', categories: APPAREL },
  { slug: 'lululemon', label: 'lululemon', categories: APPAREL },
  { slug: 'alo', label: 'Alo Yoga', short: 'Alo', categories: APPAREL },
  { slug: 'coach', label: 'Coach', categories: LEATHER_GOODS },
  // 재고는 확장(사람의 브라우저)으로만 들어온다 — 공식몰이 서버 요청을 막는다
  { slug: 'tumi', label: 'TUMI', categories: BAGS, comingSoon: true },
  { slug: 'tommy', label: 'Tommy Hilfiger', short: 'Tommy', categories: APPAREL, comingSoon: true },
];

/** 헤더 3행·푸터처럼 좁은 줄에서 쓰는 표기 */
export function brandShort(brand: BrandColumn): string {
  return brand.short ?? brand.label;
}

/** 브랜드·성별·카테고리를 URL 검색 파라미터로 조합한다 (docs/IA.md §4). */
export function brandHref(slug: string, gender?: Gender, category?: string | null): string {
  const params = new URLSearchParams();
  if (gender) params.set('gender', gender);
  if (category) params.set('category', category);
  const query = params.toString();
  return `/brands/${slug}${query ? `?${query}` : ''}`;
}

/**
 * 헤더 한 줄. `menu` 가 있으면 펼쳐지는 패널이 있다 —
 *   gender  그 성별에 상품이 있는 브랜드 × 카테고리
 *   brands  브랜드 목록과 카테고리, 각각의 상품 수
 */
export const PRIMARY_NAV = [
  { key: 'women', label: "Women's", href: '/shop?gender=women', menu: 'gender', gender: 'women' },
  { key: 'men', label: "Men's", href: '/shop?gender=men', menu: 'gender', gender: 'men' },
  { key: 'kids', label: 'Kids', href: '/shop?gender=kids', menu: 'gender', gender: 'kids' },
  { key: 'brands', label: 'Brands', href: '/#brands', menu: 'brands' },
  { key: 'best', label: 'BEST', href: '/best', menu: null },
] as const;
