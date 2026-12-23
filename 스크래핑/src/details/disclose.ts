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
  /**
   * 나라가 아니라 **지역**만 적힌 원산지(`MADE IN EUROPE`). 나라 코드로 바꿀 수 없어 origin 에는 안 넣는다 —
   * 관세 판정이 읽는 값이 아니다. 고시 표에 공식몰 문구 그대로 보여 주는 데만 쓴다(2026-11-16).
   */
  region?: string | null;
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

/** 나라가 아닌 지역 표기. 캐나다구스 니트·플리스가 `MADE IN EUROPE` 이다(실측 2026-11-16: 3개). */
const REGION = /^(europe|european union|eu)$/i;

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
  /(machine wash|hand wash|wash (?:cold|warm|separately|inside out|with like)|do not (?:bleach|iron|tumble|dry ?clean|wash|wring|use (?:a )?(?:fabric )?softener)|dry ?clean|tumble dry|lay flat|line dry|hang (?:to )?dry|drip dry|wipe clean|spot clean|cool iron|iron (?:low|on)|wipe with|turn (?:the )?(?:garment|item|jacket|product) inside out|remove [a-z ]{1,30} before (?:washing|cleaning)|세탁|손세탁|드라이클리닝|표백|다림질|건조|그늘)/i;

/** 상품 상세를 담는 구획 제목. 원산지는 이런 곳에서만 믿는다 — 메뉴·추천 목록이 아니다. */
const DETAIL_HEADS =
  /(material|fabric|composition|care|detail|spec|feature|overview|origin|product info|about this|소재|재질|취급|세탁|상세|원산지|제조국|정보)/i;

/**
 * `textContent` 가 요소 경계를 지우며 붙여 놓은 것을 되살린다.
 * 실측(룰루레몬): `22% ElastaneBody: 100% NylonLining: …`, `Gentle Do Not BleachLay Flat`.
 */
const unglue = (s: string) =>
  s
    .replace(/([a-z)])([A-Z])/g, '$1 $2')
    /*
     * 마침표 뒤 공백도 지워진다 — 실측(폴로 여성 크루넥): `Machine washable or dry clean.Imported.Model is …`
     * 가 한 문장으로 읽혀 모델 키까지 취급주의가 됐다. `U.S.A.` 처럼 대문자 뒤 마침표는 건드리지 않는다.
     */
    .replace(/([a-z0-9)%"”])\.([A-Z])/g, '$1. $2')
    // 숫자 앞도 같다 — 실측(폴로 아동 다운): `Machine washable.650 fill power.` 가 취급주의가 됐다
    .replace(/([a-z)])\.(\d)/g, '$1. $2');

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
    /*
     * `Contains Non-Textile Parts of Animal Origin` 은 라벨 표기 문구이지 세탁 지시가 아니고,
     * 아래 홍보 문장 자르기(`Contains …`)가 여기서 끊어 뒤의 세탁 항목 넷을 버렸다
     * (2026-12-23 룰루레몬 Wunder Puff). 먼저 걷어 낸다.
     */
    .replace(/\s*Contains Non-Textile Parts of Animal Origin\b\.?/gi, ' ')
    // 같은 목록에 섞인 인증 표기 (룰루레몬 Mist Over: `Do Not Dry CleanEurope - UV Protection`)
    .replace(/\s*Europe\s*-\s*UV Protection\b/gi, ' ')
    .replace(
      // `Do Not Dry Clean` 은 한 문구다 — `Not` 뒤에서는 끊지 않는다
      /(?<![.,;]|\bNot)\s(?=(?:Do Not|Machine Wash|Hand Wash|Lay Flat|Line Dry|Hang Dry|Tumble Dry|Wash Separately|Wash With|Wash Inside Out|Turn Garment Inside Out|Wipe Clean|Spot Clean|Dry Clean|Cool Iron|Low Iron)\b)/g,
      ', ',
    )
    // 관리 문구 뒤에 붙어 온 홍보 문장은 자른다 — `… Damp Cloth This product contains recycled …`
    // 실측(룰루레몬 2026-12-23): `… Wash With Like Colors Fabric is derived from wood-based materials …`
    .replace(/\s(?:This|These|Our|Learn|Made with|Contains|Fabric is|Fabric contains|\d{1,3}% of)\b.*$/, '')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,/g, ',')
    .trim();

/**
 * 한 구획에 소재와 관리가 붙어 오면 가른다. 실측(룰루레몬 `Materials & Care`):
 * `Hem Band: 78% Polyamide, … 14% Lycra Elastane Machine Wash Cold Gentle Do Not Bleach …`
 * 마지막 혼용률 뒤에서 처음 나오는 관리 동사가 경계다.
 */
