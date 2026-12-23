/**
 * 북마클릿 수집분 가져오기.
 *
 * 자동 수집(`checkProduct`)과 **같은 추출기·같은 정규화**를 태운다.
 * 경로만 다를 뿐 결과물은 구분되지 않아야 한다 — 그래야 매트릭스도 변화 감지도
 * 자동/수동 수집분을 섞어서 다룰 수 있다.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { BRANDS, ALL_BRAND_KEYS, belongsToSite } from '../config/brands.ts';
import { log } from '../core/logger.ts';
import type { BrandKey } from '../core/types.ts';
import { extractProductFromNodes } from '../extract/jsonld.ts';
import {
  compareSizes,
  extractColourCode,
  extractStyleCode,
  normalizeColour,
  normalizeSize,
  productDisplayName,
} from './normalize.ts';
import { extensionCodeFp } from '../extension/fingerprint.ts';
import {
  batchCodeFp,
  bookmarkletCodeFp,
  CAPTURE_FILE_PREFIX,
  type BatchItem,
  type ColourJsonld,
  type DomOption,
  type StockCapture,
} from './bookmarklet.ts';
import type { ProductStock, StockRow } from './types.ts';

/** 한 페이지가 한 스타일인 사이트 — 같은 페이지 최고가를 정가로 쓴다 (운영자 승인 2026-12-20) */
const SAME_STYLE_PAGE: ReadonlySet<BrandKey> = new Set<BrandKey>(['lululemon', 'arcteryx']);

/**
 * 폴로는 **페이지 단위로 확인한 것만** 같은 규칙을 쓴다 (운영자 결정 2026-12-20).
 * 싼 색상을 골랐을 때 화면에 취소선 정가가 보이는 것을 수집 파일로 확인한 페이지 번호만 넣는다
 * (`/546351.html` 의 `546351`). 확인 안 된 페이지는 넣지 않는다 — 정가를 모르면 세일로 보지 않는다.
 * 페이지 단위다: 한 상품에 공식몰 페이지가 둘인 경우(폴로 베어 베이비 100108713=190 · 399277=175)
 * 서로의 가격을 정가로 쓰지 않는다.
 */
export const POLO_CONFIRMED_PAGES: ReadonlySet<string> = new Set<string>([
  /*
   * 2026-12-20 패시브 수집(운영자가 싼 색상을 골라 직접 연 페이지)으로 확인.
   * 고른 색상 판매가 · 화면 취소선 정가 · 페이지 최고가.
   */
  '546351', // Blue Borage Heather 159.99 · 198 · 198
  '650001', // Polo Black 119.99 · 198 · 198
  '625233', // Polo Black 209.99 · 298 · 298
  '616515', // Dusty Azure 56.99 · 95 · 95
  /*
   * 확인 안 됨 — 넣지 않는다:
   *   100058271 · 100094256  색상이 선택되지 않은 채 저장됐다(싼 색상 화면을 못 봤다)
   *   411539                Outback Green 65 를 골랐는데 화면에 취소선 정가가 없었다
   */
]);

const pageId = (url: string) => url.match(/\/(\d+)\.html/)?.[1] ?? null;

/** URL 로 브랜드를 판정한다. 모르는 사이트면 null. */
export function brandFromUrl(url: string): BrandKey | null {
  for (const key of ALL_BRAND_KEYS) {
    const cfg = BRANDS[key];
    // 한 브랜드가 호스트를 둘 이상 쓴다 (아크테릭스 정가몰 · 아울렛).
    if (belongsToSite(cfg.ca, url)) return key;
    if (cfg.kr && belongsToSite(cfg.kr, url)) return key;
  }
  return null;
}

/**
 * 수집 파일 1건 → ProductStock 여러 건.
 *
 * 목록수집 북마클릿은 파일 하나에 상품 여러 건을 담는다. 이걸 개별 캡처처럼 펼쳐
 * 단건 수집과 완전히 같은 경로를 타게 한다 — 해석은 한 곳에서만 한다.
 */
export function captureToStocks(capture: StockCapture): ProductStock[] {
  if (!capture.batch?.length) return [captureToStock(capture)];

  return capture.batch.map((item: BatchItem) =>
    /*
     * 확장이 이미 사유를 적어 보낸 항목은 그 사유를 쓴다 (2026-12-20). 예전에는 버리고 빈 JSON-LD 만
     * 넘겨서, 차단으로 **열지도 않은** 페이지가 'JSON-LD 가 없다(상품 상세에서 눌렀는지 확인)'로 적혔다.
     * 실측: 룰루레몬 한 회차에 Access Denied 1건 뒤로 '이번 회차는 더 열지 않는다' 10여 건이 그렇게 실렸다.
     * 404 화면은 아래 판정이 더 정확하므로 그대로 보낸다.
     */
    item.error && !looksLikeNotFound(item.title)
      ? failedItem(item, capture.capturedAt)
      : captureToStock({
      v: capture.v,
      url: item.url,
      /*
       * 봉투 제목("RICKY 확장 수집")으로 떨어뜨리지 않는다 — 그건 상품명이 아니다.
       * 실측: 렌더에 실패한 Murray Parka 가 그 이름으로 리포트에 실렸다.
       */
      title: item.title ?? '',
      capturedAt: capture.capturedAt,
      jsonld: item.jsonld ?? [],
      ...(item.dom ? { dom: item.dom } : {}),
      ...(item.colourJsonld ? { colourJsonld: item.colourJsonld } : {}),
    }),
  );
}

