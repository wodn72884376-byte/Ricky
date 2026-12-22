/**
 * 공식몰 페이지와 카탈로그의 **색상 차이** (2026-12-22).
 *
 * 재고 대조(linkStock)는 카탈로그가 아는 색상만 본다. 그래서 둘 다 조용히 지나갔다 —
 *   - 빠진 색상: 공식몰이 페이지에서 색상을 내려도 우리 옵션은 마지막 값('재고 있음')으로 얼었다.
 *     실측: 폴로 Relaxed Fit Cable-Knit Sweater Jacket 은 Dark Granite Heather 가 빠지고 Hunter Navy
 *     하나만 남았는데, 우리 옵션은 4일째 12-18 의 값이었다.
 *   - 새 색상: 페이지에 새로 생긴 색상은 '못 붙음' 행 수로만 세고 버렸다.
 *
 * 여기서는 **판단하지 않고 보고만 한다.** 몇 번 연속으로 빠져야 단종으로 볼지, 새 색상을 자동으로
 * 받을지는 적재(상위 프로젝트 scripts/load-stock.mjs · src/lib/db/colour-sync.ts)가 정한다.
 *
 * ## 한 페이지에 전 색상이 실리는 브랜드만 본다
 * 색상마다 주소가 따로인 브랜드(캐나다구스 `?variant=`·알로·투미)는 한 주소에 한 색상뿐이라,
 * 다른 색상 주소를 읽은 것을 "이 색상이 빠졌다" 로 읽으면 안 된다. 그 브랜드의 사라진 색상은
 * 404(goneUrls)로, 새 색상은 colours.ts(색상 주소)로 이미 잡는다.
 * 품절 색상을 페이지에서 빼는 브랜드(`omitsSoldOut`)는 빠진 것이 품절이다 — linkStock 이 이미
 * 품절로 채우므로 여기서 '빠짐' 으로 나오지 않는다.
 */
import { toBrandKey } from '../config/brands.ts';
import type { BrandKey } from '../core/types.ts';
import { type CatalogLike, type LinkReport, urlKey } from './link.ts';
import type { StockRow } from './types.ts';

/**
 * 색상마다 주소가 따로가 아닌 브랜드 — 한 페이지가 그 상품의 색상들을 싣는다.
 * **한 번 읽기에 전 색상이 실린다고 믿지 않는다.** 실측(2026-12-22): 폴로 같은 페이지가 2시간 간격으로
 * 4색 → 1색 → 1색 → 4색 → 1색을 돌려줬다. 그래서 여기서는 '이번에 안 보였다' 만 적고, 단종 판단은
 * 적재가 여러 회차·48시간에 걸쳐 한다(src/lib/db/colour-sync.ts).
 * 코치는 한 페이지에 다른 스타일을 함께 싣는다 — 새 색상은 같은 스타일 코드의 행만 본다(아래).
 */
export const ALL_COLOURS_ON_PAGE: ReadonlySet<BrandKey> = new Set(['polo', 'lululemon', 'arcteryx', 'coach', 'nobis']);

/**
 * 색상이 아닌데 색상 자리에 읽힌 값. 실측(2026-12-22): 폴로 여성 Cable-Knit Wool-Cashmere Cardigan 을
 * 색상을 고른 주소(`?dwvar…_colorname=University%20Red`)로 열었더니 메뉴의 `Gifts` · `Sale` 이 색상으로
 * 읽혔다(재고·가격이 그 색상과 똑같이 복사됨). 수집기 쪽 원인은 따로 고쳐야 한다.
 */
const NOT_A_COLOUR = new Set(['gifts', 'sale', 'new arrivals', 'new', 'clearance']);

/** 한 페이지를 한 번 읽는 동안 생기는 시각 차이 (stock-retire.ts 와 같은 값) */
const SAME_READ_MS = 15 * 60_000;

export type MissingColour = {
  slug: string;
  brand: string;
  sku: string;
  color: string;
  url: string;
  /** 이 색상 없이 페이지를 읽은 시각 */
  readAt: string;
  /** 이 색상을 마지막으로 본 시각. 이번 수집 창에서 한 번도 못 봤으면 null */
  lastSeenAt: string | null;
};

export type FreshColour = {
  slug: string;
  brand: string;
  url: string;
  colour: string;
  sizes: string[];
  inStock: number;
  /** 지금 파는 값(세일가일 수 있다) */
  cadCents: number | null;
  /** 정가(취소선). 세일이 아니면 cadCents 와 같다 */
  listCadCents: number | null;
  onSale: boolean;
  readAt: string;
};

