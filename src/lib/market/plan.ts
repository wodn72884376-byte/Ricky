/**
 * 시세 화면의 검토표 — 캡처 → 판매처 가격 → 우리 상품 → 반영안. 브라우저에서 돈다(캡처는 수 MB).
 * 미리 체크하는 기준: 정발가는 확신(두 곳 이상 일치 · 공식 판매처)하고 지금 값과 다를 때,
 * 경쟁가는 품번으로 찾았고 배송비를 읽었을 때. 이름으로 찾은 줄은 사람이 체크한다.
 */
import {
  buildIndex,
  matchByName,
  matchOffer,
  planCompetitors,
  planRetail,
  type CatalogProduct,
  type CompetitorRow,
  type Match,
  type RetailRow,
} from './match';
import { offersFromCaptures, type MarketCapture, type Offer } from './naver-capture';

export type PlanProduct = CatalogProduct & { ourTotalKrw: number | null };
export type Cheaper = { product: CatalogProduct; offer: Offer; ours: number };
export type Plan = {
  offers: number;
  matched: number;
  retail: (RetailRow & { checked: boolean })[];
  competitors: (CompetitorRow & { checked: boolean; cheapest: boolean })[];
  cheaper: Cheaper[];
};

export function analyze(captures: MarketCapture[], catalog: PlanProduct[]): Plan {
  return analyzeOffers(offersFromCaptures(captures), catalog);
}

/** 판매처 가격 목록에서 바로 — Apify 결과(apify.ts)가 이 길로 들어온다. */
export function analyzeOffers(offers: Offer[], catalog: PlanProduct[]): Plan {
  const idx = buildIndex(catalog);
  const matched: { offer: Offer; match: Match }[] = [];
  const dup = new Set<string>();
  for (const offer of offers) {
    // 품번이 먼저다. 이름은 해외 판매처만 — 사람이 체크한다.
    // 네이버 인증 공식 판매처도 이름으로 찾는다 — 폴로 한국 품번(MNPO…)은 캐나다 스타일 번호와 겹치는 데가 없다.
    // 이름으로 찾은 줄은 미리 체크하지 않는다(match.ts planRetail).
    const byName = (offer.overseas || offer.official === true) && !offer.bundle;
    const match = matchOffer(offer, idx) ?? (byName ? matchByName(offer, idx) : null);
    if (!match) continue;
    // 같은 판매처의 같은 목록이 여러 검색어·파일에서 또 나온다. 한 번만 센다 — 두 번 세면 정발가 '일치 판매처 수'가 부푼다.
    const key = `${match.product.id}|${offer.mall ?? ''}|${offer.title}|${offer.priceKrw}`;
    if (dup.has(key)) continue;
    dup.add(key);
    matched.push({ offer, match });
  }
  const seen = new Set<string>();
  const competitors = planCompetitors(matched).map((c) => {
    const cheapest = c.totalKrw !== null && !seen.has(c.product.id);
    if (cheapest) seen.add(c.product.id);
    return { ...c, checked: c.confident, cheapest };
  });
  const ours = new Map(catalog.map((p) => [p.id, p.ourTotalKrw]));
  const cheaper = matched
    .filter(({ offer }) => !offer.overseas && !offer.bundle)
    .map(({ offer, match }) => ({ product: match.product, offer, ours: ours.get(match.product.id) ?? 0 }))
    .filter((x) => x.ours > 0 && x.offer.priceKrw + (x.offer.shippingKrw ?? 0) < x.ours);
  return {
    offers: offers.length,
    matched: matched.length,
    retail: planRetail(matched).map((r) => ({ ...r, checked: r.confident && r.proposedKrw !== r.product.krRetailKrw })),
    competitors,
    cheaper,
  };
}

