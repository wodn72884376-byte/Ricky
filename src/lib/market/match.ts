/**
 * 네이버 쇼핑 판매처 가격 → 우리 상품, 그리고 반영안(정발가 · 경쟁가).
 *
 * **이름으로는 붙이지 않는다.** 한국 판매처는 한글 이름(아톰 후디)을, 우리는 영문 이름을
 * 쓰고, 같은 이름의 남녀·SL/SV 변형이 많다. 코드로만 붙인다:
 *   - 아크테릭스: 한국 품번 `AJPFM09556` 의 끝 숫자 = 캐나다 모델 번호(SKU `X000009556`).
 *   - 그 밖: SKU 앞부분의 스타일 코드(캐나다구스 2081M · 투미 142614 · 코치 CDZ42 …)
 *     + 카드에 브랜드 이름이 있을 것. 숫자만 있는 코드가 엉뚱한 상품에 붙지 않게 한다.
 *
 * 예외 하나 — **해외 판매처는 품번을 거의 안 적는다**(2026-12-15 실제 캡처: 30곳 중 2곳). 그래서 해외 판매처만
 * 한글 상품명 + 성별로 후보를 붙인다. 이름으로 붙인 줄은 검토표에서 미리 체크하지 않는다 — 사람이 Y 를 친다.
 * 정발가는 이름으로 붙이지 않는다.
 *
 * 정발가 = 국내 판매처의 취소선 정가(없으면 판매가). 여러 곳이 같은 값을 대면 그것이 정발가다.
 * 경쟁가 = 해외 판매처의 판매가 + 배송비. 관부가세 별도.
 */
import { BUSINESS } from '../business';
import { koProductName } from '../product-name-ko';
import type { Offer } from './naver-capture.ts';

export type CatalogProduct = {
  id: string;
  slug: string;
  brand: string;
  name: string;
  krRetailKrw: number | null;
  skus: string[];
  /** men · women · kids · unisex. 없으면 슬러그 끝(-men · -women)으로 본다. */
  gender?: string | null;
};

export const BRAND_ALIASES: Record<string, string[]> = {
  arcteryx: ['아크테릭스', 'ARCTERYX', "ARC'TERYX", 'ARC TERYX'],
  'canada-goose': ['캐나다구스', '캐나다 구스', 'CANADA GOOSE', 'CANADAGOOSE'],
  tumi: ['투미', 'TUMI'],
  coach: ['코치', 'COACH'],
  polo: ['폴로', '랄프로렌', '랄프 로렌', 'POLO', 'RALPH LAUREN'],
  lululemon: ['룰루레몬', 'LULULEMON'],
  alo: ['알로', 'ALO YOGA', 'ALOYOGA'],
  nobis: ['노비스', 'NOBIS'],
};

/** 아크테릭스 한국 품번 → 캐나다 모델 번호. `AJPFM09556` → 9556, 옛 표기 `AJNSMX6720` → 6720, `X000007487` → 7487. */
export function arcteryxModels(text: string): number[] {
  const out = new Set<number>();
  const up = text.toUpperCase();
  for (const m of up.matchAll(/\bA[A-Z]{2,4}[MWU](?:X|0)?(\d{4,5})\b/g)) out.add(Number(m[1]));
  // 캐나다 SKU 를 그대로 적는 판매처도 있다: `Model X000007487`
  for (const m of up.matchAll(/(?<![A-Z0-9])X0{2,}(\d{4,5})(?!\d)/g)) out.add(Number(m[1]));
  return [...out];
}

/** SKU `X000009556-…` → 9556 */
export function arcteryxModelOfSku(sku: string): number | null {
  const m = sku.match(/^X0*(\d{4,5})\b/i);
  return m ? Number(m[1]) : null;
}

/** 상품의 스타일 코드 후보. 카드 글자에서 찾을 문자열이다(대문자). */
export function styleCodes(p: CatalogProduct): string[] {
  const out = new Set<string>();
  for (const sku of p.skus) {
    const head = sku.split('-')[0].toUpperCase();
    if (!/\d/.test(head)) continue;
    if (p.brand === 'tumi') {
      const m = head.match(/^0?(\d{6})(\d{4})$/);
      if (m) out.add(m[1]);
      continue;
    }
    if (p.brand === 'canada-goose') {
      const m = head.match(/^(\d{4}[A-Z])/);
      if (m) out.add(m[1]);
      continue;
    }
    if (p.brand === 'alo') {
      const m = head.match(/^([A-Z]\d{4,6})/);
      if (m) out.add(m[1]);
      continue;
    }
    // 숫자만 있는 짧은 코드(폴로 `1594`)는 너무 흔해서 쓰지 않는다.
    if (/^\d+$/.test(head) ? head.length >= 6 : head.length >= 5) out.add(head);
  }
  return [...out];
}