export type ColourChanges = { missing: MissingColour[]; fresh: FreshColour[] };

const ms = (iso: string) => Date.parse(iso);

export function colourChanges(rows: readonly StockRow[], catalog: CatalogLike, report: Pick<LinkReport, 'linked' | 'orphans'>): ColourChanges {
  const out: ColourChanges = { missing: [], fresh: [] };

  // 페이지(주소) → 그 페이지 행, 최근 읽은 시각
  const byPage = new Map<string, StockRow[]>();
  for (const r of rows) {
    const k = urlKey(r.productUrl);
    if (!k || !r.size?.label) continue;
    (byPage.get(k) ?? byPage.set(k, []).get(k)!).push(r);
  }
  const readAtOf = (k: string) => {
    const list = byPage.get(k);
    if (!list?.length) return null;
    return list.reduce((m, r) => (r.checkedAt > m ? r.checkedAt : m), '');
  };
  const orphanByPage = new Map<string, StockRow[]>();
  for (const r of report.orphans) {
    const k = urlKey(r.productUrl);
    if (k) (orphanByPage.get(k) ?? orphanByPage.set(k, []).get(k)!).push(r);
  }
  // 품절로 채운 색상(seenAt null)은 본 것이 아니다 — 빠진 것으로 센다
  const linkedAt = new Map(report.linked.map((v) => [`${v.slug}|${v.sku}`, v.seenAt === undefined ? v.checkedAt : v.seenAt]));

  for (const product of catalog) {
    const brand = toBrandKey(product.brandSlug);
    if (!brand || !ALL_COLOURS_ON_PAGE.has(brand)) continue;
    const page = urlKey(product.officialUrl);
    if (!page) continue;
    const readAt = readAtOf(page);
    if (!readAt) continue;
    const latest = (byPage.get(page) ?? []).filter((r) => ms(r.checkedAt) >= ms(readAt) - SAME_READ_MS);
    const pageUrl = latest[0]?.productUrl ?? product.officialUrl!;

    // ── 빠진 색상: 이 페이지를 마지막으로 읽었을 때 이 색상이 없었다
    for (const v of product.variants) {
      // 자기 주소가 따로인 색상은 그 주소가 답한다 (위 머리말)
      if (v.officialUrl && urlKey(v.officialUrl) !== page) continue;
      const seen = linkedAt.get(`${product.slug}|${v.sku}`) ?? null;
      if (seen && ms(seen) >= ms(readAt) - SAME_READ_MS) continue;
      out.missing.push({ slug: product.slug, brand, sku: v.sku, color: v.color, url: pageUrl, readAt, lastSeenAt: seen });
    }

    // ── 새 색상: 마지막으로 읽은 페이지에 있는데 카탈로그 어느 색상에도 안 붙은 행
    const mineCodes = new Set(
      latest.filter((r) => !report.orphans.includes(r)).map((r) => r.styleCode).filter((c): c is string => !!c),
    );
    const fresh = (orphanByPage.get(page) ?? []).filter(
      (r) =>
        ms(r.checkedAt) >= ms(readAt) - SAME_READ_MS &&
        !!r.colour?.trim() &&
        !NOT_A_COLOUR.has(r.colour.trim().toLowerCase()) &&
        // 코치처럼 한 페이지에 다른 스타일이 함께 실리면 우리 스타일의 행만 본다
        (mineCodes.size === 0 || !r.styleCode || mineCodes.has(r.styleCode)),
    );
    const byColour = new Map<string, StockRow[]>();
    for (const r of fresh) (byColour.get(r.colour!.trim()) ?? byColour.set(r.colour!.trim(), []).get(r.colour!.trim())!).push(r);
    for (const [colour, list] of byColour) {
      const prices = list.map((r) => r.priceCents).filter((c): c is number => c != null);
      const lists = list.map((r) => r.listPriceCents ?? r.priceCents).filter((c): c is number => c != null);
      out.fresh.push({
        slug: product.slug,
        brand,
        url: list[0]!.productUrl,
        colour,
        sizes: [...new Set(list.map((r) => r.size.label))],
        inStock: list.filter((r) => r.availability === 'in_stock' || r.availability === 'low_stock').length,
        cadCents: prices.length ? Math.max(...prices) : null,
        listCadCents: lists.length ? Math.max(...lists) : null,
        onSale: list.some((r) => r.onSale),
        readAt: list.reduce((m, r) => (r.checkedAt > m ? r.checkedAt : m), ''),
      });
    }
  }
  return out;
}
