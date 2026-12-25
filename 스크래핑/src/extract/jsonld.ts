/**
 * JSON-LD 상품 추출기.
 *
 * 7개 브랜드는 서로 다른 커머스 플랫폼 위에 있지만(SFCC, 자체 Next.js, Cafe24 등),
 * SEO 때문에 대부분 schema.org Product / ProductGroup 을 심어 둔다.
 * 브랜드별 CSS 셀렉터를 7벌 유지하는 대신 이 한 경로를 1순위로 쓰고,
 * 실패한 브랜드만 어댑터에서 개별 처리한다. → 마크업 변경에 대한 내성이 가장 높다.
 *
 * (검증: arcteryx.com/ca/en PDP 는 ProductGroup + hasVariant 로
 *  sku / gtin14 / color / size / CAD 가격 / availability 를 전부 노출한다.)
 */
import type { Availability, Variant } from '../core/types.ts';
import { parseAvailability, parseCadCents, parseKrw } from './price.ts';

type Json = Record<string, unknown>;

const SCRIPT_RX = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

/** HTML 안의 모든 ld+json 블록을 파싱한다. 깨진 블록 하나가 전체를 막지 않는다. */
export function parseJsonLdBlocks(html: string): Json[] {
  const out: Json[] = [];
  for (const m of html.matchAll(SCRIPT_RX)) {
    const raw = m[1];
    if (!raw) continue;
    try {
      // 일부 사이트는 <!-- --> 로 감싸거나 후행 세미콜론을 붙인다.
      const cleaned = raw
        .replace(/^\s*<!--/, '')
        .replace(/-->\s*$/, '')
        .trim()
        .replace(/;\s*$/, '');
      const parsed: unknown = JSON.parse(cleaned);
      for (const node of flatten(parsed)) out.push(node);
    } catch {
      // 파싱 실패는 흔하다(광고 태그 등). 조용히 건너뛴다.
    }
  }
  return out;
}

