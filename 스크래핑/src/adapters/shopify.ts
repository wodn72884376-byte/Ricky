/**
 * Shopify 스토어프론트 어댑터.
 *
 * 범용 어댑터는 JSON-LD 를 읽는데, Shopify 가 내주는 JSON-LD 는 **축이 없다** —
 * offer 23개가 sku·가격·재고만 들고 색상도 사이즈도 말하지 않는다(실측: Nobis Alta).
 * 그대로 쓰면 색상 축이 통째로 사라져 한 상품이 사이즈 없는 23줄이 된다.
 *
 * 대신 Shopify 가 모든 상품에 열어 두는 `<상품 URL>.js` 를 읽는다. 여기에는
 * `options: ['Color','Size']` 와 `variants[].options: ['Concrete','XS']`,
 * `available`, `price`(cent) 가 그대로 들어 있다. 우리가 필요한 값이 원본 그대로다.
 *
 * 이건 Nobis 전용이 아니라 **Shopify 전용**이다. 다음 Shopify 브랜드는
 * `brands.ts` 에 `platform: 'shopify'` 만 적으면 붙는다.
 */
import type { BrandConfig, SiteConfig } from '../config/brands.ts';
import { runtime } from '../config/runtime.ts';
import { fetchJson, tryFetchJson } from '../core/fetcher.ts';
import { HttpStatusError } from '../core/politeness.ts';
import { log } from '../core/logger.ts';
import type { Availability, Listing, Region, Variant } from '../core/types.ts';
import { collectFromSitemap, byNewest, isRecent } from '../extract/sitemap.ts';
import type { BrandAdapter, DiscoverOptions } from './types.ts';

/** `<상품 URL>.js` 응답 중 우리가 쓰는 부분. Shopify 가 더 많이 주지만 읽지 않는다. */
export type ShopifyProduct = {
  id: number;
  title: string;
  handle: string;
  description?: string | null;
  vendor?: string | null;
  type?: string | null;
  tags?: string[];
  /** 옵션 축의 이름. 보통 ['Color','Size'] 지만 순서도 개수도 상점마다 다르다. */
  options?: Array<string | { name?: string }>;
  images?: string[];
  variants?: Array<{
    id: number;
    sku?: string | null;
    title?: string | null;
    available?: boolean;
    /** cent 단위 정수. Shopify 가 원래 정수로 준다 (CLAUDE.md 규칙 2) */
    price?: number | null;
    compare_at_price?: number | null;
    options?: string[];
    featured_image?: { src?: string | null } | null;
  }>;
};

/** 옵션 축 이름 목록. 문자열로 줄 때와 객체로 줄 때가 섞여 있다. */
export function optionNames(p: ShopifyProduct): string[] {
  return (p.options ?? []).map((o) => (typeof o === 'string' ? o : (o?.name ?? '')));
}

/**
 * 색상 축과 사이즈 축이 몇 번째인지 찾는다.
 *
 * **자리로 넘겨짚지 않는다.** 대부분 `['Color','Size']` 지만 뒤집힌 상점이 있고,
 * 축이 하나뿐인 상품(가방)도 있다. 못 찾으면 null 이고, 그러면 그 축은 비운다 —
 * 엉뚱한 값을 색상이라고 적는 것보다 모른다고 두는 편이 낫다.
 */
export function axisIndexes(names: string[]): { colour: number | null; size: number | null } {
  const find = (re: RegExp) => {
    const i = names.findIndex((n) => re.test(n));
    return i === -1 ? null : i;
  };
  return {
    colour: find(/colou?r/i),
    size: find(/^size$/i) ?? find(/size/i),
  };
}

/** Shopify `available` → 우리 어휘. 값이 없으면 '모름'이지 '품절'이 아니다. */
export function availabilityOf(available: boolean | undefined): Availability {
  if (available === true) return 'in_stock';
  if (available === false) return 'out_of_stock';
  return 'unknown';
}

/** `//cdn.shopify.com/...` 프로토콜 상대 주소를 절대 주소로 만든다. */
export const absoluteImage = (src: string | null | undefined): string | null =>
  !src ? null : src.startsWith('//') ? `https:${src}` : src;