export type MatchIndex = {
  arcteryx: Map<number, CatalogProduct>;
  codes: { code: string; re: RegExp; product: CatalogProduct }[];
  /** key 는 비교용 이름(한글·영문 한 줄씩), ko 는 그 상품의 한글 이름 — 옷 종류·디테일은 늘 한글로 견준다 */
  names: { key: string; label: string; ko: string; product: CatalogProduct }[];
};

/** 이름 비교용: 공백·기호를 빼고, 판매처마다 다른 표기를 한쪽으로 모은다. */
export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/자켓/g, '재킷')
    .replace(/후드(?!티)/g, '후디')
    .replace(/가디건/g, '카디건')
    .replace(/퀼팅/g, '퀼티드')
    .replace(/옥스포드/g, '옥스퍼드')
    .replace(/카라/g, '칼라')
    .replace(/\bv\s*-?\s*넥/g, '브이넥')
    // `스웨터 & 스커트`(우리) = `스웨터 앤 스커트`(랄프로렌 코리아) — 기호가 지워지기 전에 맞춘다
    .replace(/\s*&\s*|\s+앤\s+|\s+and\s+/g, '앤')
    .replace(/[^0-9a-z가-힣]/g, '');
}

export function genderOfText(text: string): 'men' | 'women' | null {
  const up = text.toUpperCase();
  const m = /남성|남자|맨즈|\bMEN'?S?\b|\bMAN\b/.test(up);
  const w = /여성|여자|우먼|\bWOMEN'?S?\b|\bWOMAN\b/.test(up);
  return m === w ? null : m ? 'men' : 'women';
}

/**
 * 아동 갈래 — 폴로 아동은 공식몰이 Boys · Girls · Baby 로 나누고 사이즈 범위가 다르다.
 * 랄프로렌 코리아 표기: `폴로 키즈 남아 8-18세` · `여아 7-16세` · `랄프 로렌 베이비 여아`.
 * 베이비가 먼저다 — `베이비 여아` 는 여아가 아니라 베이비 갈래다.
 */
export function kidsLineOfText(text: string): 'boys' | 'girls' | 'baby' | null {
  if (/베이비|\bBABY\b|\d+\s*(?:M|개월)\b/i.test(text)) return 'baby';
  const b = /남아|보이즈|\bBOYS?\b/i.test(text);
  const g = /여아|걸즈|걸스|\bGIRLS?\b/i.test(text);
  return b === g ? null : b ? 'boys' : 'girls';
}

/** 아동 상품 표기. 성인 남성 목록이 아동 상품에 붙지 않게(캐나다구스 크로프톤 후디 키즈 ≠ 남성 크로프톤). */
export const isKidsText = (text: string) =>
  /키즈|아동|주니어|유아|베이비|남아|여아|보이즈|걸즈|걸스|\bKIDS?\b|\bYOUTH\b|\bJUNIOR\b|\bBOYS?\b|\bGIRLS?\b|\bBABY\b/i.test(text);

const kidsLineOfSlug = (slug: string) => (slug.match(/-kids-(boys|girls|baby)$/)?.[1] ?? null) as 'boys' | 'girls' | 'baby' | null;

const genderOf = (p: CatalogProduct) => p.gender ?? p.slug.match(/-(men|women)$/)?.[1] ?? null;

export function buildIndex(products: CatalogProduct[]): MatchIndex {
  const arcteryx = new Map<number, CatalogProduct>();
  const codes: MatchIndex['codes'] = [];
  const names: MatchIndex['names'] = [];
  for (const p of products) {
    const ko = normName(koProductName(p.name));
    for (const label of new Set([koProductName(p.name), p.name])) {
      const key = normName(label);
      if (key.length >= 4) names.push({ key, label, ko, product: p });
    }
    if (p.brand === 'arcteryx') {
      for (const sku of p.skus) {
        const m = arcteryxModelOfSku(sku);
        if (m !== null && !arcteryx.has(m)) arcteryx.set(m, p);
      }
      continue;
    }
    for (const c of styleCodes(p)) {
      codes.push({ code: c, re: new RegExp(`(?<![A-Z0-9])${c}(?![0-9])`), product: p });
    }
  }
  return { arcteryx, codes, names };
}