function failedItem(item: BatchItem, checkedAt: string): ProductStock {
  const brand = brandFromUrl(item.url) ?? ('arcteryx' as BrandKey);
  const blocked = /막았다|access denied|차단/i.test(item.error ?? '');
  return {
    brand,
    productUrl: item.url,
    productName: productDisplayName(null, null, item.url),
    productCode: null,
    rows: [],
    error: blocked ? PAGE_BLOCKED_REASON : (item.error ?? '읽기 실패'),
    checkedAt,
    ...(blocked ? { blocked: true } : {}),
  };
}

/**
 * 공식몰이 "그런 페이지 없다" 고 답한 화면.
 *
 * 실측(2026-11-07): 캐나다구스 Freestyle Crew Vest 두 주소가 '404 Not Found' 를 돌려줬다.
 * 404 화면에도 회사 소개 JSON-LD 가 있어 '상품 JSON-LD 가 없다' 로만 떨어졌고, 같은 주소의
 * 10월 수집분과 합쳐져 리포트에 **'404 Not Found' 라는 상품이 재고 28/41** 로 실렸다.
 * (DB 는 행마다 옛 확인 시각이 남아 신선도 게이트가 막았다 — 판매는 열리지 않았다.)
 */
export const PAGE_GONE_REASON = '공식몰에 페이지가 없다 (404) — 단종됐거나 주소가 바뀌었다';

/**
 * 공식몰이 차단 화면을 준 수집분 (2026-12-20). 룰루레몬(Akamai)은 제목이 `Access Denied` 인 빈 페이지를 준다.
 * 예전에는 'JSON-LD 가 없다(상품 상세에서 눌렀는지 확인)'로 적혀 사람이 잘못 누른 것처럼 읽혔다.
 */
export const PAGE_BLOCKED_REASON = '공식몰이 접속을 막았다 (Access Denied) — 품절이 아니다. 시간을 두고 다시 열거나 직접 열기로 받는다';

export function looksLikeBlocked(title: string | null | undefined): boolean {
  return /^\s*(access denied|attention required|just a moment|are you a robot|pardon our interruption)/i.test(title ?? '');
}

export function looksLikeNotFound(title: string | null | undefined): boolean {
  const t = title ?? '';
  return /\b404\b[^|]*not found|not found[^|]*\b404\b|page not found|page (?:you|was) .*not (?:be )?found/i.test(t);
}