/** 쿼리·해시를 떼고 `.js` 를 붙인다. */
export function productJsonUrl(url: string): string | null {
  try {
    const u = new URL(url);
    u.search = '';
    u.hash = '';
    const path = u.pathname.replace(/\/+$/, '').replace(/\.(js|json)$/i, '');
    return `${u.origin}${path}.js`;
  } catch {
    return null;
  }
}

export function toListing(
  p: ShopifyProduct,
  ctx: {
    brand: BrandConfig['key'];
    region: Region;
    url: string;
    lastModified: string | null;
    /** 주소에서 읽은 브랜드 스타일 코드 (`SiteConfig.productCodeFromUrl`). 있으면 Shopify id 대신 쓴다. */
    styleCode?: string | null;
  },
): Listing {
  const names = optionNames(p);
  const axis = axisIndexes(names);
  const at = (opts: string[] | undefined, i: number | null) =>
    i === null ? null : (opts?.[i]?.trim() || null);

  const variants: Variant[] = (p.variants ?? []).map((v) => ({
    sku: v.sku?.trim() || String(v.id),
    gtin: null,
    color: at(v.options, axis.colour),
    size: at(v.options, axis.size),
    priceMinor: typeof v.price === 'number' ? v.price : null,
    // Shopify 는 세일이 아니면 compare_at_price 를 비운다. 정가를 지어내지 않는다.
    listPriceMinor: typeof v.compare_at_price === 'number' ? v.compare_at_price : null,
    availability: availabilityOf(v.available),
    imageUrl: absoluteImage(v.featured_image?.src) ?? absoluteImage(p.images?.[0]),
  }));

  const prices = variants.map((v) => v.priceMinor).filter((n): n is number => n !== null);
  const listPrices = variants.map((v) => v.listPriceMinor).filter((n): n is number => n !== null);

  return {
    brand: ctx.brand,
    region: ctx.region,
    url: ctx.url,
    /*
     * Shopify 상품 id 는 상점 안에서 유일하다. 브랜드 상품코드가 따로 없으면(노비스) 이게 그 자리다.
     * 주소에 스타일 코드가 있으면(알로 `w4380r-…`) 그게 정본이다 — 알로는 색상마다 상품이 따로라
     * id 로 두면 같은 스타일의 색상들이 서로 다른 상품으로 갈린다.
     */
    productCode: ctx.styleCode || String(p.id),
    name: stripColourSuffix(p.title, variants),
    rawName: p.title,
    category: p.type?.trim() || null,
    currency: ctx.region === 'CA' ? 'CAD' : 'KRW',
    priceMinor: prices.length ? Math.min(...prices) : null,
    listPriceMinor: listPrices.length ? Math.max(...listPrices) : null,
    onSale: listPrices.length > 0 && prices.length > 0 && Math.max(...listPrices) > Math.min(...prices),
    availability: variants.some((v) => v.availability === 'in_stock') ? 'in_stock' : 'out_of_stock',
    // 실물 라벨 기준이 아니다. 여기서 원산지를 만들지 않는다 (CLAUDE.md 규칙 5).
    originCountryHint: null,
    releaseDate: null,
    lastModified: ctx.lastModified,
    imageUrl: absoluteImage(p.images?.[0]),
    variants,
    fetchedAt: new Date().toISOString(),
    fetchMode: 'http',
  };
}

/**
 * 제목 끝의 색상을 뗀다. 색상마다 상품이 따로인 상점(알로)은 제목이 `Gold Rush Puffer - Burgundy` 다.
 * 그대로 두면 색상마다 상품 폴더가 따로 생긴다. **모든 옵션이 한 색상이고 제목이 정확히
 * ` - {그 색상}` 으로 끝날 때만** 뗀다 — 노비스처럼 색상이 여럿인 상품은 건드리지 않는다.
 */
export function stripColourSuffix(title: string, variants: Pick<Variant, 'color'>[]): string {
  const colours = [...new Set(variants.map((v) => v.color?.trim()).filter((c): c is string => !!c))];
  if (colours.length !== 1) return title;
  const tail = ` - ${colours[0]}`;
  return title.toLowerCase().endsWith(tail.toLowerCase()) ? title.slice(0, -tail.length).trim() : title;
}

/**
 * 상품 JSON 원본을 그대로 돌려준다.
 *
 * `fetchListing` 은 재고에 필요한 것만 남기고 버린다(갤러리 전체·설명·태그). 상품 폴더를
 * 만드는 쪽(`details/intake.ts`)은 그것들이 필요하다. Shopify 를 아는 코드가 두 벌이
 * 되지 않도록 여기서 한 번만 읽고 내보낸다.
 */