/** @graph, 배열, 중첩을 평탄화한다. */
function flatten(value: unknown, depth = 0): Json[] {
  if (depth > 4 || value === null || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap((v) => flatten(v, depth + 1));

  const obj = value as Json;
  const out: Json[] = [obj];
  const graph = obj['@graph'];
  if (graph) out.push(...flatten(graph, depth + 1));
  return out;
}

const typeOf = (node: Json): string[] => {
  const t = node['@type'];
  if (typeof t === 'string') return [t];
  if (Array.isArray(t)) return t.filter((x): x is string => typeof x === 'string');
  return [];
};

const isProductish = (node: Json) =>
  typeOf(node).some((t) => t === 'Product' || t === 'ProductGroup' || t === 'ProductModel');

const str = (v: unknown): string | null => {
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number') return String(v);
  if (v && typeof v === 'object') {
    const o = v as Json;
    const inner = o.name ?? o['@id'] ?? o.value;
    if (typeof inner === 'string') return inner.trim() || null;
  }
  return null;
};

/**
 * variant 의 size. 문자열이 보통이지만 룰루레몬은 기장이 있는 상품에서 배열로 준다 —
 *   size: ["8", { "@type": "SizeSpecification", hasMeasurement: { name: "inseam", value: "25" } }]
 * 예전엔 str() 이 배열을 못 읽어 Align 팬츠 594칸이 전부 사이즈 미확인('-')이 됐다 (실측 2026-11-20).
 * 배열이면 앞에서부터 처음 읽히는 값을 쓴다. 기장은 상품(25"/28")이 이미 갈라 놓았다.
 */
const sizeOf = (v: unknown): string | null => (Array.isArray(v) ? (v.map(str).find(Boolean) ?? null) : str(v));

/** offers 는 Offer | AggregateOffer | Offer[] 중 무엇이든 올 수 있다. */
type OfferInfo = {
  currency: string | null;
  priceMinorCad: number | null;
  priceKrw: number | null;
  availability: Availability;
};

function readOffer(offers: unknown): OfferInfo {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : [];
  let currency: string | null = null;
  let availability: Availability = 'unknown';
  let rawPrice: unknown = null;

  for (const o of list) {
    if (!o || typeof o !== 'object') continue;
    const off = o as Json;

    // AggregateOffer 는 lowPrice 를 쓴다. 안쪽 offers 도 살펴본다.
    const nested = off.offers;
    if (nested && !off.price && !off.lowPrice) {
      const inner = readOffer(nested);
      if (inner.currency) return inner;
    }

    currency ??= str(off.priceCurrency);
    const p = off.price ?? off.lowPrice ?? (off.priceSpecification as Json | undefined)?.price;
    if (p !== undefined && p !== null && rawPrice === null) rawPrice = p;

    const av = parseAvailability(str(off.availability));
    // 여러 offer 중 하나라도 재고가 있으면 그 상품은 구매 가능하다.
    if (av === 'in_stock' || availability === 'unknown') availability = av;
  }

  const priceStr = typeof rawPrice === 'number' ? rawPrice : str(rawPrice);
  return {
    currency,
    priceMinorCad: currency === 'CAD' ? parseCadCents(priceStr) : null,
    priceKrw: currency === 'KRW' ? parseKrw(priceStr) : null,
    availability,
  };
}

export type JsonLdProduct = {
  name: string;
  productCode: string | null;
  category: string | null;
  currency: string | null;
  /** 요청한 지역 통화 기준 minor unit (CAD=cent, KRW=원) */
  priceMinor: number | null;
  listPriceMinor: number | null;
  availability: Availability;
  releaseDate: string | null;
  originCountryHint: string | null;
  imageUrl: string | null;
  variants: Variant[];
};

const firstImage = (v: unknown): string | null => {
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return firstImage(v[0]);
  if (v && typeof v === 'object') return str((v as Json).url ?? (v as Json).contentUrl);
  return null;
};

/**
 * 원산지 힌트. 실물 라벨이 아니므로 CKFTA 판정에 그대로 쓰면 안 된다 (CLAUDE.md 규칙 5).
 * 리포트에는 "확인 필요" 표시와 함께 참고값으로만 싣는다.
 */
function originHint(node: Json): string | null {
  const direct = str(node.countryOfOrigin) ?? str(node.countryOfAssembly);
  if (direct) return direct;

  const desc = `${str(node.description) ?? ''} ${str(node.material) ?? ''}`;
  const m = desc.match(/\b(?:made|assembled|manufactured)\s+in\s+([A-Z][a-zA-Z ]{2,24})/i);
  return m?.[1]?.trim() ?? null;
}

function readVariants(node: Json, expected: 'CAD' | 'KRW'): Variant[] {
  const raw = node.hasVariant;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out: Variant[] = [];
  const groupName = str(node.name);

  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    const vn = v as Json;
    const offer = readOffer(vn.offers);
    if (offer.currency && offer.currency !== expected) continue; // 통화 불일치분은 버린다

    let color = str(vn.color);
    let size = sizeOf(vn.size);
    let colourCode: string | null = null;
    /*
     * 색상·사이즈 칸이 비어 있으면 **이름에서** 읽는다.
     *
     * 캐나다구스가 2026-10 Shopify 로 옮기면서 variant 가 이렇게 바뀌었다 —
     *   { name: "Freestyle Crew Vest Black Disc - Nrth Star Wh 9433 / XS",
     *     offers: { availability: "OutOfStock" } }
     * color·size 칸이 없다. 이걸 못 읽어서 **사이트가 품절이라고 적은 111칸**이
     * 색상도 사이즈도 없는 행으로 흩어졌고, 화면이 그 자리를 "재고 있음"으로 채웠다.
     */
    if (!color && !size) {
      const opts = optionsFromName(str(vn.name), groupName);
      if (opts) ({ color, size, colourCode } = opts);
    }

    out.push({
      sku: str(vn.sku) ?? str(vn.mpn),
      gtin: str(vn.gtin14) ?? str(vn.gtin13) ?? str(vn.gtin) ?? null,
      color,
      size,
      priceMinor: expected === 'CAD' ? offer.priceMinorCad : offer.priceKrw,
      listPriceMinor: null,
      availability: offer.availability,
      imageUrl: firstImage(vn.image),
      ...(colourCode ? { colourCode } : {}),
    });
  }
  return out;
}

/**
 * 옵션 값 가운데 사이즈로 보이는 것. 의류·신발·허리 치수와 단일 사이즈 표기.
 *
 * `2-3` · `4-5` · `6-7` 은 캐나다구스 아동(2~7세) 사이즈다. 빠져 있어서 이름 전체를 못 믿고
 * 색상까지 비웠다 — 아동 3개 상품이 매번 읽히면서도 재고에 한 번도 안 붙었다 (실측 2026-12-25).
 */
