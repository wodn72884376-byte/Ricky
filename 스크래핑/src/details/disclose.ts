/**
 * 화면에서 걷어 온 구획(`DocSection`)을 전자상거래 고시 항목으로 옮긴다.
 *
 * 해석은 **서버에서만** 한다. 브라우저 쪽은 제목·본문을 원문 그대로 담아 오고,
 * 무엇이 소재이고 무엇이 취급주의인지는 여기서 정한다 — 규칙을 양쪽에 두면
 * 조용히 갈린다(북마클릿이 해석하지 않는 것과 같은 이유).
 *
 * ## 원산지
 * 여기서 캐는 원산지는 **브랜드가 그 상품 페이지에 적어 둔 값**이다. CLAUDE.md 규칙 5 는
 * 실물 라벨 또는 그 상품의 공식몰 표기를 인정한다(2026-10-08 개정). CKFTA 관세 판정이
 * 여기에 걸리므로 **그 상품의 상세 구획에서, 아는 나라 이름일 때만** 잡는다 — 사이트 메뉴의
 * "Made in Canada" 컬렉션 링크는 상품 표기가 아니다. 원문(`originText`)도 함께 남긴다.
 */
import type { DocSection } from '../stock/bookmarklet.ts';

export type Disclosure = {
  material: string | null;
  care: string | null;
  /** 그 상품 페이지가 말한 원산지(나라 이름). 실물 라벨이 다르면 라벨이 우선한다. */
  origin: string | null;
  originText: string | null;
};