export async function fetchShopifyProduct(
  url: string,
  opts: { fresh?: boolean } = {},
): Promise<ShopifyProduct | null> {
  const jsonUrl = productJsonUrl(url);
  if (!jsonUrl) return null;
  return tryFetchJson<ShopifyProduct>(jsonUrl, { fresh: opts.fresh });
}

/**
 * 파일명에서 색상을 가르는 **줄기**를 뽑는다.
 *
 * Shopify 는 색상별 대표 이미지 하나에만 `variant_ids` 를 달아 두고 나머지 갤러리는
 * 어느 색인지 말하지 않는다(실측: Alta 43장 중 4장만 연결됨). 그런데 파일명은 색상마다
 * 묶음이 같다 — `Alta-clover-11_<uuid>` · `Alta-clover-14_<uuid>` · `Alta-clover-25_…`.
 * 그래서 대표 이미지의 줄기(`Alta-clover`)를 같이 쓰는 것만 그 색으로 본다.
 *
 * **넘겨짚지 않는다.** 색상 이름으로 파일명을 훑으면 단종된 색까지 딸려 온다
 * (`Wheat Desert` 로 훑으면 `black-desert-print` 가 걸린다). 줄기가 다르면 버린다.
 */
/** 줄기를 찾을 때 떼어 내는 꼬리 — 컷 번호와 크기·가공 표시. */
const IMAGE_TAIL = /[-_](\d+|large|custom|small|medium|thumb|copy|final|tiff|jpg|png)$/i;

export function imageStem(src: string): string {
  const name = src.split('/').pop()?.split('?')[0] ?? '';
  let stem = name
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/_[0-9a-f]{8}-[0-9a-f-]{27,}$/i, ''); // Shopify 가 붙이는 uuid

  /*
   * 꼬리는 **하나가 아니다.** `ALTAINCONCRETE_Fullbody_tiff_1_Custom` 처럼 번호 뒤에
   * 가공 표시가 또 붙는다. 한 번만 떼면 줄기가 `…_tiff_1_Custom` 으로 남아
   * 그 색상은 대표 이미지 한 장만 건지게 된다(실측: Concrete 4장 → 1장).
   */
  let prev = '';
  while (stem !== prev) {
    prev = stem;
    stem = stem.replace(IMAGE_TAIL, '');
  }
  return stem.replace(/[-_]+$/, '').toLowerCase();
}

/** 줄기에서 마지막 조각을 뗀 접두어. 조각이 셋 이상일 때만 의미가 있다. */
function stemPrefix(stem: string): string | null {
  const cut = Math.max(stem.lastIndexOf('-'), stem.lastIndexOf('_'));
  if (cut <= 0) return null;
  const head = stem.slice(0, cut);
  return head.split(/[-_]/).length >= 2 ? head : null;
}

/**
 * 색상 → 그 색상의 이미지들. 대표 이미지가 맨 앞이다.
 *
 * 붙이는 근거는 둘이다.
 *   1. 줄기가 같다            `Alta-clover-11` · `Alta-clover-25`
 *   2. 대표 이미지 줄기의 접두어로 시작한다
 *      `Nobis-Ronin-3L-Ripstop-Black-OM-Front` 의 형제 `…-OM-Side` · `…-OM-Back`
 *
 * 2번은 **다른 색이 이미 가져간 이미지는 건드리지 않는다.** 색 이름이 다른 색의
 * 앞부분인 경우(`Black` · `Black Desert`)에 접두어만 보면 남의 컷을 끌어온다.
 * 확실한 근거(대표 이미지·같은 줄기)가 먼저 자리를 잡고, 접두어는 남은 것만 줍는다.
 */
