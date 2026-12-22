/**
 * 새 상품이 **이미 등록된 상품인지** 가린다. 등록 세 갈래(신규상품.txt · 관리자 화면 대기열 ·
 * 폴더 받아 적기)가 모두 이 판정 하나를 쓴다.
 *
 * ## 기준은 스타일 코드다 (주소·이름이 아니라)
 * - 주소는 같은 상품도 여러 개다 — 본몰/아울렛, 검색 결과에서 연 주소(`#…&q=…`).
 * - 이름은 다른 상품도 같다 — 실측(2026-11-14): 같은 이름 11쌍이 전부 서로 다른 상품이었다
 *   (남녀 따로 · Brooklyn 28/34 · 폴로 울캐시미어 스웨터 100066187 / 625239).
 * 그래서 코드가 같으면 같은 상품, 코드가 다르면 이름이 같아도 다른 상품으로 본다.
 * 코드가 없는 브랜드(룰루레몬)는 주소의 상품 번호(`prod11440065`)가 코드 역할을 한다.
 *
 * ## 이름 충돌은 브랜드마다 다르게 본다
 * - 아크테릭스 · 코치는 **같은 이름 = 한 상품**이 의도된 모양이다(아울렛 세대, 코치는 색상마다
 *   스타일 코드가 다르다). 이 둘은 이름 충돌을 따지지 않는다.
 * - 캐나다구스는 디스크마다 코드 꼬리가 다르다(2081M · 2081MB). 꼬리를 떼고 비교한다.
 */
import { BRANDS, toBrandKey } from '../config/brands.ts';
import type { BrandKey } from '../core/types.ts';
import { colourKey } from '../stock/colours.ts';
import { brandFromUrl } from '../stock/import.ts';

/** 판정에 필요한 만큼만. 카탈로그 상품(CatalogProduct)과 관리자 화면 상품이 둘 다 들어온다. */
export type KnownProduct = {
  slug: string;
  brandSlug: string;
  name: string;
  gender: string;
  officialUrl: string | null;
  variants: Array<{ sku: string; color: string; officialUrl?: string | null }>;
};

export type Existing = {
  product: KnownProduct;
  /** 무엇으로 알아봤나 — 알림 문구에 쓴다 */
  by: 'code' | 'url';
};

/** 이름이 같은데 코드가 다른 상품 — 합치지 않고 사람에게 묻는다. */
export type NameClash = { product: KnownProduct; theirCodes: string[] };

/** 이름 충돌을 따지지 않는 브랜드 (위 주석) */
const SAME_NAME_IS_SAME_PRODUCT = new Set<BrandKey>(['arcteryx', 'coach']);

/**
 * 비교용 코드. 대문자로 맞추고, 캐나다구스는 디스크 꼬리를 뗀다.
 *   2081MB → 2081M · 3802WB → 3802W · 1101WW → 1101W · 4554K → 4554K
 */
export function codeKey(brand: BrandKey, code: string | null | undefined): string | null {
  const c = (code ?? '').trim().toUpperCase();
  if (!c) return null;
  if (brand === 'canadagoose') return c.match(/^(\d{4}[A-Z])/)?.[1] ?? c;
  return c;
}

/** 카탈로그 SKU(`${스타일코드}-${색상}`)의 코드 부분. 코드가 없는 브랜드는 브랜드명이 들어가 있다. */
function skuCode(brand: BrandKey, sku: string): string | null {
  const head = sku.split('-')[0] ?? '';
  if (!head || head.toLowerCase() === brand || head.toLowerCase() === BRANDS[brand].key) return null;
  if (/^[A-Z]+$/.test(head) && head.length > 6) return null; // `LULULEMON` 같은 자리표시
  return head;
}

/** 이 상품이 가진 코드 전부 — SKU 와 공식몰 주소 양쪽에서. */
export function codesOf(brand: BrandKey, p: KnownProduct): Set<string> {
  const out = new Set<string>();
  const fromUrl = BRANDS[brand].ca.productCodeFromUrl;
  const add = (c: string | null | undefined) => {
    const k = codeKey(brand, c);
    if (k) out.add(k);
  };
  for (const v of p.variants) {
    add(skuCode(brand, v.sku));
    if (v.officialUrl && fromUrl) add(fromUrl(v.officialUrl));
  }
  if (p.officialUrl && fromUrl) add(fromUrl(p.officialUrl));
  return out;
}

/** 주소가 색상을 고르는가 — 그러면 같은 코드라도 다른 색상일 수 있다 (캐나다구스 `?variant=`). */
export function urlSelectsColour(url: string): boolean {
  return /[?&](variant|color|colour|dwvar_?[^=&]*colou?r[^=&]*)=/i.test(url);
}

const normName = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(men'?s|women'?s)\b/g, '')
    .replace(/\s+(black|classic|tonal|white)?\s*dis[ck]$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export type Verdict = {
  existing: Existing | null;
  /** 같은 코드의 상품이 있고 이 색상도 이미 있다 */
  colourKnown: boolean;
  clash: NameClash | null;
};

/**
 * @param url    받으려는 상품 페이지
 * @param code   그 페이지의 스타일 코드. 모르면 주소에서 읽는다.
 * @param name   상품명(디스크 표기 포함 그대로). 이름 충돌을 볼 때만 쓴다.
 * @param colour 받으려는 색상. 있으면 "이 색상도 이미 있나"까지 본다.
 */
export function judgeNewProduct(
  known: readonly KnownProduct[],
  input: {
    url: string;
    code?: string | null;
    name?: string | null;
    colour?: string | null;
    /** 카탈로그 표기(men · women · kids). 이름 충돌은 같은 성별 안에서만 본다 — 남녀 같은 이름은 다른 상품이다 */
    gender?: string | null;
  },
): Verdict {
  const none: Verdict = { existing: null, colourKnown: false, clash: null };
  const brand = brandFromUrl(input.url);
  if (!brand) return none;

  const code = codeKey(brand, input.code ?? BRANDS[brand].ca.productCodeFromUrl?.(input.url) ?? null);
  const mine = known.filter((p) => toBrandKey(p.brandSlug) === brand);

  // 1) 코드
  let existing: Existing | null = null;
  if (code) {
    const hit = mine.find((p) => codesOf(brand, p).has(code));
    if (hit) existing = { product: hit, by: 'code' };
  }
  // 2) 주소 — 검색·추적 꼬리를 뗀 같은 페이지 (colourKey)
  if (!existing) {
    const key = colourKey(input.url).toLowerCase();
    const hit = mine.find((p) =>
      [p.officialUrl, ...p.variants.map((v) => v.officialUrl)].some(
        (u) => !!u && colourKey(u).toLowerCase() === key,
      ),
    );
    if (hit) existing = { product: hit, by: 'url' };
  }

  const colour = (input.colour ?? '').trim().toLowerCase();
  const colourKnown =
    !!existing && !!colour && existing.product.variants.some((v) => v.color.trim().toLowerCase() === colour);

  // 3) 이름 충돌 — 같은 이름인데 코드가 다르다
  let clash: NameClash | null = null;
  if (!existing && code && input.name && !SAME_NAME_IS_SAME_PRODUCT.has(brand)) {
    const want = normName(input.name);
    const g = input.gender ?? null;
    const same = mine.find(
      (p) => normName(p.name) === want && (!g || p.gender === g || p.gender === 'unisex'),
    );
    if (same) {
      const theirs = [...codesOf(brand, same)];
      if (theirs.length > 0 && !theirs.includes(code)) clash = { product: same, theirCodes: theirs };
    }
  }

  return { existing, colourKnown, clash };
}