/** 수집 파일 1건 → ProductStock */
export function captureToStock(capture: StockCapture): ProductStock {
  const brand = brandFromUrl(capture.url);
  const checkedAt = capture.capturedAt;

  const base = {
    brand: brand ?? ('arcteryx' as BrandKey),
    productUrl: capture.url,
    productName: productDisplayName(null, capture.title, capture.url),
    productCode: null,
    rows: [] as StockRow[],
    checkedAt,
  };

  if (!brand) {
    return { ...base, error: `등록되지 않은 사이트다: ${capture.url}` };
  }

  if (looksLikeNotFound(capture.title)) {
    // 제목이 상품명이 아니다 — 리포트에 '404 Not Found' 라는 상품이 생기지 않게 주소로 이름을 단다
    return { ...base, brand, productName: productDisplayName(null, null, capture.url), error: PAGE_GONE_REASON, gone: true };
  }

  if (looksLikeBlocked(capture.title)) {
    return { ...base, brand, productName: productDisplayName(null, null, capture.url), error: PAGE_BLOCKED_REASON, blocked: true };
  }

  // 북마클릿이 담아 온 원문을 파싱한다. 깨진 블록 하나가 전체를 막지 않는다.
  const nodes: Array<Record<string, unknown>> = [];
  for (const raw of capture.jsonld) {
    try {
      const parsed: unknown = JSON.parse(raw);
      for (const n of Array.isArray(parsed) ? parsed : [parsed]) {
        if (n && typeof n === 'object') nodes.push(n as Record<string, unknown>);
        const graph = (n as Record<string, unknown>)?.['@graph'];
        if (Array.isArray(graph)) {
          for (const g of graph) if (g && typeof g === 'object') nodes.push(g);
        }
      }
    } catch {
      // 광고 태그 등 상품과 무관한 블록이 섞여 있다
    }
  }

  const product = extractProductFromNodes(nodes, 'CAD', { siblingGroups: brand === 'coach' });
  if (!product) {
    return { ...base, brand, error: '상품 JSON-LD 가 없다 (상품 상세 페이지에서 눌렀는지 확인)' };
  }

  /*
   * 상품코드는 한 번만 정하고 행·헤더가 같은 값을 쓴다.
   *
   * 따로 계산하면 갈라진다 — 실제로 행에는 URL 폴백을 걸고 헤더에는 안 걸어서
   * 헤더만 '-' 로 나왔고, 그 사이 변화 감지 키까지 흔들려 가짜 이벤트가 났다.
   */
  const urlCode = BRANDS[brand].ca.productCodeFromUrl?.(capture.url) ?? null;
  /*
   * 플랫폼이 매긴 번호는 상품코드가 아니다. 캐나다구스가 Shopify 로 옮기면서
   * `productGroupID` 가 `9899093229792` 가 됐다 — 카탈로그·리포트가 쓰는 스타일 코드
   * (`4159MB`)가 아니고, 바뀌는 순간 변화 감지 키가 통째로 흔들린다.
   * 주소가 스타일 코드를 알려 주면 그걸 쓴다.
   */
  const productCode =
    urlCode && isPlatformId(product.productCode)
      ? urlCode
      : (product.productCode ?? urlCode ?? null);

  /*
   * 상품명은 JSON-LD 가 먼저지만 **잘린 값은 쓰지 않는다** — 실측(캐나다구스):
   * "Canada Goose Freestyle Crew Vest Black Disc (Men, Northstar White," 가
   * 리포트에 그대로 실렸다. 문서 제목은 멀쩡하다.
   */
  const displayName = productDisplayName(product.name, capture.title, capture.url);

  /*
   * 정가 — JSON-LD 그룹 offer 가 먼저고(코치), 없으면 **화면의 취소선 가격**이다(2026-11-16).
   * 취소선은 사이트가 직접 말한 세일이라 추론이 아니다. 그 값보다 싼 색상만 세일이 된다.
   * 코치는 쓰지 않는다 — 한 페이지에 스타일이 다른 관련 상품을 묶어 두어서, 선택된 색상의
   * 정가로 다른 상품의 싼 가격을 세일로 오인한다(jsonld.ts 정가 판별 주석).
   */
  const domList = brand === 'coach' ? null : (capture.dom?.listPriceCents ?? null);
  const listPriceMinor =
    product.listPriceMinor ??
    (domList !== null && product.variants.some((v) => v.priceMinor !== null && v.priceMinor < domList) ? domList : null);

  /*
   * 같은 페이지의 최고가를 정가로 본다 — 룰루레몬·아크테릭스, 확인된 폴로 페이지 (2026-12-20).
   * 이 사이트들은 JSON-LD 에 색상별 **현재가만** 싣고 정가 칸이 없다. 취소선은 화면에 선택된 색상
   * 하나에만 그려지므로, 선택된 색이 정가 상품이면 같은 페이지의 할인 색상(We Made Too Much 등)이
   * 정가 없이 저장됐다 → 할인가가 원가가 되어 판매가가 낮게 나왔다 (실측 33개 상품).
   * 한 페이지 = 한 스타일이라 정가 색상의 가격이 곧 그 스타일의 정가다. 코치는 한 페이지에 다른
   * 스타일을 묶어 두므로 쓰지 않는다(위 domList 주석).
   */
  const samePageRule =
    SAME_STYLE_PAGE.has(brand) || (brand === 'polo' && POLO_CONFIRMED_PAGES.has(pageId(capture.url) ?? ''));
  const pageMax = samePageRule
    ? Math.max(0, ...product.variants.map((v) => v.priceMinor ?? 0))
    : 0;
  const listOf = (price: number | null): number | null =>
    listPriceMinor ?? (pageMax > 0 && price !== null && price < pageMax ? pageMax : null);

  const rows: StockRow[] = product.variants.map((v) => ({
    brand,
    productCode,
    productName: displayName,
    productUrl: capture.url,
    sku: v.sku,
    gtin: v.gtin,
    styleCode: extractStyleCode(brand, v.sku),
    colour: normalizeColour(v.color),
    colourCode: v.colourCode ?? extractColourCode(brand, v.sku),
    size: normalizeSize(brand, v.size, v.sku),
    availability: v.availability,
    priceCents: v.priceMinor,
    listPriceCents: listOf(v.priceMinor),
    onSale: listOf(v.priceMinor) !== null && v.priceMinor !== null && listOf(v.priceMinor)! > v.priceMinor,
    checkedAt,
    // 사람이 직접 연 페이지에서 온 값이다. 리포트에서 자동 수집분과 구분된다.
    source: 'manual',
  }));

  let merged = applyDomTruth(rows, capture, brand, checkedAt, productCode, product.name);
  if (BRANDS[brand].ca.omitsSoldOut) merged = fillOmittedSoldOut(merged);

  merged.sort(
    (a, b) =>
      (a.colour ?? '').localeCompare(b.colour ?? '') || compareSizes(a.size.label, b.size.label),
  );

  if (merged.length === 0) {
    return {
      ...base,
      brand,
      productName: displayName,
      productCode: product.productCode,
      error: 'variant 정보가 없다 (사이즈·색상 마크업 변경 의심)',
      noVariants: true,
    };
  }

  return {
    brand,
    productUrl: capture.url,
    productName: displayName,
    productCode,
    rows: merged,
    error: null,
    checkedAt,
  };
}

/**
 * 색상 전용 페이지의 JSON-LD 를 "색상 + 사이즈 목록" 한 벌로 바꾼다.
 *
 * 랄프로렌 대표 페이지는 색상이 많아지면 사이즈를 통째로 빼고 색상마다 `InStock`
 * 만 적어 보낸다 — 실측 2026-09-04, 3상품(625239·638616·648895) 33색이 전부
 * 사이즈 없이 들어왔다. 화면에서 읽는 길도 막혀 있어(같은 배치의 랄프로렌 11개
 * 페이지 전부 화면 사이즈 0개) 색상 전용 주소가 유일한 출처다.
 *
 * 색상 페이지가 그래도 여러 색상을 담고 있으면 **이 색상 것만** 남긴다.
 * 안 그러면 옆 색상의 사이즈가 이 색상 재고로 들어간다 — 없는 재고를 만드는 쪽이다.
 */