export type Match = { product: CatalogProduct; how: string; byName?: true };

const mentions = (text: string, brand: string) => {
  const up = text.toUpperCase();
  return (BRAND_ALIASES[brand] ?? [brand.toUpperCase()]).some((a) => up.includes(a.toUpperCase()));
};

export function matchOffer(o: Offer, idx: MatchIndex): Match | null {
  for (const model of arcteryxModels(o.text)) {
    const p = idx.arcteryx.get(model);
    if (p) return { product: p, how: `품번 ${model}` };
  }
  const up = o.text.toUpperCase();
  const hits = new Map<string, Match>();
  for (const { code, re, product } of idx.codes) {
    if (re.test(up) && mentions(o.text, product.brand)) hits.set(product.id, { product, how: `코드 ${code}` });
  }
  // 한 카드가 상품 둘에 걸리면(같은 코드를 공유하는 남녀 등) 붙이지 않는다 — 사람이 고른다.
  return hits.size === 1 ? [...hits.values()][0] : null;
}

/**
 * 폴로 랄프로렌 상품인가. `폴로 셔츠`·`폴로 칼라` 는 옷 모양이지 브랜드가 아니고, `로렌 랄프로렌`(Lauren)과
 * U.S. 폴로는 다른 브랜드다 — 여성 케이블 니트 폴로 셔츠에 로렌 랄프로렌 목록이 붙어 반값이 됐다(2026-12-24).
 */
export function isPoloRalphLauren(title: string): boolean {
  if (/u\.?\s*s\.?\s*polo/i.test(title)) return false;
  if (/(?<!랄프\s*)로렌\s*랄프\s*로렌|(?<!ralph\s*)lauren\s+ralph\s+lauren/i.test(title) && !/폴로\s*랄프|polo\s+ralph/i.test(title)) return false;
  if (/토미\s*힐피거|타미\s*힐피거|아디다스|띠어리/.test(title)) return false;
  // `랄프` 가 없으면 이름이 폴로로 시작할 때만 — `남성 쿼터집 스웨터 … 폴로 풀오버` 는 이름 없는 옷이다
  return /랄프|ralph/i.test(title) || /^(?:\[[^\]]*\]\s*)*폴로(?!\s*(?:셔츠|칼라|카라|넥|티))/.test(title);
}

/** 상품명에 없는데 판매처 이름에 있으면 다른 옷이다 (normName 을 거친 글자로 본다). */
const OTHER_GARMENT = [/조끼|베스트(?!셀러|상품|아이템)/, /원피스|드레스/, /스커트/];
/** 폴로 — 상품명에 없는데 판매처 이름에 있으면 다른 상품인 것. 목 모양 · 여밈 · 소재. (`겨울` 의 울은 소재가 아니다) */
const OTHER_DETAIL = [
  /풀집/, /쿼터집|하프집|반집업/, /브이넥/, /터틀넥/, /숄/, /칼라|폴로셔츠|폴로스웨터/, /베어/, /미니/, /플래그/,
  /캐시미어/, /(?<![겨서])울(?!트라)/, /알파카/, /리넨|린넨/, /아란/,
];
/** 이름이 통째로 맞으면 덧붙인 말로 봐주지만(공식몰도 `스트라이프` 를 붙여 쓴다), 낱말로만 맞췄을 때는 다른 상품으로 본다. */
const LOOSE_DETAIL = [/크루넥/, /헨리/, /후디/, /케이블/, /메쉬|메시/, /스트라이프/, /코듀로이/, /세트/, /다운/, /패커블/, /릴렉스핏/, /반팔|숏슬리브/];
const extra = (title: string, name: string, res: RegExp[]) => res.some((re) => re.test(title) && !re.test(name));

/** 폴로 이름을 낱말로: `더 비튼 퀼티드 재킷` → 비튼 · 퀼티드 · 재킷. 앞의 `더` 와 `니트` 는 판매처가 자주 뺀다. */
function poloWords(label: string): string[] {
  return label.split(/[\s-]+/).map(normName).filter((w) => w && w !== '더' && w !== '니트' && w !== '앤');
}

