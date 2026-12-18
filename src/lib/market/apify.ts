/**
 * Apify `zen-studio/naver-shopping-scraper` 결과 → 판매처 가격(Offer).
 *
 * 「시세」 화면이 확장 캡처와 같은 검토표로 다루도록 같은 Offer 모양으로 바꾼다 (운영자 요청 2026-12-16).
 * **이 파일은 Actor 를 돌리지 않는다.** 사장님이 Apify 에서 돌려 내려받은 JSON 만 읽는다.
 * 네이버 robots.txt 와의 관계는 사장님이 판단한다 — 이 프로젝트의 수집기는 패시브 캡처만 써 왔다.
 *
 * 필드 (실제 결과 run f7AVduk4E8g9kBJvW 기준, 2026-12-16):
 *   salePrice           할인 전 정가 — 취소선 가격(listPriceKrw)
 *   discountedSalePrice 실제 판매가 — priceKrw
 *   productDeliveryInfo.baseFee  배송비
 *   isOverseaProduct · isCustomsDutySeparate  해외 판매처 · 관부가세 별도
 *   catalogWinnerCandidates      같은 가격비교 묶음의 최저가 판매처 — 따로 한 줄로 낸다
 *   sellers (includeSellers)     가격비교 묶음의 판매처 전부 { mallName, price, listPrice, deliveryFee, … }
 *                                — 판매처마다 한 줄. 공식몰·백화점이 같은 정가를 내서 정발가 다수결의 재료가 된다
 *   officialCertifiedMallType = OFFICIAL_BRAND_MALL · isBrandStore · sellers[].isOfficialMall
 *                                — 네이버가 인증한 브랜드 공식 판매처. 정발가 근거로 본다 (Offer.official)
 *
 * 검색 1위가 우리 상품이 아닐 때가 있다(아톰 후디 여성 → 아톰 SV 후디). 그런 줄은 품번이 달라
 * 매칭(match.ts)에서 떨어진다 — 여기서는 거르지 않는다 (회계 재무 시험 결과, 2026-12-16).
 */
import { canonicalUrl, saneOffer, taxIncludedOf, type Offer } from './naver-capture';
import { naverSearchUrl } from './search-links';

type Url = { pcUrl?: string; mobileUrl?: string };

export type ApifySeller = {
  mallName?: string | null;
  productName?: string | null;
  price?: number | null;
  listPrice?: number | null;
  deliveryFee?: number | null;
  pcProductUrl?: string | null;
  isOfficialMall?: boolean;
  hasCustomsDuty?: boolean;
};

export type ApifyNaverItem = {
  nvMid?: number | string;
  productName?: string;
  catalogName?: string | null;
  mallName?: string | null;
  salePrice?: number | null;
  discountedSalePrice?: number | null;
  productDeliveryInfo?: { baseFee?: number | null } | null;
  isOverseaProduct?: boolean;
  isCustomsDutySeparate?: boolean;
  officialCertifiedMallType?: string | null;
  isBrandStore?: boolean;
  sellers?: ApifySeller[] | null;
  productUrl?: Url | null;
  productPageUrl?: string | null;
  keyword?: string | null;
  scrapedAt?: string | null;
  catalogWinnerCandidates?: {
    mallName?: string | null;
    url?: Url | null;
    salePrice?: number | null;
    discountedSalePrice?: number | null;
    deliveryFee?: number | null;
  }[] | null;
};

const MIN_PRICE = 10_000;
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

/** 할인가가 있으면 판매가, 정가는 그보다 클 때만 취소선으로 남긴다. */
function prices(sale: unknown, discounted: unknown): { price: number; list: number | null } | null {
  const s = int(sale);
  const d = int(discounted);
  const price = d && d >= MIN_PRICE ? d : s;
  if (!price || price < MIN_PRICE) return null;
  return { price, list: s && s > price ? s : null };
}

export function isApifyNaverItems(v: unknown): v is ApifyNaverItem[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((x) => !!x && typeof x === 'object' && 'productName' in x && ('discountedSalePrice' in x || 'salePrice' in x))
  );
}