export function colourSizePasses(
  colourJsonld: ColourJsonld[],
): Array<{ colour: string | null; sizes: DomOption[] }> {
  const out: Array<{ colour: string | null; sizes: DomOption[] }> = [];

  for (const entry of colourJsonld) {
    const nodes: Array<Record<string, unknown>> = [];
    for (const raw of entry.jsonld ?? []) {
      try {
        const parsed: unknown = JSON.parse(raw);
        for (const n of Array.isArray(parsed) ? parsed : [parsed]) {
          if (n && typeof n === 'object') nodes.push(n as Record<string, unknown>);
          const graph = (n as Record<string, unknown>)?.['@graph'];
          if (Array.isArray(graph)) {
            for (const g of graph) if (g && typeof g === 'object') nodes.push(g);
          }
        }
      } catch {
        // 상품과 무관한 블록이 섞여 있다
      }
    }

    const product = extractProductFromNodes(nodes, 'CAD');
    if (!product) continue;

    /*
     * 색상 페이지가 **한 색상만** 담고 있으면 이름을 따지지 않는다 — 그 주소가 곧 그 색이다.
     * 이름을 따지면 잘린 이름에서 빠진다: 랄프로렌 대표 페이지는 색상을 25자에서 자른다
     * (`Light Coronet Purple Heat`), 색상 페이지가 온전한 이름을 쓰면 서로 안 맞는다.
     *
     * 여러 색상이 섞여 있으면 그때만 이름으로 고르되, 한쪽이 다른 쪽의 앞부분이면
     * 같은 색으로 본다. 옆 색상의 사이즈를 이 색 재고로 적으면 없는 재고가 생긴다.
     */
    const want = normalizeColour(entry.colour) ?? '';
    const named = product.variants.filter((v) => v.color);
    const colours = new Set(named.map((v) => normalizeColour(v.color)));
    const sameColour = (c: string | null) => {
      const got = normalizeColour(c) ?? '';
      return !!got && !!want && (got === want || got.startsWith(want) || want.startsWith(got));
    };
    const mine = colours.size <= 1 ? product.variants : named.filter((v) => sameColour(v.color));

    const sizes: DomOption[] = [];
    const seen = new Set<string>();
    for (const v of mine) {
      if (!v.size) continue;
      const label = v.size.trim();
      if (seen.has(label)) continue;
      seen.add(label);
      // 품절 임박(LimitedAvailability)은 살 수 있다. 품절로 적으면 팔 수 있는 걸 못 판다.
      const available = v.availability === 'in_stock' || v.availability === 'low_stock';
      sizes.push({ label, available, selected: false });
    }
    if (sizes.length) out.push({ colour: entry.colour, sizes });
  }

  return out;
}

/**
 * 화면에서 읽은 사이즈를 JSON-LD 에 **합친다**.
 *
 * 두 소스가 서로 다른 방식으로 불완전하다.
 *   랄프로렌  JSON-LD 에 사이즈를 일부만 싣고 재고를 전부 InStock 으로 적는다
 *             → 화면이 정답이다
 *   코치      화면에는 살 수 있는 사이즈 버튼만 나온다(품절 사이즈는 안 그린다)
 *             → JSON-LD 에만 있는 품절 사이즈를 화면 기준으로 지우면 안 된다
 *
 * 그래서 덮어쓰기가 아니라 합집합이다.
 *   - 화면에 있는 사이즈  → 화면이 품절이면 품절. 화면이 '있음'이어도 사이트가 적은
 *                           품절은 되살리지 않는다 (`mergedAvailability`)
 *   - JSON-LD 에만 있는 사이즈 → 그대로 둔다 (화면에 없다고 없는 게 아니다)
 *
 * 선택되지 않은 색상은 건드리지 않는다 — 화면에 안 떠 있으니 알 수 없다.
 * 그 색상까지 채우려면 색상을 바꿔 한 번 더 캡처하면 되고, import 가 합쳐 준다.
 */
function applyDomTruth(
  rows: StockRow[],
  capture: StockCapture,
  brand: BrandKey,
  checkedAt: string,
  productCode: string | null,
  productName: string,
): StockRow[] {
  const dom = capture.dom;

  /*
   * 색상을 눌러 가며 읽은 결과가 있으면 그것도 함께 합친다.
   * 랄프로렌은 색상이 6개 이상이면 JSON-LD 에서 사이즈를 빼기 때문에,
   * 그 상품들은 이 경로가 유일한 사이즈 출처다.
   *
   * 화면조차 못 읽은 경우를 위해 색상 전용 페이지에서 받아 온 JSON-LD 도 함께 넣는다.
   * 셋 다 같은 모양(색상 + 사이즈 목록)으로 맞춰 두면 합치는 규칙은 하나로 끝난다.
   */
  const passes: Array<{ colour: string | null; sizes: DomOption[] }> = [
    ...colourSizePasses(capture.colourJsonld ?? []),
    ...(dom?.byColour ?? []),
    ...(dom ? [{ colour: dom.selectedColour, sizes: dom.sizes ?? [] }] : []),
  ];
  if (passes.length === 0) return rows;

  /*
   * 사이트가 **살 수 있는 조합만** 싣는 브랜드(omitsSoldOut)에서, 그 색상의 사이즈를
   * 사이트가 하나라도 적었다면 적지 않은 사이즈는 품절이다. 화면이 '있음'이라고 해도 살리지 않는다.
   *
   * 실측(랄프로렌 100058394, 2026-11-14 운영자 화면 7장): JSON-LD 에 Camel Melange 는
   * XXS·XS·L·XXL 만 있었고 화면에서도 S·M·XL 에 줄이 그어져 있었다. 그런데 화면 읽기가
   * 줄 그은 사이즈를 못 알아봐 S·M·XL 을 '있음'으로 읽었고, 그게 그대로 재고가 됐다.
   * 캐나다구스도 같은 구조다(화면 읽기가 Shopify 품절 표시를 못 알아본다 — mergedAvailability).
   */
  const listed = BRANDS[brand].ca.omitsSoldOut
    ? new Set(rows.filter((r) => r.colour && r.size.label !== '-').map((r) => `${r.colour}|${r.size.label}`))
    : null;
  const listedColours = listed ? new Set([...listed].map((k) => k.split('|')[0] ?? '')) : null;

  const ctx: MergeContext = {
    brand,
    checkedAt,
    productCode,
    productName,
    url: capture.url,
    siteListed: listed && listedColours ? { pairs: listed, colours: listedColours } : null,
  };

  // 사이트가 사이즈 축을 다 싣는 브랜드면 그 축에 없는 화면 라벨은 버린다 (siteListsAllSizes)
  const siteAxis = BRANDS[brand].ca.siteListsAllSizes
    ? new Set(rows.map((r) => r.size.label).filter((l) => l !== '-'))
    : null;
  const keep = (o: DomOption) => !siteAxis || siteAxis.size === 0 || siteAxis.has(o.label.trim());

  let out = rows;
  for (const pass of passes) {
    const sizes = (pass.sizes ?? []).filter(keep);
    if (sizes.length) out = mergeColourSizes(out, pass.colour, sizes, ctx);
  }
  return out;
}