/**
 * 폴로만 — 이름이 통째로 이어져 있지 않아도 낱말이 다 있으면 붙인다(`브이넥 코튼 가디건` = 코튼 브이넥 카디건).
 * 폴로 상품명은 모델명이 아니라 옷 설명이라 판매처마다 순서가 다르다. 아크테릭스처럼 등급(SL·SV)이 이름인 브랜드에는
 * 쓰지 않는다. 아동은 판매처가 남아·여아·베이비를 밝힌 것만 붙인다.
 */
function matchPoloWords(o: Offer, idx: MatchIndex): MatchIndex['names'] {
  // 브랜드 이름을 뗀다 — 남겨 두면 `폴로 스웨터` 의 폴로가 브랜드의 폴로로 맞아 버린다
  const title = normName(o.title).replace(/폴로랄프로렌|랄프로렌|^폴로/g, '').replace(/꽈배기/g, '케이블');
  const kids = isKidsText(o.title);
  const g = genderOfText(o.title);
  const line = kidsLineOfText(o.title);
  let best: MatchIndex['names'] = [];
  let size = 0;
  for (const n of idx.names) {
    const p = n.product;
    if (p.brand !== 'polo' || !/[가-힣]/.test(n.label)) continue;
    const pl = kidsLineOfSlug(p.slug);
    if (pl ? pl !== line : kids || genderOf(p) !== g) continue;
    const words = poloWords(n.label);
    if (!words.every((w) => title.includes(w)) || extra(title, n.ko, [...OTHER_GARMENT, ...OTHER_DETAIL, ...LOOSE_DETAIL])) continue;
    if (words.length > size) {
      best = [n];
      size = words.length;
    } else if (words.length === size && !best.some((b) => b.product.id === p.id)) best.push(n);
  }
  return best;
}

/**
 * 해외 판매처 카드 → 이름이 가장 길게 맞는 우리 상품. 성별이 있는 상품은 카드에도 같은 성별이 있어야 한다.
 * 가장 긴 이름이 둘 이상 맞으면(남녀 구분 없는 카드 등) 붙이지 않는다.
 */
export function matchByName(o: Offer, idx: MatchIndex): Match | null {
  const title = normName(o.title);
  const g = genderOfText(o.title);
  const kids = isKidsText(o.title);
  const polo = isPoloRalphLauren(o.title);
  let best: MatchIndex['names'] = [];
  for (const n of idx.names) {
    if (n.product.brand === 'polo' && !polo) continue;
    if (extra(title, n.ko, OTHER_GARMENT)) continue;
    if (n.product.brand === 'polo' && extra(title, n.ko, OTHER_DETAIL)) continue;
    if (!title.includes(n.key) || !mentions(o.text, n.product.brand)) continue;
    const pg = genderOf(n.product);
    // `보이즈 여성` 은 성인 여성이 입는 아동복이다 — 성인 상품이 아니다
    if ((pg === 'men' || pg === 'women') && (pg !== g || kids)) continue;
    // 아동 상품은 판매처가 성인(남성·여성)으로 적고 아동 표기가 없으면 다른 상품이다
    if (pg === 'kids' && !kids && (g || polo)) continue;
    // 아동 갈래가 다르면 다른 상품이다(남아 8-18세 숄 카디건 ≠ 베이비 숄 카디건). 판매처가 갈래를 안 적었으면 넘긴다.
    const pl = kidsLineOfSlug(n.product.slug);
    const tl = pl ? kidsLineOfText(o.title) : null;
    if (pl && tl && pl !== tl) continue;
    if (!best.length || n.key.length > best[0].key.length) best = [n];
    else if (n.key.length === best[0].key.length && !best.some((b) => b.product.id === n.product.id)) best.push(n);
  }
  if (!best.length && polo) best = matchPoloWords(o, idx);
  if (best.length !== 1) return null;
  return { product: best[0].product, how: `이름 ${best[0].label}${g ? ` · ${g === 'men' ? '남성' : '여성'}` : ''}`, byName: true };
}