export function offersFromApify(items: ApifyNaverItem[]): Offer[] {
  const out: Offer[] = [];
  for (const it of items) {
    const p = prices(it.salePrice, it.discountedSalePrice);
    const title = (it.productName ?? '').trim();
    if (!p || !title) continue;
    const overseas = it.isOverseaProduct === true;
    const page = it.keyword ? naverSearchUrl(it.keyword) : '';
    const capturedAt = it.scrapedAt ?? new Date().toISOString();
    // 품번은 판매처 상품명에 없을 때가 있다 — 가격비교 묶음 이름(`… AJPFM09556`)도 매칭에 넣는다
    const text = [title, it.catalogName ?? ''].join('\n');

    out.push({
      title,
      mall: it.mallName?.trim() || null,
      priceKrw: p.price,
      listPriceKrw: p.list,
      shippingKrw: int(it.productDeliveryInfo?.baseFee),
      overseas,
      taxIncluded: overseas ? it.isCustomsDutySeparate === false : null,
      bundle: !it.mallName,
      url: canonicalUrl(it.productPageUrl ?? it.productUrl?.pcUrl ?? ''),
      page,
      capturedAt,
      text,
      official: it.officialCertifiedMallType === 'OFFICIAL_BRAND_MALL' || it.isBrandStore === true,
    });

    /*
     * 가격비교 묶음의 판매처들. 해외 여부는 묶음을 따른다 — 판매처 줄의 hasCustomsDuty 는
     * 해외 구매대행에서도 false 로 오는 일이 많았다(시험B 알로 8곳 전부). 관부가세 포함가는 상품명에 적혀 온다.
     */
    for (const sl of it.sellers ?? []) {
      const sp = prices(sl.listPrice, sl.price);
      const name = (sl.productName ?? it.catalogName ?? '').trim();
      if (!sp || !sl.mallName || !name) continue;
      // 검색 1위 판매처도 이 목록에 다시 나온다 — 두 번 세면 정발가 "두 곳 일치"가 거짓으로 선다
      if (it.mallName && sl.mallName.trim() === it.mallName.trim()) continue;
      const sOverseas = overseas || sl.hasCustomsDuty === true;
      out.push({
        title: name,
        mall: sl.mallName.trim(),
        priceKrw: sp.price,
        listPriceKrw: sp.list,
        shippingKrw: int(sl.deliveryFee),
        overseas: sOverseas,
        taxIncluded: taxIncludedOf(name, sOverseas),
        bundle: false,
        url: canonicalUrl(sl.pcProductUrl ?? ''),
        page,
        capturedAt,
        // 판매처 상품명에 품번이 빠져도 묶음 이름에는 있다
        text: [name, it.catalogName ?? ''].join('\n'),
        official: sl.isOfficialMall === true,
      });
    }

    // 같은 묶음의 최저가 판매처. 상품명은 결과에 없으므로 묶음 이름을 쓴다.
    for (const c of it.catalogWinnerCandidates ?? []) {
      const cp = prices(c.salePrice, c.discountedSalePrice);
      if (!cp || !c.mallName || !it.catalogName) continue;
      out.push({
        title: it.catalogName,
        mall: c.mallName.trim(),
        priceKrw: cp.price,
        listPriceKrw: cp.list,
        shippingKrw: int(c.deliveryFee),
        // 후보 줄에는 해외 표시가 없다. 묶음 이름에 해외 표기가 없으면 국내로 본다.
        overseas: false,
        taxIncluded: null,
        bundle: false,
        url: canonicalUrl(c.url?.pcUrl ?? ''),
        page,
        capturedAt,
        text: it.catalogName,
      });
    }
  }

  // 같은 판매처·주소·가격은 한 줄로 (검색어 둘에서 같은 상품이 나온다)
  const seen = new Set<string>();
  return out.map(saneOffer).filter((o): o is Offer => {
    if (!o) return false;
    const k = `${o.mall ?? ''}|${o.url}|${o.priceKrw}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