const SIZE_PART =
  /^(?:XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL|[2-4]XS|\d{1,2}-\d{1,2}|\d{1,2}(?:\.5)?|\d{2}[RSLT]|O\/S|OS|ONE ?SIZE)$/i;

/**
 * Shopify 식 variant 이름 `"<상품명> - <옵션1> / <옵션2>"` 을 색상·사이즈로 가른다.
 *
 * 어느 칸이 사이즈인지는 **모양으로** 정한다. 옵션 순서는 상점마다 다르다.
 * 사이즈처럼 생긴 칸이 없으면 색상만 돌려준다 — 짐작으로 사이즈를 만들지 않는다.
 *
 * 색상 끝의 숫자는 색상 코드다(`Nrth Star Wh 9433`, `Black 61`). 떼어 둔다 —
 * 화면은 `Nrth Star Wh` 라고만 쓰므로, 붙여 두면 화면 값과 한 줄로 합쳐지지 않는다.
 */
export function optionsFromName(
  name: string | null,
  groupName: string | null,
): { color: string | null; size: string | null; colourCode: string | null } | null {
  if (!name) return null;
  let rest: string | null = null;
  if (groupName && name.startsWith(`${groupName} - `)) rest = name.slice(groupName.length + 3);
  else if (name.includes(' - ')) rest = name.slice(name.lastIndexOf(' - ') + 3);
  if (!rest) return null;

  const parts = rest.split(' / ').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  /*
   * **사이즈 칸이 있어야만** 이름을 믿는다. 없으면 `"Beta Jacket - Men's"` 같은
   * 상품명 꼬리를 색상으로 만들어 낸다 — 없던 색상 줄이 생기는 쪽이다.
   * Shopify 단일 variant 의 `Default Title` 도 같은 이유로 색상이 아니다.
   */
  const sizeAt = parts.map((p) => SIZE_PART.test(p)).lastIndexOf(true);
  if (sizeAt < 0) return null;
  const size = parts[sizeAt]!;
  const other = parts.find((_, i) => i !== sizeAt) ?? null;
  const colourRaw = other && !/^default title$/i.test(other) ? other : null;

  const m = colourRaw ? /^(.*\S)\s+(\d{2,5})$/.exec(colourRaw) : null;
  return {
    color: m ? m[1]! : colourRaw,
    size,
    colourCode: m ? m[2]! : null,
  };
}

/**
 * 색상·사이즈가 둘 다 없는 "대표 항목"을 걸러낸다.
 *
 * 랄프로렌은 hasVariant 첫 자리에 상품 자신을 넣는다 — sku 는 있지만 color/size 가 없다.
 * 이건 구매 단위가 아니라 상품 그 자체라서, 남겨 두면 매트릭스에 빈 행이 하나 생기고
 * variant 수도 실제보다 하나 많게 센다.
 *
 * 단, 색상·사이즈 개념이 없는 상품(가방·지갑)은 모든 variant 가 그 모양이므로
 * 하나라도 색상·사이즈를 가진 variant 가 있을 때만 걸러낸다.
 */
function dropRepresentative(variants: Variant[]): Variant[] {
  const hasReal = variants.some((v) => v.color || v.size);
  if (!hasReal) return variants;
  return variants.filter((v) => v.color || v.size);
}

/**
 * `"Canada Goose Crofton EnduraLuxe Vest (Men, Black, XXL)"` 에서 `Black` 을 캔다.
 *
 * 끝 괄호의 마지막 칸이 그 offer 의 사이즈와 같을 때만, 그 앞 칸을 색상으로 본다.
 * 조건을 달지 않으면 색상 축이 없는 `"(Men, XXL)"` 에서 `Men` 을 색상이라고 답한다.
 */
function colourFromName(name: string | null, size: string | null): string | null {
  if (!name || !size) return null;
  const m = /\(([^()]*)\)\s*$/.exec(name);
  if (!m) return null;
  const parts = m[1]!.split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  if (parts[parts.length - 1]!.toLowerCase() !== size.toLowerCase()) return null;
  return parts[parts.length - 2] || null;
}