export type RetailRow = {
  product: CatalogProduct;
  proposedKrw: number;
  /** 이 값을 댄 국내 판매처 수 */
  agree: number;
  sellers: number;
  /** 자동 반영해도 되는가: 두 곳 이상 일치하거나 브랜드 공식 판매처가 댄 값. */
  confident: boolean;
  malls: string[];
  capturedAt: string;
};

/** 네이버에 브랜드 공식 판매처가 없는 브랜드 — 정발가 제안을 미리 체크하지 않는다 */
export const NO_NAVER_OFFICIAL = new Set(['canada-goose', 'lululemon', 'alo']);

export function planRetail(matched: { offer: Offer; match: Match }[]): RetailRow[] {
  const byProduct = new Map<string, { product: CatalogProduct; offers: Offer[]; byName: boolean }>();
  for (const { offer, match } of matched) {
    // 이름으로 찾은 줄은 공식 판매처 것만 받는다 — 일반 판매처 이름 매칭은 엉뚱한 상품이 많다
    if (offer.overseas || offer.bundle || (match.byName && offer.official !== true)) continue;
    const e = byProduct.get(match.product.id) ?? { product: match.product, offers: [], byName: false };
    e.offers.push(offer);
    if (match.byName) e.byName = true;
    byProduct.set(match.product.id, e);
  }
  const rows: RetailRow[] = [];
  for (const { product, offers, byName } of byProduct.values()) {
    const count = new Map<number, Offer[]>();
    for (const o of offers) {
      const v = o.listPriceKrw ?? o.priceKrw;
      count.set(v, [...(count.get(v) ?? []), o]);
    }
    // 가장 많이 나온 값. 같으면 큰 값(정가 위로 붙여 파는 곳은 드물고, 할인가는 흔하다).
    const [value, who] = [...count.entries()].sort((a, b) => b[1].length - a[1].length || b[0] - a[0])[0];
    // 네이버 인증 공식 판매처(Apify 표시)이거나 판매처 이름에 브랜드명이 있으면 공식으로 본다
    const official = who.some((o) => o.official === true || (!!o.mall && mentions(o.mall, product.brand)));
    rows.push({
      product,
      proposedKrw: value,
      agree: who.length,
      sellers: offers.length,
      // 이름으로 찾은 상품은 사람이 확인한다 — 1위가 다른 상품일 수 있다(아톰 후디 → 아톰 SV 후디)
      // 일치는 **서로 다른 판매처** 수로 센다. 네이버 공식 판매처가 없는 브랜드는 공식 판매처가 댄 값만 믿는다 —
      // 리셀러 가격은 정발가가 아니다(캐나다구스·룰루레몬·알로는 정발가를 직접 넣는다, 2026-12-16).
      confident: !byName && (official || (!NO_NAVER_OFFICIAL.has(product.brand) && new Set(who.map((o) => o.mall ?? '?')).size >= 2)),
      malls: [...new Set(who.map((o) => o.mall ?? '?'))],
      capturedAt: who.map((o) => o.capturedAt).sort().at(-1)!,
    });
  }
  return rows.sort((a, b) => a.product.slug.localeCompare(b.product.slug));
}

export type CompetitorRow = {
  product: CatalogProduct;
  how: string;
  offer: Offer;
  totalKrw: number | null;
  /** 자동 반영해도 되는가: 해외 판매처이고, 판매처·배송비를 읽었고, 관부가세 별도. */
  confident: boolean;
};

/** 우리 스마트스토어. 네이버에 우리 상품도 나온다 — 경쟁가로 넣으면 우리 값보다 1% 싸게 내리기를 되풀이한다(2026-12-24). */
const isOwnStore = (mall: string | null) => mall?.replace(/\s/g, '') === BUSINESS.nameKo;

export function planCompetitors(matched: { offer: Offer; match: Match }[]): CompetitorRow[] {
  return matched
    .filter(({ offer }) => offer.overseas && !offer.bundle && !isOwnStore(offer.mall))
    .map(({ offer, match }) => ({
      product: match.product,
      how: match.how,
      offer,
      totalKrw: offer.shippingKrw === null ? null : offer.priceKrw + offer.shippingKrw,
      confident: !match.byName && !!offer.mall && offer.shippingKrw !== null && offer.taxIncluded === false,
    }))
    .sort((a, b) => a.product.slug.localeCompare(b.product.slug) || (a.totalKrw ?? Infinity) - (b.totalKrw ?? Infinity));
}