/**
 * 사이즈처럼 생긴 라벨만 받는다.
 *
 * 북마클릿에도 같은 규칙이 있지만, 사용자가 재설치하기 전에 만든 캡처가 계속 들어온다.
 * 실측 사고(랄프로렌 638616): 수량 선택 드롭다운의 "1" 이 사이즈 축에 열로 섞여
 * 존재하지 않는 사이즈가 리포트에 생겼다. 마지막 관문을 서버 쪽에도 둔다.
 */
const SIZE_TOKEN =
  /^(XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|(XXS|XS|S|M|L|XL|XXL)\/(XS|S|M|L|XL|XXL)|([5-9]|1[0-5])(\.5)?)$/i;

export function looksLikeSize(label: string): boolean {
  return SIZE_TOKEN.test(label.trim());
}

/**
 * 품절을 안 싣는 사이트에서, 빠진 칸을 품절로 채운다.
 *
 * 캐나다구스는 offer 를 전부 `InStock` 으로 주고 **품절 사이즈는 목록에서 뺀다**
 * (실측 285/285 InStock). 그대로 두면 리포트가 늘 `7/7` 이라 품절이 보이지 않는다.
 *
 * 같은 페이지의 **다른 색상에서 본 사이즈**를 축으로 삼는다. 그 페이지가 파는
 * 사이즈 범위를 사이트 스스로 말해 준 것이라, 카탈로그의 추정 사이즈보다 정확하다.
 * 색상이 하나뿐이면 축을 세울 근거가 없으므로 손대지 않는다.
 *
 * 없는 것을 있다고 하지 않는다 — 채우는 값은 언제나 품절이다.
 */
export function fillOmittedSoldOut(rows: StockRow[]): StockRow[] {
  const colours = new Set(rows.map((r) => r.colour).filter((c): c is string => !!c));
  if (colours.size < 2) return rows;

  const axis = [...new Set(rows.map((r) => r.size.label))].filter((l) => l !== '-');
  if (axis.length === 0) return rows;

  const have = new Set(rows.map((r) => `${r.colour}|${r.size.label}`));
  const out = [...rows];

  for (const colour of colours) {
    const template = rows.find((r) => r.colour === colour);
    if (!template) continue;
    /*
     * 사이즈를 하나도 모르는 색은 채우지 않는다. 그건 빠진 게 아니라 **못 읽은** 것이다 —
     * 랄프로렌 색상 페이지 읽기가 실패한 색이 그렇다. 품절로 몰면 모르는 걸 품절이라 적는 셈이다.
     */
    if (!rows.some((r) => r.colour === colour && r.size.label !== '-')) continue;
    for (const label of axis) {
      if (have.has(`${colour}|${label}`)) continue;
      out.push({
        ...template,
        sku: null,
        gtin: null,
        size: { declared: label, code: label, width: null, label },
        availability: 'out_of_stock',
      });
    }
  }
  return out;
}

type MergeContext = {
  brand: BrandKey;
  checkedAt: string;
  productCode: string | null;
  productName: string;
  url: string;
  /** 사이트(JSON-LD)가 적은 색상·사이즈. 살 수 있는 것만 싣는 브랜드에서만 있다 (applyDomTruth). */
  siteListed: { pairs: Set<string>; colours: Set<string> } | null;
};

/** Shopify 같은 플랫폼의 내부 번호(12자리 이상 숫자). 브랜드 상품코드가 아니다. */
function isPlatformId(code: string | null): boolean {
  return !!code && /^\d{12,}$/.test(code);
}

/**
 * 화면 값과 사이트 값이 다를 때 어느 쪽을 쓰나.
 *
 * **화면은 품절을 더할 수만 있고, 사이트가 적은 품절을 되살리지는 못한다.**
 *
 *   랄프로렌  JSON-LD 가 전부 InStock 이라 거짓말을 한다 → 화면의 품절이 이겨야 한다
 *   캐나다구스 JSON-LD 가 품절을 정확히 적는데, 화면 읽기가 Shopify 의 품절 표시를
 *             못 알아본다(실측 2026-10: XS 품절을 '고를 수 있음'으로 읽었다)
 *             → 화면의 '있음'이 이기면 **없는 재고를 판다**
 *
 * 둘이 엇갈리면 품절 쪽을 믿는다. 틀려도 한 벌 덜 파는 것이지, 없는 걸 파는 게 아니다.
 */