/**
 * 색상 축이 진짜 있는지 확인하고, 아니면 색상을 지운다.
 *
 * 한 사이즈가 두 번 이상 나오면 다른 축(색상)이 있다는 뜻이다. 전부 한 번씩이면
 * 그 페이지엔 색상이 하나뿐이므로, 이름에서 캔 값은 색상이 아닐 수 있다
 * (성별·카테고리 같은 것). 그때는 비워 두고 URL·카탈로그가 판단하게 둔다.
 *
 * 한계: 색상마다 사이즈가 겹치지 않는 상품(A=XS·S, B=M·L)은 색상을 못 가른다.
 * 드물고, 못 가르면 예전처럼 색상 없이 남을 뿐이라 재고 자체는 잃지 않는다.
 */
function confirmColourAxis(variants: Variant[]): Variant[] {
  const seen = new Set<string>();
  let repeated = false;
  for (const v of variants) {
    const k = (v.size ?? '').toLowerCase();
    if (!k) continue;
    if (seen.has(k)) { repeated = true; break; }
    seen.add(k);
  }
  return repeated ? variants : variants.map((v) => ({ ...v, color: null }));
}

/**
 * `offers` 배열 하나하나를 variant 로 세운다.
 *
 * 캐나다구스는 `hasVariant` 를 쓰지 않는다. 평범한 `Product` 에 offer 를 사이즈 수만큼
 * 달고, 사이즈는 offer 안 `additionalProperty` 에 `{name:'size', value:'XXL'}` 로 넣는다.
 * `hasVariant` 만 보면 offer 배열이 **하나로 접혀** 사이즈 없는 행 하나가 남고,
 * 그 상품은 "재고를 못 받았다"로 조용히 빠진다 — 실측으로 8개 상품이 그랬다.
 */
function readOfferVariants(node: Json, expected: 'CAD' | 'KRW'): Variant[] {
  const list = Array.isArray(node.offers) ? node.offers : [];
  if (list.length < 2) return []; // 하나뿐이면 기존 단일 상품 경로가 맞다

  const out: Variant[] = [];
  for (const o of list) {
    if (!o || typeof o !== 'object') continue;
    const off = o as Json;
    const props = Array.isArray(off.additionalProperty)
      ? off.additionalProperty
      : off.additionalProperty
        ? [off.additionalProperty]
        : [];

    let size: string | null = null;
    let color: string | null = null;
    for (const raw of props) {
      if (!raw || typeof raw !== 'object') continue;
      const pv = raw as Json;
      const key = (str(pv.name) ?? '').toLowerCase();
      const value = str(pv.value);
      if (!value) continue;
      if (key === 'size') size ??= value;
      else if (key === 'color' || key === 'colour') color ??= value;
    }
    // 색상이 따로 없으면 이름 끝 괄호에서 캔다 — "…(Men, Black, XXL)"
    color ??= colourFromName(str(off.name), size);
    if (!size && !color) continue; // 사이즈도 색상도 없으면 구매 단위가 아니다

    const one = readOffer(off);
    if (one.currency && one.currency !== expected) continue;

    out.push({
      sku: str(off.sku) ?? str(off.mpn) ?? null,
      gtin: str(off.gtin14) ?? str(off.gtin13) ?? str(off.gtin) ?? null,
      color,
      size,
      priceMinor: expected === 'CAD' ? one.priceMinorCad : one.priceKrw,
      listPriceMinor: null,
      availability: one.availability,
      imageUrl: null,
    });
  }
  return confirmColourAxis(out);
}

/**
 * HTML 에서 상품 1건을 뽑는다. 없으면 null.
 * @param expected 이 페이지에서 나와야 하는 통화. 다르면 수집분을 무효 처리한다.
 */
export type ExtractOptions = {
  /**
   * 같은 페이지의 다른 ProductGroup 의 variant 도 싣는다 (Coach 전용, 2026-12-22).
   *
   * Coach 페이지의 색상 칸(스와치)은 스타일코드가 다른 형제 상품들이다 — Teri Mini Crossbody
   * 페이지에 CDP30·CW323·CFQ23… 이 각자 ProductGroup 으로 실린다. 우리 카탈로그도 한 상품에
   * 여러 스타일코드의 색상을 묶어 두고, link.ts 는 행마다 **SKU 의 스타일코드**로 붙인다.
   * 그래서 첫 그룹만 읽으면 나머지 스타일의 우리 색상이 '페이지에서 빠짐' → 단종으로 잘못 적혔다.
   *
   * 다른 브랜드에는 켜지 않는다 — 상품코드가 페이지 단위라, 추천 상품의 'Black' 이
   * 우리 상품의 Black 에 붙는다.
   */
  siblingGroups?: boolean;
};