export function imagesByColour(p: ShopifyProduct): Map<string, string[]> {
  const names = optionNames(p);
  const axis = axisIndexes(names);
  const all = (p.images ?? []).map((i) => absoluteImage(i)!).filter(Boolean);

  const heroes = new Map<string, string>();
  for (const v of p.variants ?? []) {
    const colour = (axis.colour === null ? null : v.options?.[axis.colour]?.trim()) || '기본';
    const src = absoluteImage(v.featured_image?.src);
    if (src && !heroes.has(colour)) heroes.set(colour, src);
  }
  if (heroes.size === 0 && all.length > 0) {
    /*
     * 옵션마다 대표 이미지가 없는 상점이 있다(알로 — `featured_image: null`). 대신 상품이 색상
     * 하나뿐이면(색상마다 상품이 따로인 상점) 갤러리 전체가 그 색상이다. 줄기로 고르지 않는다 —
     * 알로 컷은 `W4380R_06465_b1_s1_a3_m18` 처럼 뷰마다 줄기가 달라 대표 한 장만 남는다.
     */
    const colours = new Set(
      (p.variants ?? []).map((v) => (axis.colour === null ? '' : v.options?.[axis.colour]?.trim() ?? '')).filter(Boolean),
    );
    if (colours.size === 1) return new Map([[[...colours][0]!, all]]);
    heroes.set('기본', all[0]!);
  }

  const heroStems = new Set([...heroes.values()].map(imageStem));
  const claimed = new Set<string>();
  const out = new Map<string, string[]>();

  // 1차 — 대표 이미지와 같은 줄기. 근거가 확실한 것부터 자리를 잡는다.
  for (const [colour, hero] of heroes) {
    const stem = imageStem(hero);
    const mine = [hero, ...all.filter((i) => i !== hero && imageStem(i) === stem)];
    for (const i of mine) claimed.add(i);
    out.set(colour, mine);
  }

  // 2차 — 남은 것 중 접두어가 이어지는 것. 남의 줄기를 침범하지 않는다.
  for (const [colour, hero] of heroes) {
    const prefix = stemPrefix(imageStem(hero));
    if (!prefix) continue;
    for (const i of all) {
      if (claimed.has(i)) continue;
      const stem = imageStem(i);
      if (heroStems.has(stem)) continue;
      if (stem === prefix || stem.startsWith(`${prefix}-`) || stem.startsWith(`${prefix}_`)) {
        claimed.add(i);
        out.get(colour)!.push(i);
      }
    }
  }

  return out;
}

export function createShopifyAdapter(cfg: BrandConfig): BrandAdapter {
  const siteFor = (region: Region): SiteConfig | null => (region === 'CA' ? cfg.ca : cfg.kr);

  return {
    brand: cfg.key,

    async discover(region, opts: DiscoverOptions) {
      const site = siteFor(region);
      if (!site || site.sitemapUrls.length === 0) return [];

      for (const sm of site.sitemapUrls) {
        const entries = await collectFromSitemap(sm, {
          match: site.isProductUrl,
          followIndex: site.followSitemap,
          limit: opts.limit * 20,
          browserFallback: site.transport === 'browser',
          region,
        });
        if (entries.length === 0) continue;
        const kept = opts.newOnly
          ? entries.filter((e) => isRecent(e.lastModified, runtime.newProductWindowDays))
          : entries;
        return [...kept].sort(byNewest).slice(0, opts.limit);
      }
      return [];
    },

    async fetchListing(url, region, opts = {}) {
      const jsonUrl = productJsonUrl(url);
      if (!jsonUrl) return null;

      /*
       * 404 는 따로 알린다 (2026-12-14). 알로는 색상마다 상품 주소가 따로라, 색상 하나를 내리면
       * 그 주소만 404 가 된다(실측: Airlift Legging Dune Grass · Sway Bootcut Java Brown).
       * 실패로만 남기면 리포트 '수집 실패'에 영영 쌓인다. 429 등은 여전히 그냥 실패다.
       */
      let p: ShopifyProduct | null = null;
      try {
        p = await fetchJson<ShopifyProduct>(jsonUrl, { fresh: opts.fresh });
      } catch (err) {
        if (err instanceof HttpStatusError && err.status === 404) opts.onGone?.();
        log.warn(`JSON fetch 실패 ${jsonUrl}`, err instanceof Error ? err.message : err);
      }
      if (!p?.variants?.length) {
        log.warn(`  Shopify 상품 JSON 을 읽지 못했다: ${jsonUrl}`);
        return null;
      }
      return toListing(p, {
        brand: cfg.key,
        region,
        url,
        lastModified: opts.lastModified ?? null,
        styleCode: cfg.ca.productCodeFromUrl?.(url) ?? null,
      });
    },
  };
}
