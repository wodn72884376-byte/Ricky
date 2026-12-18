/**
 * 「RICKY 시세수집」 확장이 저장한 네이버 쇼핑 화면 → 판매처별 가격.
 *
 * 확장은 카드의 글자·링크·취소선만 원본으로 남기고(스크래핑/price-extension/content.js),
 * 해석은 전부 여기서 한다. 네이버가 마크업을 바꾸면 이 파일만 고친다.
 *
 * 한국 판매처 가격은 **관부가세 별도**가 기본이다(운영자 확인 2026-12-15).
 * 카드에 "관부가세 포함"이 명시된 경우만 포함가로 본다.
 */

export type RawCard = {
  page: string;
  capturedAt: string;
  text: string;
  del?: string[];
  hints?: Record<string, string[]>;
  links?: { href: string; text: string }[];
  imgAlt?: string[];
};

export type RawPage = { page: string; capturedAt: string; nextData?: string };

export type MarketCapture = {
  kind: 'ricky-market-capture';
  version: 1;
  savedAt: string;
  pages: RawPage[];
  cards: RawCard[];
  /** 페이지 뼈대 HTML (확장 1.1+). 카드 찾기가 빗나갔을 때 실제 마크업을 보고 고치기 위한 것. */
  snapshots?: { page: string; capturedAt: string; cards: number; html: string }[];
};

export type Offer = {
  title: string;
  /** 판매처. 카드에서 못 읽으면 null — 사람이 채운다. */
  mall: string | null;
  priceKrw: number;
  /** 취소선 가격(정가). 국내 공식 판매처에서는 이것이 정발가다. */
  listPriceKrw: number | null;
  /** 0 = 무료. null = 카드에 없음(모름). */
  shippingKrw: number | null;
  overseas: boolean;
  /** 관부가세 포함가인가. 국내 판매처는 null(해당 없음). */
  taxIncluded: boolean | null;
  /** 가격비교 묶음 카드(판매처 여럿). 판매처 한 곳의 가격이 아니다. */
  bundle: boolean;
  url: string;
  page: string;
  capturedAt: string;
  /** 매칭용 원문(상품명·글자 전부). */
  text: string;
  /**
   * 네이버가 인증한 브랜드 공식 판매처인가 (Apify 결과의 `officialCertifiedMallType` · `isOfficialMall`).
   * 판매처 이름에 브랜드명이 없어도(`더현대` 아님, `TUMI 투미` 같은 공식몰) 정발가 근거로 본다. 캡처에는 없다.
   */
  official?: boolean;
};

/*
 * 숫자 바로 뒤에서는 가격이 시작하지 않는다. 네이버 카드 본문은 상품명 끝의 색상 코드와 가격이
 * 붙어 나온다 — `… 2051M 90612,562,600원` 을 `612,562,600원` 으로 읽어 정발가 반영이 통째로
 * 막혔다(2026-12-16, 캐나다구스 89장). 이런 카드는 따로 담긴 가격 칸(del·hints)에서 값을 얻는다.
 */
const PRICE_G = /(?<![\d,])(\d{1,3}(?:,\d{3})+)\s*원/g;
const MIN_PRICE = 10_000;

const won = (s: string) => Number(s.replace(/,/g, ''));

/** 1억 원 이상은 판매가가 아니다 — 숫자 두 개가 붙어 읽힌 것 (반영 검사가 거절한다, actions.ts) */
const MAX_PRICE = 100_000_000;
const okWon = (v: unknown, min: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) < MAX_PRICE;

/**
 * 해석기가 무엇을 읽었든 반영 검사(actions.ts)를 통과할 수 있는 값만 남긴다.
 * 판매가가 이상하면 그 줄을 버리고, 정가·배송비만 이상하면 그 칸만 비운다.
 * 실측(2026-12-16): 이상한 값 하나가 반영 전체를 「정발가 값이 올바르지 않습니다」로 막았다.
 */
export function saneOffer(o: Offer | null): Offer | null {
  if (!o || !okWon(o.priceKrw, MIN_PRICE)) return null;
  return {
    ...o,
    listPriceKrw: okWon(o.listPriceKrw, MIN_PRICE) && o.listPriceKrw > o.priceKrw ? o.listPriceKrw : null,
    shippingKrw: okWon(o.shippingKrw, 0) ? o.shippingKrw : null,
  };
}

function pricesIn(s: string): number[] {
  return [...s.matchAll(PRICE_G)].map((m) => won(m[1]));
}