function mergedAvailability(
  fromScreen: boolean,
  fromSite: StockRow['availability'] | undefined,
): StockRow['availability'] {
  if (!fromScreen) return 'out_of_stock';
  if (fromSite === 'out_of_stock' || fromSite === 'discontinued' || fromSite === 'low_stock') {
    return fromSite;
  }
  return 'in_stock';
}

/** 색상 하나의 화면 사이즈를 기존 행에 합친다. */
function mergeColourSizes(
  current: StockRow[],
  rawColour: string | null,
  sizes: DomOption[],
  ctx: MergeContext,
): StockRow[] {
  // 어느 색상인지 모르면 어느 줄에 합칠지 알 수 없다.
  const colour = normalizeColour(rawColour);
  if (!colour) return current;

  const others = current.filter((r) => r.colour !== colour);
  const mine = current.filter((r) => r.colour === colour);
  const template = mine[0] ?? current[0];

  const byLabel = new Map(mine.map((r) => [r.size.label, r]));

  for (const opt of sizes) {
    if (!looksLikeSize(opt.label)) continue;
    const size = normalizeSize(ctx.brand, opt.label, byLabel.get(opt.label)?.sku ?? null);
    const existing = byLabel.get(size.label);

    byLabel.set(size.label, {
      brand: ctx.brand,
      productCode: ctx.productCode,
      productName: ctx.productName,
      productUrl: ctx.url,
      sku: existing?.sku ?? null,
      gtin: existing?.gtin ?? null,
      styleCode: existing?.styleCode ?? null,
      colour,
      colourCode: existing?.colourCode ?? null,
      size,
      availability:
        // 사이트가 이 색상의 사이즈를 적었는데 이 사이즈는 빠뜨렸다 → 품절 (applyDomTruth 주석)
        ctx.siteListed?.colours.has(colour) && !ctx.siteListed.pairs.has(`${colour}|${size.label}`)
          ? 'out_of_stock'
          : mergedAvailability(opt.available, existing?.availability),
      priceCents: existing?.priceCents ?? template?.priceCents ?? null,
      listPriceCents: existing?.listPriceCents ?? template?.listPriceCents ?? null,
      onSale: existing?.onSale ?? template?.onSale ?? false,
      checkedAt: ctx.checkedAt,
      source: 'manual',
    });
  }

  /*
   * 사이즈를 알아냈으면 "색상만 알고 사이즈는 모름" 자리표시(`-`)는 지운다.
   * 남겨 두면 그 한 줄이 재고 한 칸으로 세어져 요약이 실제보다 좋아 보인다
   * (실측: 638616 이 사이즈를 하나도 못 받고 "재고 15/15" 로 실렸다).
   */
  if ([...byLabel.keys()].some((l) => l !== '-')) byLabel.delete('-');

  return [...others, ...byLabel.values()];
}

/**
 * 같은 상품의 여러 캡처를 하나로 합친다.
 *
 * 사이트는 **선택된 색상의 사이즈만** 화면에 보여 준다. 그래서 전체 매트릭스를 채우려면
 * 색상을 바꿔 가며 여러 번 캡처해야 하고, 그 결과를 덮어쓰면 마지막 색상만 남는다.
 * variant 키(SKU 또는 색상+사이즈)로 합치되, 나중에 잡힌 값이 이긴다.
 */
export function mergeProductStock(parts: ProductStock[]): ProductStock {
  const base = parts.reduce((a, b) => (a.checkedAt >= b.checkedAt ? a : b));

  /*
   * 가장 새 캡처가 '페이지 없음' 이면 옛 재고를 끌어오지 않는다. 시간 초과 같은 일시 실패는
   * 옛 행을 보여 주는 게 낫지만, 404 는 공식몰이 그 상품을 내렸다는 답이다 — 옛 행을 붙이면
   * 사라진 상품이 재고 있는 것처럼 읽힌다. 이름·코드만 마지막으로 읽힌 캡처에서 빌린다.
   */
  if (base.error === PAGE_GONE_REASON) {
    const lastGood = parts
      .filter((p) => p.rows.length > 0)
      .reduce<ProductStock | null>((a, b) => (!a || b.checkedAt > a.checkedAt ? b : a), null);
    return {
      ...base,
      productName: lastGood?.productName ?? base.productName,
      productCode: lastGood?.productCode ?? base.productCode,
      rows: [],
    };
  }
  const byKey = new Map<string, StockRow>();

  for (const p of [...parts].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt))) {
    for (const r of p.rows) {
      byKey.set(r.sku ?? `${r.colour ?? ''}|${r.size.label}`, r);
    }
  }

  /*
   * 캡처를 합친 뒤에도 "사이즈를 알아냈으면 `-` 자리표시는 지운다"(mergeColourSizes)를 지킨다.
   *
   * 실측(2026-12-15 랄프로렌 625239·638616·638619): 11월 캡처는 사이즈를 못 읽어 색상마다 `-` 한 줄만
   * 남겼고, 12월 캡처는 같은 색상의 사이즈 6~7개를 읽었다. 새 캡처 안에서는 `-` 가 지워졌지만 옛 캡처의
   * `-` 는 키가 달라 덮이지 않고 살아남았다 — 적재에서 ONE SIZE 로 읽혀 매 회차 '못 붙음' 21행이 됐고,
   * 리포트에서는 재고 한 칸으로 세어졌다.
   *
   * 색상도 모르는 `-`(상품 단위 자리표시, 634135·100058394)는 상품에 사이즈 줄이 하나라도 있으면 지운다.
   */
  const sized = [...byKey.values()].filter((r) => r.size.label !== '-');
  const sizedColours = new Set(sized.map((r) => r.colour));
  const rows = [...byKey.values()]
    .filter((r) => r.size.label !== '-' || (r.colour === null ? sized.length === 0 : !sizedColours.has(r.colour)))
    .sort(
      (a, b) =>
        (a.colour ?? '').localeCompare(b.colour ?? '') || compareSizes(a.size.label, b.size.label),
    );

  /*
   * 이름·코드는 **재고가 읽힌** 마지막 캡처에서 가져온다. 확장은 한 회차에 일부만 열어서
   * 나머지는 빈 캡처(제목·JSON-LD 없음)로 오고, 차단되면 제목이 'Access Denied' 다. 가장 새 캡처의
   * 이름을 그대로 쓰면 리포트에 `prod11870457` · `fzed06nf3n` · `Access Denied` 가 상품명으로 뜬다
   * (실측 2026-11-20: 룰루레몬 53개 중 36개).
   */
  const named = base.rows.length > 0
    ? base
    : parts
        .filter((p) => p.rows.length > 0)
        .reduce<ProductStock | null>((a, b) => (!a || b.checkedAt > a.checkedAt ? b : a), null);

  return {
    ...base,
    productName: named?.productName ?? base.productName,
    productCode: base.productCode ?? named?.productCode ?? null,
    rows,
    error: rows.length === 0 ? base.error : null,
  };
}