function splitMaterialCare(body: string): { material: string; care: string | null } {
  let lastPct = -1;
  /*
   * `100% of our down is certified …` 는 혼용률이 아니라 안내 문장이다 (2026-12-23 룰루레몬 Wunder Puff).
   * 이걸 마지막 혼용률로 치면 관리 문구를 그 **뒤**에서 찾다가 놓친다.
   */
  for (const m of body.matchAll(/\d{1,3}(?:\.\d)?\s?%(?!\s+of\b)/g)) lastPct = m.index ?? lastPct;
  const from = lastPct >= 0 ? lastPct : 0;
  const rest = body.slice(from);
  const c = CARE_WORDS.exec(rest);
  if (!c || c.index === undefined) return { material: body, care: null };
  const at = from + c.index;
  return { material: body.slice(0, at).trim(), care: body.slice(at).trim() };
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** 혼용률로 시작하는 줄. 부위 이름 하나는 앞에 와도 된다 (`Body: 80% wool`) */
const LEADING_PCT = /^(?:[A-Z][A-Za-z ]{0,24}:\s*)?\d{1,3}(?:\.\d)?\s?%/;

/** 혼용률만 적힌 줄로 보는 길이. 홍보 문단은 이보다 길다 */
const SHORT_LINE = 160;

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
  if (!out) return null;
  /*
   * 짧은 항목을 쉼표로 이은 목록은 길어도 지시문이다 (2026-12-23). 룰루레몬 다운은 세탁 항목이
   * 9개라 200자를 넘어 통째로 버려졌다. 항목 하나하나가 짧을 때만 300자까지 받는다.
   */
  const list = out.split(/,\s*/);
  const shortItems = list.length > 1 && list.every((x) => x.length <= 60);
  return out.length <= (shortItems ? 300 : 200) ? out : null;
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

/**
 * 수집기가 상품 상세 문구(HIGHLIGHTS · DETAILS …)에 붙이는 제목 머리. `readSections` 와 같은 값.
 * 이 구획은 화면의 "제품 상세" 용이라 고시 판독에서 뺀다 — 상세 목록 안의
 * "100% cotton. Machine washable." 한 줄 때문에 목록 전체가 소재가 되면 안 된다.
 */
export const DETAIL_HEAD = '(상세) ';

export function readDisclosure(all: DocSection[]): Disclosure {
  const sections = all.filter((s) => !(s.h ?? '').startsWith(DETAIL_HEAD));
  let material: string | null = null;
  let care: string | null = null;
  let originText: string | null = null;
  let region: string | null = null;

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
    if (looksMaterial && (!material || !care)) {
      const parts = splitMaterialCare(body);
      if (isMaterial(parts.material)) {
        if (!material) material = COMPOSITION.test(parts.material) ? splitParts(parts.material) : parts.material;
        /*
         * 소재를 다른 구획에서 이미 찾았어도 관리 문구는 여기서 꺼낸다 (2026-12-23).
         * 실측(룰루레몬 Wunder Puff): 혼용률 줄은 따로 왔고 관리 문구는 `Materials & Care` 한 덩어리
         * 안에만 있어서, 소재를 찾은 뒤 이 구획을 건너뛰자 취급주의가 비었다.
         */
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
      else if (m && !region && REGION.test(country)) region = 'Europe';
    }
  }

  /*
   * 혼용률만 적힌 짧은 줄이 있으면 그것을 소재로 쓴다 — 홍보 문단 속 혼용률보다 정확하다.
   * 실측(캐나다구스 새 사이트 2026-11-10): "Designed to protect you … Arctic Tech® … 84% polyester
   * and 16% cotton. …" 문단이 소재가 됐는데, 같은 페이지의 EXTERIOR 줄은 `84% Recycled polyester,
   * 16% Organic cotton`, FILL 줄은 `750 Fill Power … 90% Down, 10% Feathers` 였다. 홍보 문단의
   * 숫자는 라벨과 다르기도 했다(Chilliwack: 문단 62% · 라벨 61%).
   * 충전재 줄은 `충전재:` 를 붙여 겉감과 구분한다 — 다운 혼용률은 고시에서 따로 읽힌다.
   */
  /*
   * 목록 속 한 줄도 후보다 — 실측(폴로 2026-11-15): 핏·실측·봉제·소재·관리가 한 목록에 섞여 있어
   * 구획 전체가 소재가 됐다("Regular Fit: wider at the chest …"). 목록을 줄·문장으로 쪼개
   * **혼용률로 시작하는 것**(`90% wool, 10% cashmere.` · `Body: 80% wool, 20% cashmere.`)만 쓴다.
   * 상세 구획(`(상세) …`)도 여기서는 본다 — 줄바꿈이 살아 있는 쪽이 그것이다.
   * 혼용률로 시작해야 하므로 홍보 문장 속 숫자("crafted from a blend of 84% polyester …")는 안 잡힌다.
   */
  type Line = { t: string; src: number; sniffed: boolean };
  const pieces: Line[] = all.flatMap((s, src) =>
    (s.t ?? '')
      .split(/\n+/)
      .flatMap((l) => clean(unglue(l)).split(/(?<=\.)\s+(?=[A-Z0-9])/))
      // 목록 제목이 앞에 붙어 온다 — 실측(폴로): `Details Shell: 100% cotton`
      .map((x) => x.replace(/\.$/, '').replace(/^(?:Product Details|Details|Materials?|Fabrication|Fabric)\s+(?=[A-Z][A-Za-z ]{0,24}:)/, ''))
      .filter((x) => LEADING_PCT.test(x))
      .map((t) => ({ t, src, sniffed: clean(s.h) === SNIFFED })),
  );
  const whole: Line[] = all.flatMap((s, src) =>
    (s.h ?? '').startsWith(DETAIL_HEAD) ? [] : [{ t: clean(unglue(s.t ?? '')), src, sniffed: clean(s.h) === SNIFFED }],
  );
  const fill = (t: string) => /\bfill power\b|\b(down|feathers?)\b/i.test(t) && !/\b(nylon|polyester|polyamide|cotton|wool)\b/i.test(t);
  // 부위 이름이 붙은 줄 — `Body: 100% Nylon` · `Shell and fill: 100% polyester`
  const labeled = (t: string) => /^[A-Za-z][A-Za-z &/-]{0,30}:\s*\d/.test(t);
  const candidates = [...whole, ...pieces].filter(
    // `100% of the polyester in this product is recycled` 는 혼용률이 아니라 안내 문장이다 (룰루레몬)
    (l) => l.t.length <= SHORT_LINE && COMPOSITION.test(l.t) && !CARE_WORDS.test(l.t) && !/^\d{1,3}% of\b/i.test(l.t),
  );
  /*
   * 부위 이름도 없고 수집기가 고른 구획(SNIFFED)도 아닌 맨 혼용률 줄은 **처음 나온 구획 것만** 쓴다.
   * 페이지 아래 추천 상품의 `Material: 100% polyester` 가 우리 상품 소재에 붙지 않게 하는 것이다.
   * 부위가 여럿인 진짜 소재는 부위 이름이 붙어 오거나(룰루레몬·폴로) 수집기가 골라 담는다(캐나다구스).
   */
  const firstPlain = candidates.find((l) => !l.sniffed && !labeled(l.t) && !fill(l.t))?.src;
  const lines = candidates
    .filter((l) => l.sniffed || labeled(l.t) || fill(l.t) || l.src === firstPlain)
    .map((l) => l.t);
  /*
   * 혼용률 줄은 **전부** 싣는다 (2026-12-23). 예전엔 처음 찾은 한 줄에서 멈추거나 세 줄까지만 썼다 —
   * 실측: 캐나다구스 Junction 은 충전재 줄만(겉감 `100% Recycled polyamide` 누락), 룰루레몬
   * Wunder Puff 는 부위 8개 중 `Pocket Lining` 한 줄만 남았다. 고시의 소재는 부위별 전부다.
   * 같은 부위가 글자만 달리 두 번 오면(공백·대소문자) 하나로 친다.
   */
  const keyOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9%]/g, '');
  const seenLine = new Set<string>();
  const unique = lines.filter((t) => {
    const k = keyOf(t);
    if (seenLine.has(k)) return false;
    seenLine.add(k);
    return true;
  });
  // 한 줄과 그 줄을 쪼갠 조각이 함께 오면(폴로: 문장 전체 + 부위별 조각) 긴 줄만 남긴다
  const distinct = unique
    .filter((t) => !unique.some((o) => o !== t && keyOf(o).length > keyOf(t).length && keyOf(o).includes(keyOf(t))))
    .slice(0, 12);
  if (distinct.length > 0 && (!material || material.length > SHORT_LINE || distinct.length > 1)) {
    material = [...distinct.filter((t) => !fill(t)), ...distinct.filter(fill).map((t) => `충전재: ${t}`)].join(' / ');
  }

  /*
   * 관리 문구가 한 줄에 하나씩 오는 사이트(룰루레몬·캐나다구스)는 줄을 **모두** 모은다 (2026-12-23).
   * 실측: 룰루레몬 Track Jacket 은 세탁 표시 5개 중 `Machine Wash Cold` 하나만 남았다.
   * 수집기가 문장만 찾아 담은 구획(SNIFFED) 중 혼용률이 없고 짧은 것만 본다 — 홍보 문단은 길다.
   */
  const careLines = sections
    .filter((s) => clean(s.h) === SNIFFED)
    .map((s) => clean(unglue(s.t ?? '')))
    .filter((t) => t.length <= SHORT_LINE && CARE_WORDS.test(t) && !COMPOSITION.test(t))
    .map((t) => careOnly(t))
    .filter((t): t is string => !!t);
  if (careLines.length > 1) {
    const joined = [...new Set(careLines)].join(', ');
    if (joined.length <= 300 && (!care || joined.length > care.length)) care = joined;
  }

  /*
   * 상세 목록 속 관리 문장 (2026-12-23). 폴로는 `Machine washable. Imported.` 가 상품 상세 목록
   * 안에만 있다 — 상세 구획은 위에서 통째로 뺐기 때문에 취급주의가 비었다(36개).
   * 목록을 문장으로 쪼개 **관리 동사로 시작하는 짧은 문장**만 쓴다. 소개 문장 속 낱말은 안 잡힌다.
   */
  if (!care) {
    const CARE_START = new RegExp(`^(?:${CARE_WORDS.source})`, 'i');
    const found: string[] = [];
    for (const s of all.filter((x) => (x.h ?? '').startsWith(DETAIL_HEAD))) {
      for (const line of (s.t ?? '').split(/\n+/)) {
        // `Machine washable.650 fill power.` — 마침표 뒤 숫자에서도 끊는다 (폴로 아동 다운)
        for (const sentence of clean(unglue(line)).split(/(?<=\.)\s*(?=[A-Z0-9])/)) {
          const t = sentence.trim();
          if (t.length <= 80 && CARE_START.test(t)) found.push(t.replace(/\.$/, ''));
        }
      }
      if (found.length) break;
    }
    if (found.length) care = [...new Set(found)].join(', ');
  }

  /*
   * 상세 구획의 원산지 — 그 상품의 DETAILS 서랍 맨 아래 `MADE IN CANADA` 줄이다(캐나다구스).
   * 수집기가 서랍을 `(상세) …` 로 담기 시작한 뒤로는 거기에만 있었다 — 실측(2026-11-15):
   * 예전 형식 캡처가 정리되자 아동 7개의 원산지가 통째로 사라졌다.
   * 상세 구획은 그 상품의 표기이므로 규칙 5 에 맞는다. 메뉴는 여기 들어오지 않는다.
   */
  if (!originText) {
    for (const s of all.filter((x) => (x.h ?? '').startsWith(DETAIL_HEAD))) {
      for (const line of (s.t ?? '').split(/\n+/)) {
        const m = ORIGIN_RE.exec(clean(line));
        const c = m?.[1] ? clean(m[1]).replace(TIDY, '') : '';
        if (m && COUNTRY.test(c)) {
          originText = clean(m[0]);
          break;
        }
        if (m && !region && REGION.test(c)) region = 'Europe';
      }
      if (originText) break;
    }
  }

  const country = originText ? clean(ORIGIN_RE.exec(originText)?.[1] ?? '').replace(TIDY, '') : null;

  /*
   * 소재 앞에 붙은 설명 문장은 뗀다 (2026-12-23 알로 FABRICATION 목록이 한 덩어리로 왔다):
   * `French terry that's smooth on outside and fleecy on the inside 65% Cotton, 35% Polyester`
   * → `65% Cotton, 35% Polyester`. 숫자로 시작하는 줄(`750 Fill Power …`)과 부위 이름이 붙은 줄
   * (`Shell: …`)은 설명이 아니므로 그대로 둔다.
   */
  if (material) {
    material = material
      .split(' / ')
      .map((part) => {
        const m = /^([A-Za-z][^:%\d]*?)\s+(\d{1,3}\s?%.*)$/.exec(part);
        // 원단 이름(`Recycled Organic Arctic Tech®`)은 남긴다 — 문장처럼 길고 이음말이 든 것만 설명이다
        const prose = m && m[1]!.trim().split(/\s+/).length >= 6 && /\b(?:that|which|and|the|with|for|on)\b/i.test(m[1]!);
        return prose ? m![2]! : part;
      })
      .join(' / ');
  }

  /*
   * 같은 문장이 두 번 오면 하나만 둔다 (2026-12-23). 실측(폴로 Hooded Barn Jacket): 상세 목록에
   * `Machine washable.` 줄이 두 번 있어 `Machine washable. Machine washable.` 이 됐다.
   */
  if (care) {
    const seen = new Set<string>();
    care = care
      .split(/(?<=\.)\s+/)
      .filter((x) => {
        const k = x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .join(' ');
  }

  return {
    material,
    care,
    origin: country && COUNTRY.test(country) ? country : null,
    originText,
    // 나라를 읽었으면 지역은 버린다 — 나라가 더 구체적이다
    region: country && COUNTRY.test(country) ? null : region,
  };
}