/** 상품 가격이 아닌 금액(배송비·적립·쿠폰·할부)을 거른다. */
function productPrices(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(PRICE_G)) {
    const before = text.slice(Math.max(0, m.index! - 10), m.index!);
    const after = text.slice(m.index! + m[0].length, m.index! + m[0].length + 4);
    if (/배송|적립|포인트|쿠폰|리뷰|월\s*$|추가/.test(before)) continue;
    if (/적립|할인|쿠폰/.test(after)) continue;
    // 앱 전용 쿠폰을 쓴 「최대할인가」는 누구나 내는 값이 아니다 — 판매가를 쓴다.
    if (/^\s*최대\s*할인가/.test(text.slice(m.index! + m[0].length, m.index! + m[0].length + 12))) continue;
    const v = won(m[1]);
    if (v >= MIN_PRICE) out.push(v);
  }
  return out;
}

export function shippingOf(text: string): number | null {
  const flat = text.replace(/\s+/g, ' ');
  if (/무료\s*배송|배송비\s*:?\s*무료/.test(flat)) return 0;
  const m = flat.match(/배송비\s*:?\s*(\d{1,3}(?:,\d{3})*)\s*원/);
  return m ? won(m[1]) : null;
}

export function isOverseas(text: string): boolean {
  return /해외|관부가세|구매대행|직구/.test(text);
}

export function taxIncludedOf(text: string, overseas: boolean): boolean | null {
  if (!overseas) return null;
  const flat = text.replace(/\s+/g, '');
  if (/관부가세(포함|있음)/.test(flat) && !/관부가세(별도|불포함|미포함)/.test(flat)) return true;
  return false;
}

const BUNDLE = /판매처\s*\d+|쇼핑몰별\s*최저가|가격비교|최저\s*\d/;

/** 스마트스토어·브랜드스토어 상품 주소만 남긴다(광고 리다이렉트 주소는 매번 바뀐다). */
export function canonicalUrl(href: string): string {
  try {
    const u = new URL(href);
    if (/(^|\.)(smartstore|brand)\.naver\.com$/.test(u.hostname) && /\/products\/\d+/.test(u.pathname)) {
      return `${u.origin}${u.pathname}`;
    }
  } catch {
    /* 잘못된 주소는 버린다 */
  }
  return '';
}

function storeIdOf(href: string): string | null {
  try {
    const u = new URL(href);
    if (!/(^|\.)(smartstore|brand)\.naver\.com$/.test(u.hostname)) return null;
    return u.pathname.split('/').filter(Boolean)[0] ?? null;
  } catch {
    return null;
  }
}

const first = (xs?: string[]) => xs?.find((x) => x.trim())?.trim();

/** 네이버 카드의 배지·안내 문구. 판매처·상품명 칸에 섞여 들어온다. */
const JUNK = /^(광고|해외|우수셀러|굿서비스|빅파워|파워|프리미엄|새 창에서 열림|찜하기|방금 클릭|찾아본 브랜드|품절임박|오늘출발|도착보장|N배송|무료배송|최저가|NEW|BEST)$/;

/** 힌트 글자들 → 배지를 뺀 줄들. 상품명 앞에 붙은 `해외` 표시도 뗀다. */
/**
 * 판매처 이름에 붙어 오는 화면 꼬리표를 뗀다 — `광고부티크던새 창에서 열림` → `부티크던`.
 * 떼지 않으면 같은 판매처가 서로 다른 곳으로 세어져 「두 곳 이상 일치」가 한 곳으로도 성립했다.
 */
export function mallName(s: string): string {
  return s
    .replace(/새\s*창에서\s*열림/g, '')
    .replace(/^광고\s*/, '')
    .replace(/\s*(우수셀러|빅파워|프리미엄|파워|굿서비스)$/, '')
    .trim();
}

function cleanLines(xs?: string[]): string[] {
  const out: string[] = [];
  for (const x of xs ?? []) {
    for (let line of x.split('\n')) {
      line = line.replace(/\s+찜하기$/, '').replace(/^해외(?=\S)/, '').trim();
      if (line && !JUNK.test(line) && !out.includes(line)) out.push(line);
    }
  }
  return out;
}

/** 카드 두 개가 하나로 잡혔는가 — 카드마다 `찜하기` 단추가 하나씩 있다. */
export const isMerged = (text: string) => (text.match(/찜하기/g)?.length ?? 0) > 1;