/**
 * 디렉터리에서 수집 파일을 읽는다.
 * 같은 URL 이 여러 번 잡혔으면 합친다(색상별로 나눠 캡처하는 경우).
 */
export async function importCaptures(
  dir: string,
  opts: {
    catalogFp?: string;
    targetsFp?: string;
    /**
     * 채워 준다: 가장 새 확장 캡처가 "이 컴퓨터는 맡지 않는다" 고 적은 브랜드.
     * 컴퓨터마다 브랜드를 나눠 수집하면, 맡지 않은 브랜드는 '미수집' 이 아니다.
     */
    brandsOff?: Set<string>;
  } = {},
): Promise<ProductStock[]> {
  let files: string[];
  try {
    files = (await readdir(dir)).filter(
      (f) => f.startsWith(CAPTURE_FILE_PREFIX) && f.endsWith('.json'),
    );
  } catch {
    throw new Error(`디렉터리를 읽지 못했다: ${dir}`);
  }

  if (files.length === 0) {
    throw new Error(
      `${dir} 에 수집 파일이 없다.\n` +
        `북마클릿으로 상품 페이지에서 저장한 ${CAPTURE_FILE_PREFIX}*.json 을 찾는다.\n` +
        `설치 방법: npm run bookmarklet`,
    );
  }

  // URL 을 정규화해 묶는다 — 색상 선택이 해시·쿼리로 붙어 같은 상품이 갈라지지 않게.
  const byProduct = new Map<string, ProductStock[]>();
  let skipped = 0;
  let detailsOnly = 0;
  let batchFiles = 0;
  /** 캡처에 실린 카탈로그 지문들. 지금 카탈로그와 다르면 북마클릿이 낡았다. */
  const seenFps = new Set<string>();
  /** 확장 캡처에 실린 '열기로 되어 있던 페이지' 지문들. */
  const seenTargetFps = new Set<string>();
  /** 종류별(확장·목록수집·단건) 가장 새 캡처의 코드 지문. 낡은 코드를 알아보는 데 쓴다. */
  const newestCode = new Map<CaptureKind, { at: string; fp: string | null }>();
  /** 가장 새 확장 캡처의 brandsOff. 설정을 바꾸면 그다음 회차부터 따른다. */
  let newestOff: { at: string; off: string[] } | null = null;

  for (const f of files.sort()) {
    try {
      const capture = JSON.parse(await readFile(join(dir, f), 'utf8')) as StockCapture;
      if (!capture?.url || (!Array.isArray(capture.jsonld) && !capture.batch)) {
        skipped += 1;
        continue;
      }
      const kind = captureKind(capture);
      const prev = newestCode.get(kind);
      if (!prev || capture.capturedAt > prev.at) {
        newestCode.set(kind, { at: capture.capturedAt, fp: capture.codeFp ?? null });
      }

      if (capture.batch?.length) {
        batchFiles += 1;
        if (capture.source === 'extension') {
          // 확장은 대상 목록으로 본다. 상품 목록 지문은 확장에 맞지 않는다.
          seenTargetFps.add(capture.targetsFp ?? NO_FINGERPRINT);
          if (!newestOff || capture.capturedAt > newestOff.at) {
            newestOff = { at: capture.capturedAt, off: Array.isArray(capture.brandsOff) ? capture.brandsOff : [] };
          }
        } else {
          // 지문이 아예 없으면 지문 기능보다 오래된 북마클릿이다 — 그 자체로 낡았다.
          seenFps.add(capture.catalogFp ?? NO_FINGERPRINT);
        }
      }

      for (const stock of captureToStocks(capture)) {
        /*
         * 고시만 읽으러 확장이 연 페이지(알로, 2026-12-23). 재고는 서버가 Shopify `.js` 로 읽는다 —
         * 이 브랜드의 JSON-LD 는 색상·사이즈 축이 없어 재고로 옮기면 틀린 줄이 생긴다.
         * 고시는 collect.ts 가 같은 파일을 따로 읽으므로 여기서 버려도 잃지 않는다.
         */
        if (BRANDS[stock.brand]?.ca.detailsViaBrowser) {
          detailsOnly += 1;
          continue;
        }
        const key = canonicalUrl(stock.productUrl);
        const list = byProduct.get(key) ?? [];
        list.push(stock);
        byProduct.set(key, list);
      }
    } catch {
      skipped += 1;
    }
  }

  /*
   * 북마클릿은 등록 상품 목록을 **안에 박아** 배포한다. 상품을 추가해도 브라우저의
   * 북마크는 옛 목록 그대로라, 새 상품이 수집에서 조용히 빠진다.
   * 사람이 기억할 일이 아니므로 여기서 말해 준다.
   */
  if (opts.catalogFp && seenFps.size > 0 && !seenFps.has(opts.catalogFp)) {
    log.warn(
      '북마클릿이 낡았다 — 심겨 있는 등록 상품 목록이 지금 카탈로그와 다르다.\n' +
        '  새로 등록한 상품은 목록수집에서 조용히 빠진다.\n' +
        '  npm run bookmarklet 으로 다시 설치해라 (두 버튼 다시 드래그).',
    );
  }

  /*
   * 상품 목록이 그대로여도 **열 페이지 목록**은 바뀔 수 있다. 실측: 캐나다구스 URL 을
   * 카탈로그에 채워 대상이 15 → 29페이지가 됐는데 카탈로그 지문은 변하지 않아
   * 위 경고가 울리지 않았고, 크롬의 옛 확장이 캐나다구스 8건을 통째로 건너뛰었다.
   */
  if (opts.targetsFp && seenTargetFps.size > 0 && !seenTargetFps.has(opts.targetsFp)) {
    log.warn(
      '크롬 확장이 낡았다 — 심겨 있는 수집 대상이 지금과 다르다.\n' +
        '  새로 주소를 채운 상품은 확장이 열지 않아 조용히 빠진다.\n' +
        '  npm run extension 으로 다시 만들고 chrome://extensions 에서 새로고침(⟳) 해라.',
    );
  }

  for (const line of staleCodeWarnings(newestCode)) log.warn(line);

  if (opts.brandsOff && newestOff) {
    for (const b of (newestOff as { off: string[] }).off) opts.brandsOff.add(b);
    if (opts.brandsOff.size > 0) log.info(`이 컴퓨터가 맡지 않는 브랜드: ${[...opts.brandsOff].join(', ')}`);
  }

  const multi = [...byProduct.values()].filter((v) => v.length > 1).length;
  log.info(
    `수집 파일 ${files.length}건${batchFiles ? ` (목록수집 ${batchFiles}건)` : ''} → 상품 ${byProduct.size}건` +
      (multi ? ` · ${multi}건은 여러 캡처를 병합` : '') +
      (skipped ? ` · 형식 불일치 ${skipped}건 무시` : '') +
      (detailsOnly ? ` · 고시만 읽은 페이지 ${detailsOnly}건(재고는 서버 수집)` : ''),
  );

  return [...byProduct.values()].map((parts) =>
    parts.length === 1 ? parts[0]! : mergeProductStock(parts),
  );
}