/** 제목이 이 낱말을 담고 있으면 그 구획으로 본다. 한국·영문 표기를 함께 본다. */
const HEADS = {
  /*
   * 앞에 한정어가 붙는 사이트가 있다 — 실측(TUMI): "Primary Material / Ballistic Nylon".
   * `^` 로만 잠그면 그 한 단어 때문에 소재가 통째로 안 잡힌다. 다만 "Recycled Materials"
   * 처럼 **다른 것을 말하는 제목**은 걸리면 안 되므로, 아는 한정어만 허용한다.
   */
  material:
    /^(?:primary|main|shell|outer|body|주요|겉감)?\s*(소재|재질|material|materials|fabric|composition|what'?s it made of)/i,
  care: /^(취급|세탁|관리|care|care\s*(and|&)\s*cleaning|cleaning|garment care|product care)/i,
} as const;

/** `Made in Vietnam` · `Imported from Canada` · `원산지: 베트남` */
const ORIGIN_RE =
  /(?:made\s+in|manufactured\s+in|country\s+of\s+origin\s*:?|원산지\s*:?|제조국\s*:?)\s*([A-Za-z가-힣][A-Za-z가-힣 .'-]{1,28})/i;

/** 나라 이름 뒤에 붙어 오는 군더더기를 자른다. */
const TIDY = /\s*(?:\.|,|;|\||and\b|with\b|using\b).*$/i;

/**
 * 나라 이름으로 인정하는 것들.
 *
 * 없으면 아무 글자나 나라가 된다 — 실측(캐나다구스 2026-10): 메뉴의
 * "Fall/Winter Collection **Made in Canada** Bestsellers" 는 컬렉션 링크인데,
 * 이걸 그대로 읽으면 원산지가 `Canada Bestsellers Polar Bear` 가 된다.
 */
const COUNTRY =
  /^(canada|united states|usa|u\.s\.a\.|mexico|china|hong kong|taiwan|vietnam|viet nam|cambodia|laos|myanmar|thailand|malaysia|indonesia|philippines|bangladesh|india|sri lanka|pakistan|korea|south korea|japan|italy|portugal|spain|france|germany|united kingdom|uk|england|scotland|ireland|romania|bulgaria|hungary|poland|lithuania|turkey|türkiye|ukraine|morocco|tunisia|egypt|jordan|madagascar|mauritius|peru|el salvador|guatemala|honduras|dominican republic|brazil|australia|new zealand|중국|베트남|캄보디아|미얀마|태국|인도네시아|방글라데시|인도|스리랑카|파키스탄|대한민국|한국|일본|이탈리아|포르투갈|캐나다|미국|멕시코|필리핀|말레이시아|대만|루마니아|불가리아|터키|튀르키예)$/i;

/**
 * 섬유·재질 이름. 가방처럼 백분율을 안 쓰는 품목(`Ballistic Nylon`, `Pebble leather`)은
 * 이걸로 소재임을 안다. **광고 문구를 거르는 관문**이기도 하다 — 실측(룰루레몬 베스트):
 * "Fabric" 제목 아래의 "Strategic fabric placement for mobility and thermal comfort" 가
 * 소재로 저장됐다. fabric 은 섬유 이름이 아니다.
 */
const FIBRE_EN = [
  'nylon', 'polyester', 'polyamide', 'elastane', 'spandex', 'lycra', 'cotton', 'wool', 'merino',
  'cashmere', 'alpaca', 'mohair', 'silk', 'linen', 'hemp', 'viscose', 'rayon', 'modal', 'lyocell',
  'tencel', 'acrylic', 'polypropylene', 'polyurethane', 'pvc', 'leather', 'suede', 'nappa',
  'canvas', 'denim', 'down', 'feather', 'fleece', 'gore-?tex', 'cordura', 'primaloft',
  'polycarbonate', 'aluminium', 'aluminum', 'methacrylate', 'pmma', 'rubber', 'elastomultiester',
];
const FIBRE_KO = [
  '나일론', '폴리에스터', '폴리아미드', '엘라스테인', '스판덱스', '면', '울', '캐시미어', '실크',
  '린넨', '비스코스', '레이온', '아크릴', '가죽', '스웨이드', '캔버스', '다운', '깃털', '오리털', '거위털',
];
const FIBRE = new RegExp(`\\b(${FIBRE_EN.join('|')})\\b|(${FIBRE_KO.join('|')})`, 'i');

/**
 * 혼용률 — 숫자% 뒤(또는 한국어는 앞)에 **섬유 이름**이 와야 한다.
 *
 * 퍼센트만 보면 CSS 가 소재가 된다 — 실측(랄프로렌 옛 캡처): 메뉴 구획에 섞인
 * `@media screen and (min-width: 768px) { … width: 100% … }` 가 소재로 저장됐다.
 * `Recycled`·`Organic`·`Xtra Life` 같은 꾸밈말은 세 낱말까지 허용한다 (`Recycled Polymethyl Methacrylate`).
 */
const COMPOSITION = new RegExp(
  `\\d{1,3}(?:\\.\\d)?\\s?%\\s*(?:[A-Za-z()-]+\\s+){0,3}?(?:${FIBRE_EN.join('|')})\\b` +
    `|(?:${FIBRE_KO.join('|')})\\s*\\d{1,3}(?:\\.\\d)?\\s?%`,
  'i',
);

/** 관리 동사. 이게 없으면 취급주의가 아니다. */
const CARE_WORDS =
  /(machine wash|hand wash|wash (?:cold|warm|separately|inside out|with like)|do not (?:bleach|iron|tumble|dry ?clean|wash|wring)|dry ?clean|tumble dry|lay flat|line dry|hang (?:to )?dry|drip dry|wipe clean|spot clean|cool iron|iron (?:low|on)|wipe with|세탁|손세탁|드라이클리닝|표백|다림질|건조|그늘)/i;

/** 상품 상세를 담는 구획 제목. 원산지는 이런 곳에서만 믿는다 — 메뉴·추천 목록이 아니다. */
const DETAIL_HEADS =
  /(material|fabric|composition|care|detail|spec|feature|overview|origin|product info|about this|소재|재질|취급|세탁|상세|원산지|제조국|정보)/i;

/**
 * `textContent` 가 요소 경계를 지우며 붙여 놓은 것을 되살린다.
 * 실측(룰루레몬): `22% ElastaneBody: 100% NylonLining: …`, `Gentle Do Not BleachLay Flat`.
 */
const unglue = (s: string) => s.replace(/([a-z)])([A-Z])/g, '$1 $2');

/**
 * 부위 표기(`Hem Band:` `Body:` `Lining:`) 앞에 구분자를 넣는다. 한 덩어리면 읽을 수 없다.
 *
 * 부위 이름과 섬유 이름이 둘 다 대문자로 시작해서 모양만으로는 경계를 모른다 —
 * `22% Elastane Body: 100% Nylon` 에서 `Elastane Body` 가 부위처럼 보인다.
 * 앞쪽 낱말이 섬유 이름이면 그건 **이전 값의 끝**이다.
 */
function splitParts(s: string): string {
  const starts: number[] = [];
  for (const m of s.matchAll(/((?:[A-Z][A-Za-z]*\s)*[A-Z][A-Za-z]*):\s*(?=\d)/g)) {
    let at = m.index ?? 0;
    const words = m[1]!.split(/\s+/);
    // 섬유 이름이 여럿일 수도 있다 — `18% Xtra Life Lycra Elastane Back Panel:`
    // 마지막 섬유 낱말까지가 이전 값이고, 부위 이름은 그 뒤부터다.
    let cut = -1;
    words.forEach((w, i) => {
      if (i < words.length - 1 && FIBRE.test(w)) cut = i;
    });
    for (let i = 0; i <= cut; i += 1) at += words[i]!.length + 1;
    starts.push(at);
  }
  let out = '';
  let prev = 0;
  for (const at of starts) {
    const before = s.slice(prev, at);
    out += before;
    // 문장부호로 이미 갈라져 있거나 맨 앞이면 건드리지 않는다 (`Shell: 100% nylon. Lining: …`)
    if (at > 0 && !/[.;,/]\s*$/.test(out)) out = `${out.trimEnd()} / `;
    prev = at;
  }
  return out + s.slice(prev);
}

/** 관리 문구를 하나씩 끊는다. `Machine Wash Cold Gentle Do Not Bleach` → `…, Do Not Bleach` */
const splitCare = (s: string) =>
  s
    .replace(
      // `Do Not Dry Clean` 은 한 문구다 — `Not` 뒤에서는 끊지 않는다
      /(?<![.,;]|\bNot)\s(?=(?:Do Not|Machine Wash|Hand Wash|Lay Flat|Line Dry|Hang Dry|Tumble Dry|Wash Separately|Wash With|Wipe Clean|Spot Clean|Dry Clean|Cool Iron)\b)/g,
      ', ',
    )
    // 관리 문구 뒤에 붙어 온 홍보 문장은 자른다 — `… Damp Cloth This product contains recycled …`
    .replace(/\s(?:This|These|Our|Learn|Made with|Contains)\b.*$/, '')
    .trim();

/**
 * 한 구획에 소재와 관리가 붙어 오면 가른다. 실측(룰루레몬 `Materials & Care`):
 * `Hem Band: 78% Polyamide, … 14% Lycra Elastane Machine Wash Cold Gentle Do Not Bleach …`
 * 마지막 혼용률 뒤에서 처음 나오는 관리 동사가 경계다.
 */
function splitMaterialCare(body: string): { material: string; care: string | null } {
  let lastPct = -1;
  for (const m of body.matchAll(/\d{1,3}(?:\.\d)?\s?%/g)) lastPct = m.index ?? lastPct;
  const from = lastPct >= 0 ? lastPct : 0;
  const rest = body.slice(from);
  const c = CARE_WORDS.exec(rest);
  if (!c || c.index === undefined) return { material: body, care: null };
  const at = from + c.index;
  return { material: body.slice(0, at).trim(), care: body.slice(at).trim() };
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** 수집기(`readSections`)가 제목 없이 혼용률·관리 문장만 찾아 담을 때 붙이는 제목. */
export const SNIFFED = '(혼용률·관리)';

/**
 * 관리 동사가 든 **문장만** 남긴다. 길면 버린다.
 *
 * 실측(노비스 Ronin): 소개 문단 한가운데 "machine washable" 이 있어서 문단 전체가
 * 취급주의가 됐다 — "Built with utility in mind, The Ronin features magnetic …".
 * 취급주의는 짧은 지시문이다. 200자가 넘으면 지시문이 아니다.
 */
function careOnly(body: string): string | null {
  const sentences = body.split(/(?<=[.!?])\s+/).filter((x) => CARE_WORDS.test(x));
  const parts = (sentences.length ? sentences : [body]).map((x) => {
    // 지시문("Machine wash cold.")은 그대로, 소개 문장 속이면 관리 문구만 꺼낸다
    if (new RegExp(`^${CARE_WORDS.source}`, 'i').test(x.trim())) return x.trim();
    return [...x.matchAll(CARE_PHRASE)].map((m) => m[0]).join(', ');
  });
  const out = splitCare(parts.filter(Boolean).join(' ').trim());
  return out && out.length <= 200 ? out : null;
}

/** 소개 문장 속에서 꺼낼 관리 문구. `… this parka is machine washable for easy care.` → `machine washable` */
const CARE_PHRASE =
  /(machine washable|machine wash(?: cold| warm)?(?: gentle)?|hand wash(?: cold)?|dry clean(?: only)?|do not (?:bleach|iron|tumble dry|dry clean|wash|wring)|tumble dry(?: low)?|lay flat to dry|line dry|wipe clean with (?:a )?damp cloth|spot clean)/gi;

const isMaterial = (s: string) => COMPOSITION.test(s) || (FIBRE.test(s) && s.length <= 160);

/**
 * 제목이 없거나 애매한 구획도 본문에 `Made in …` 이 있으면 원산지를 준다.
 * 원산지는 대개 소재 문단 끝에 한 줄로 붙어 있다.
 */
/**
 * 본문이 **다른 구획의 제목들을 이어 붙인 것**인가.
 *
 * 아코디언은 제목들이 서로 형제라, 접혀 있으면 "본문" 자리에 옆 제목들이 온다 —
 * 실측(캐나다구스): 소재로 "Size & Fit Shipping & Returns Product Warranty" 가 저장됐다.
 * 수집기에서도 막지만 **이미 받아 둔 캡처**에는 남아 있고, 그게 최신이면 그대로 이긴다.
 * 없는 것보다 틀린 것이 나쁘므로 읽는 쪽에서도 막는다.
 */
export function isHeadingList(body: string, sections: DocSection[]): boolean {
  const heads = [...new Set(sections.map((s) => clean(s.h).toLowerCase()).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  let rest = clean(body).toLowerCase();
  let hit = 0;
  for (const h of heads) {
    if (h.length < 3 || !rest.includes(h)) continue;
    rest = rest.replace(h, ' ');
    hit += 1;
  }
  // 제목 둘 이상으로 본문이 통째로 채워졌으면 본문이 아니다.
  return hit >= 2 && rest.replace(/[\s·|,.\-/&]/g, '').length === 0;
}

export function readDisclosure(sections: DocSection[]): Disclosure {
  let material: string | null = null;
  let care: string | null = null;
  let originText: string | null = null;

  /*
   * 혼용률이 있는 구획이 제목만 맞는 구획보다 먼저다. 제목이 "Fabric" 이라도
   * 본문이 광고 문구면 소재가 아니다 — 같은 페이지 아래쪽에 진짜 혼용률이 있었다.
   */
  const ordered = [
    ...sections.filter((s) => COMPOSITION.test(s.t ?? '')),
    ...sections.filter((s) => !COMPOSITION.test(s.t ?? '')),
  ];

  for (const s of ordered) {
    const head = clean(s.h);
    const body = clean(unglue(s.t ?? ''));
    if (!body) continue;
    if (isHeadingList(body, sections)) continue;

    // 수집기가 제목 없이 문장만 찾아 담은 구획 — 소재와 관리를 둘 다 품을 수 있다
    const sniffed = head === SNIFFED;
    const looksMaterial = HEADS.material.test(head) || COMPOSITION.test(body);
    if (!material && looksMaterial) {
      const parts = splitMaterialCare(body);
      if (isMaterial(parts.material)) {
        material = COMPOSITION.test(parts.material) ? splitParts(parts.material) : parts.material;
        if (!care && parts.care && CARE_WORDS.test(parts.care)) care = careOnly(parts.care);
      }
    }
    if (!care && (HEADS.care.test(head) || sniffed) && CARE_WORDS.test(body) && !COMPOSITION.test(body)) {
      care = careOnly(body);
    }

    // 원산지는 상품 상세 구획에서만 본다. 메뉴의 "Made in Canada" 는 컬렉션 이름이다.
    if (!originText && (DETAIL_HEADS.test(head) || COMPOSITION.test(body))) {
      const m = ORIGIN_RE.exec(`${head} ${body}`);
      const country = m?.[1] ? clean(m[1]).replace(TIDY, '') : '';
      if (m && COUNTRY.test(country)) originText = clean(m[0]);
    }
  }

  const country = originText ? clean(ORIGIN_RE.exec(originText)?.[1] ?? '').replace(TIDY, '') : null;

  return {
    material,
    care,
    origin: country && COUNTRY.test(country) ? country : null,
    originText,
  };
}