export function parseCard(card: RawCard): Offer | null {
  const text = card.text ?? '';
  if (isMerged(text)) return null;
  const hints = card.hints ?? {};
  const links = card.links ?? [];

  const listCandidates = (card.del ?? [])
    .filter((t) => !/배송|적립|쿠폰/.test(t)) // 캡처 v1 은 delivery 칸도 취소선으로 담았다
    .flatMap(pricesIn)
    .filter((v) => v >= MIN_PRICE);
  let listPrice = listCandidates.length ? Math.max(...listCandidates) : null;

  const listed = new Set(listCandidates);
  let prices = productPrices(text).filter((v) => !listed.has(v));
  if (!listPrice && prices.length >= 2 && /\d{1,2}\s*%/.test(text)) {
    // 취소선을 못 읽었지만 할인율이 붙은 카드 — 큰 값이 정가다.
    listPrice = Math.max(...prices);
    prices = prices.filter((v) => v !== listPrice);
  }
  if (!prices.length && listPrice) prices = [listPrice];
  if (!prices.length) return null;
  const price = Math.min(...prices);
  if (listPrice !== null && listPrice <= price) listPrice = null;

  const titleLink = links.filter((l) => l.text.length >= 8 && !/\d원/.test(l.text)).sort((a, b) => b.text.length - a.text.length)[0];
  const titles = cleanLines([...(hints.title ?? []), ...(hints.name ?? [])]).filter((t) => t.length >= 6);
  const title = titles.sort((a, b) => b.length - a.length)[0] ?? titleLink?.text ?? first(card.imgAlt) ?? text.split('\n')[0];

  const productLink = links.find((l) => canonicalUrl(l.href)) ?? titleLink ?? links[0];
  const url = productLink ? canonicalUrl(productLink.href) : '';

  let mall: string | null =
    cleanLines([...(hints.mall ?? []), ...(hints.seller ?? []), ...(hints.store ?? [])]).map(mallName).find(Boolean) ?? null;
  if (!mall) for (const l of links) if ((mall = storeIdOf(l.href))) break;

  const overseas = isOverseas(text);
  return {
    title: title.trim(),
    mall,
    priceKrw: price,
    listPriceKrw: listPrice,
    shippingKrw: shippingOf(text),
    overseas,
    taxIncluded: taxIncludedOf(text, overseas),
    bundle: BUNDLE.test(text),
    url,
    page: card.page,
    capturedAt: card.capturedAt,
    text: `${title}\n${text}`,
  };
}

/**
 * 첫 화면의 서버 데이터(__NEXT_DATA__)에서 상품을 찾는다. 구조가 공개 규격이 아니라
 * 키 이름으로만 더듬는다 — 상품명·가격·판매처가 함께 있는 객체.
 */
export function offersFromNextData(page: RawPage): Offer[] {
  if (!page.nextData) return [];
  let root: unknown;
  try {
    root = JSON.parse(page.nextData);
  } catch {
    return [];
  }
  const out: Offer[] = [];
  const seen = new Set<unknown>();
  const walk = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || depth > 40 || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    const title = o.productTitle ?? o.productName;
    const price = Number(o.price ?? o.lowPrice ?? o.mobilePrice);
    if (typeof title === 'string' && title.length >= 4 && Number.isFinite(price) && price >= MIN_PRICE) {
      const mall = typeof o.mallName === 'string' && o.mallName ? o.mallName : null;
      const flags = Object.entries(o)
        .filter(([k, x]) => /oversea|abroad|direct/i.test(k) && x && x !== '0' && x !== 'N' && x !== 'false')
        .map(([k]) => k);
      const fee = Number(o.deliveryFee ?? o.dlvryFee ?? o.deliveryFeeContent);
      const overseas = flags.length > 0 || isOverseas(title);
      const href = String(o.mallProductUrl ?? o.crUrl ?? o.adcrUrl ?? '');
      out.push({
        title,
        mall,
        priceKrw: price,
        listPriceKrw: null,
        shippingKrw: Number.isFinite(fee) && fee >= 0 && String(o.deliveryFee ?? o.dlvryFee ?? o.deliveryFeeContent ?? '') !== '' ? fee : null,
        overseas,
        taxIncluded: taxIncludedOf(title, overseas),
        bundle: !mall,
        url: canonicalUrl(href),
        page: page.page,
        capturedAt: page.capturedAt,
        text: `${title}\n${String(o.modelNo ?? o.manuTag ?? '')}`,
      });
      return;
    }
    for (const x of Object.values(o)) walk(x, depth + 1);
  };
  walk(root, 0);
  return out;
}

/** 캡처 여러 개 → 판매처 가격 목록. 같은 판매처·상품명·가격은 하나로 접는다(최신 것). */
export function offersFromCaptures(captures: MarketCapture[]): Offer[] {
  const byKey = new Map<string, Offer>();
  for (const cap of captures) {
    const all = [...cap.cards.map(parseCard), ...cap.pages.flatMap(offersFromNextData)];
    for (const raw of all) {
      const o = saneOffer(raw);
      if (!o) continue;
      const key = `${o.mall ?? ''}|${o.title}|${o.priceKrw}|${o.url}`;
      const prev = byKey.get(key);
      if (!prev || prev.capturedAt < o.capturedAt) byKey.set(key, o);
    }
  }
  return [...byKey.values()];
}

export function isMarketCapture(v: unknown): v is MarketCapture {
  return !!v && typeof v === 'object' && (v as MarketCapture).kind === 'ricky-market-capture' && Array.isArray((v as MarketCapture).cards);
}