export type CaptureKind = 'extension' | 'batch' | 'single';

export function captureKind(c: StockCapture): CaptureKind {
  if (c.source === 'extension') return 'extension';
  return c.batch?.length ? 'batch' : 'single';
}

/**
 * 가장 새 캡처를 만든 코드가 지금 코드와 다르면 알려 준다.
 *
 * 옛 캡처가 옛 코드인 건 당연하다 — **가장 새 것**만 본다. 그게 낡았으면 지금도
 * 옛 코드가 돌고 있다는 뜻이다. 지문이 아예 없으면 지문 기능보다 오래된 코드다.
 */
export function staleCodeWarnings(
  newest: Map<CaptureKind, { at: string; fp: string | null }>,
  expected: Record<CaptureKind, string> = {
    extension: extensionCodeFp(),
    batch: batchCodeFp(),
    single: bookmarkletCodeFp(),
  },
): string[] {
  const how: Record<CaptureKind, string> = {
    extension: '크롬 확장 코드가 낡았다 — 고친 수집 규칙이 적용되지 않은 채 돌고 있다.\n' +
      '  npm run extension 으로 다시 만들고 chrome://extensions 에서 새로고침(⟳) 해라.',
    batch: '목록수집 북마클릿이 낡았다 — 고친 수집 규칙이 적용되지 않았다.\n' +
      '  npm run bookmarklet 으로 설치 페이지를 다시 만들고 버튼을 북마크바로 다시 끌어다 놓아라.',
    single: '재고수집(단건) 북마클릿이 낡았다 — 고친 수집 규칙이 적용되지 않았다.\n' +
      '  npm run bookmarklet 으로 설치 페이지를 다시 만들고 버튼을 북마크바로 다시 끌어다 놓아라.',
  };
  const out: string[] = [];
  for (const [kind, seen] of newest) {
    if (seen.fp !== expected[kind]) out.push(how[kind]);
  }
  return out;
}

/** 지문 기능 이전에 만들어진 캡처. 지문이 없다는 것 자체가 낡았다는 뜻이다. */
const NO_FINGERPRINT = '(없음)';

/** 색상 선택 등으로 붙는 쿼리·해시를 떼어 같은 상품을 하나로 본다. */
export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url;
  }
}