export function extractProduct(html: string, expected: 'CAD' | 'KRW', opts: ExtractOptions = {}): JsonLdProduct | null {
  return extractProductFromNodes(parseJsonLdBlocks(html), expected, opts);
}

/**
 * 이미 파싱된 JSON-LD 노드에서 상품을 뽑는다.
 *
 * 북마클릿이 브라우저에서 걷어 온 JSON-LD 도 이 함수를 그대로 탄다.
 * 수집 경로가 둘이어도 해석은 한 곳에서만 한다 — 아니면 반드시 갈라진다.
 */
export function extractProductFromNodes(
  raw: Array<Record<string, unknown>>,
  expected: 'CAD' | 'KRW',
  opts: ExtractOptions = {},
): JsonLdProduct | null {
  const nodes = raw.filter(isProductish);
  if (nodes.length === 0) return null;

  // ProductGroup 이 variant 정보를 갖고 있으므로 우선한다.
  const node =
    nodes.find((n) => typeOf(n).includes('ProductGroup') && n.hasVariant) ??
    nodes.find((n) => typeOf(n).includes('ProductGroup')) ??
    nodes[0];
  if (!node) return null;

  let variants = dropRepresentative(readVariants(node, expected));
  // hasVariant 가 없으면 offers 배열이 곧 variant 목록인 사이트가 있다 (캐나다구스)
  if (variants.length === 0) variants = dropRepresentative(readOfferVariants(node, expected));
  const groupOffer = readOffer(node.offers);

  /*
   * 빈 ProductGroup 옆의 쌍둥이 Product (Coach, 실측 2026-12-22).
   *
   * Coach 는 그 상품의 색상이 전부 품절이면 자기 ProductGroup 의 hasVariant 를 `[]` 로 비우고,
   * 대표 색상 하나를 따로 `Product`(sku "CDP30 IMBLK", offers OutOfStock)로 싣는다.
   * 그룹만 보면 variant 가 없어 '수집 실패' 로 남았다 — 7개 상품이 몇 주째 그랬다.
   * 같은 스타일코드(productGroupID)로 시작하는 sku 의 Product 만 쓴다. 같은 페이지의 다른
   * ProductGroup 은 형제 스타일(색상 칸, CW323 등)이라 대표 상품 대신 쓰지 않는다 —
   * 코치는 아래 siblingGroups 로 행만 보탠다.
   */
  let solo: Json = node;
  const groupId = str(node.productGroupID);
  if (variants.length === 0 && groupId && typeOf(node).includes('ProductGroup')) {
    const twin = nodes.find((n) => {
      if (n === node || typeOf(n).includes('ProductGroup')) return false;
      const code = str(n.sku) ?? str(n.mpn) ?? str(n.productID);
      return code !== null && (code === groupId || code.startsWith(`${groupId} `));
    });
    if (twin) solo = twin;
  }
  const soloOffer = solo === node ? groupOffer : readOffer(solo.offers);

  /*
   * hasVariant 가 없는 단일 상품.
   *
   * 색상·사이즈가 하나뿐인 상품(가방, 단일 컬러웨이 의류)이나 @graph 안에 실린
   * 평범한 Product 는 variant 배열 없이 노드 자신에 offer 를 단다.
   * 이걸 "variant 없음 = 수집 실패"로 처리하면 멀쩡한 상품이 통째로 버려진다.
   * 노드 자신을 variant 하나로 세워 준다.
   */
  if (variants.length === 0 && (soloOffer.priceMinorCad !== null || soloOffer.priceKrw !== null)) {
    if (!soloOffer.currency || soloOffer.currency === expected) {
      variants = [
        {
          sku: str(solo.sku) ?? str(solo.mpn),
          gtin: str(solo.gtin14) ?? str(solo.gtin13) ?? str(solo.gtin12) ?? str(solo.gtin) ?? null,
          color: str(solo.color),
          size: sizeOf(solo.size),
          priceMinor: expected === 'CAD' ? soloOffer.priceMinorCad : soloOffer.priceKrw,
          listPriceMinor: null,
          availability: soloOffer.availability,
          imageUrl: firstImage(solo.image),
        },
      ];
    }
  }

  /*
   * 형제 스타일 (ExtractOptions.siblingGroups). 대표가·정가·상품 재고 판단은 이 상품 자신의
   * variant 로만 한다 — 형제 가격이 섞이면 없는 세일을 지어낸다. 행 단위 재고만 보탠다.
   */
  const ownVariants = variants;
  if (opts.siblingGroups) {
    const seen = new Set(variants.map((v) => v.sku).filter(Boolean));
    for (const n of nodes) {
      if (n === node || !typeOf(n).includes('ProductGroup')) continue;
      for (const v of dropRepresentative(readVariants(n, expected))) {
        if (v.sku && seen.has(v.sku)) continue;
        if (v.sku) seen.add(v.sku);
        variants = [...variants, v];
      }
    }
  }

  // 대표가 = 실제로 살 수 있는 최저 variant 가. variant 가 없으면 그룹 offer 를 쓴다.
  const variantPrices = ownVariants
    .map((v) => v.priceMinor)
    .filter((p): p is number => typeof p === 'number' && p > 0);

  const groupPrice = expected === 'CAD' ? groupOffer.priceMinorCad : groupOffer.priceKrw;

  const priceMinor = variantPrices.length > 0 ? Math.min(...variantPrices) : groupPrice;

  /*
   * 정가 판별 — 그룹 offer 만 근거로 삼는다.
   *
   * Coach 는 ProductGroup.offers 에 정가(CA$360)를 두고 개별 variant 에 세일가(CA$180)를 싣는다.
   * 최저가만 보면 "48% 싸다"가 특정 컬러웨이 세일이라는 걸 놓치므로 정가를 함께 남긴다.
   *
   * 반대로 variant 최고가를 정가로 삼으면 안 된다. Coach 의 일부 페이지는
   * 스타일코드가 서로 다른 관련 상품 11종을 한 ProductGroup 으로 묶어 두고
   * (그룹 offer 자체가 없다) 가격이 330~580 으로 제각각인데,
   * 이걸 최고가 기준으로 보면 없는 세일을 지어내게 된다.
   */
  const listPriceMinor =
    groupPrice !== null && priceMinor !== null && groupPrice > priceMinor ? groupPrice : null;

  const currency = groupOffer.currency ?? (ownVariants.length > 0 ? expected : null);

  const availability: Availability = ownVariants.some((v) => v.availability === 'in_stock')
    ? 'in_stock'
    : ownVariants.length > 0 && ownVariants.every((v) => v.availability === 'out_of_stock')
      ? 'out_of_stock'
      : groupOffer.availability;

  const name = str(node.name);
  if (!name) return null;

  return {
    name,
    productCode: str(node.productGroupID) ?? str(node.sku) ?? str(node.mpn) ?? str(node.productID),
    category: str(node.category),
    currency,
    priceMinor,
    listPriceMinor,
    availability,
    releaseDate: str(node.releaseDate),
    originCountryHint: originHint(node),
    imageUrl: firstImage(node.image),
    variants,
  };
}

/**
 * JSON-LD 가 없는 페이지용 최후 수단 — OpenGraph product 메타.
 * 정확도가 낮으므로 어댑터가 명시적으로 요청할 때만 쓴다.
 */
export function extractOpenGraph(
  html: string,
  expected: 'CAD' | 'KRW',
): { name: string; priceMinor: number | null; currency: string | null } | null {
  const meta = (prop: string): string | null => {
    const rx = new RegExp(
      `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`,
      'i',
    );
    const alt = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`,
      'i',
    );
    return html.match(rx)?.[1] ?? html.match(alt)?.[1] ?? null;
  };

  const name = meta('og:title');
  if (!name) return null;
  const currency = meta('product:price:currency') ?? meta('og:price:currency');
  const amount = meta('product:price:amount') ?? meta('og:price:amount');

  return {
    name: name.trim(),
    currency,
    priceMinor:
      currency === expected
        ? expected === 'CAD'
          ? parseCadCents(amount)
          : parseKrw(amount)
        : null,
  };
}
