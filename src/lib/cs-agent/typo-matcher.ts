import type { CatalogProduct } from '@/lib/catalog';

/**
 * 한국어 모바일 채팅 오타 추정기 (한글 자모 분해 + 레벤슈타인 유사도).
 *
 * - "배타/바타" → "베타", "아크테릭수" → "아크테릭스", "룰루래몬" → "룰루레몬",
 *   "커디건" → "카디건", "흐디" → "후디"처럼 1~2자모 오타를 컨텍스트 기반으로 추정한다.
 * - 숫자 자릿수 오타("1750에 72", "175에 720")도 감지해 고객에게 먼저 확인받을 수 있게 한다.
 * - 추측으로 바로 단정해 오안내하지 않도록, 반드시 확인 질문 플로우(`pendingTypoConfirmation`)와 함께 쓴다.
 */

const CHOSEONG = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ',
  'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];
const JUNGSEONG = [
  'ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ',
  'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ',
];
const JONGSEONG = [
  '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ',
  'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];

/** 한글 음절을 초성·중성·종성 자모 문자열로 분해합니다. */
export function decomposeHangul(input: string): string {
  let out = '';
  for (const ch of input.toLowerCase()) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const cho = Math.floor(idx / 588);
      const jung = Math.floor((idx % 588) / 28);
      const jong = idx % 28;
      out += CHOSEONG[cho]! + JUNGSEONG[jung]! + JONGSEONG[jong]!;
    } else {
      out += ch;
    }
  }
  return out;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]!;
  }
  return prev[b.length]!;
}

/** 자모 기준 유사도 (0..1) */
export function jamoSimilarity(a: string, b: string): number {
  const ja = decomposeHangul(a);
  const jb = decomposeHangul(b);
  const maxLen = Math.max(ja.length, jb.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(ja, jb) / maxLen;
}

const BRAND_CANONICAL: { slug: string; aliases: string[] }[] = [
  { slug: 'arcteryx', aliases: ['아크테릭스', 'arcteryx'] },
  { slug: 'canada-goose', aliases: ['캐나다구스', 'canadagoose'] },
  { slug: 'nobis', aliases: ['노비스', 'nobis'] },
  { slug: 'polo', aliases: ['폴로', '랄프로렌', 'polo'] },
  { slug: 'lululemon', aliases: ['룰루레몬', 'lululemon'] },
  { slug: 'alo', aliases: ['알로', 'alo'] },
  { slug: 'coach', aliases: ['코치', 'coach'] },
  { slug: 'tumi', aliases: ['투미', 'tumi'] },
];

const STOP_TOKENS = new Set([
  '사이즈', '싸이즈', '문의', '맞을까요', '맞나요', '입을', '정도', '추천', '재고', '있나요',
  '안녕하세요', '보고', '있는데요', '관세', '배송', '배숑', '관새', '반품', '교환', '취소',
  '남자', '남성', '여자', '여성', '아동', '키즈', '블랙', '네이비', '화이트', '그레이', '베이지',
  '안에', '맨투맨', '니트', '후드', '티셔츠', '반팔', '입으면', '입고', '어깨', '팔이', '겨울',
  '얼마', '언제', '어떤', '이거', '저거', '그거', '상품', '모델', '제품', '하나', '정말', '너무',
]);

const GENERIC_CATEGORY_WORDS = new Set([
  '재킷', '자켓', '패딩', '파카', '코트', '조끼', '베스트', '후디', '후드', '맨투맨',
  '니트', '스웨터', '카디건', '가디건', '셔츠', '티셔츠', '팬츠', '바지', '레깅스', '가방', '백팩', '모자', '비니',
]);

function stripParticle(token: string): string {
  return token.length >= 3
    ? token.replace(/(이랑|랑|하고|보다|은요|는요|도요|에서|으로|은|는|도|이|가|을|를)$/, '')
    : token;
}

export type FuzzyProductGuess = {
  product: CatalogProduct;
  score: number;
  matchedFromToken: string;
};

/**
 * 정확한 문자열 매칭으로 상품을 찾지 못했을 때, 한글 자모 유사도로 오타 상품명을 추정합니다.
 * 오탐을 막기 위해 브랜드 힌트 또는 고유 모델명 토큰이 높은 유사도(>= 0.72)로 일치할 때만 반환합니다.
 */
export function guessProductFromTypos(
  text: string,
  products: readonly CatalogProduct[],
  genderHint?: 'men' | 'women' | 'kids',
): FuzzyProductGuess | null {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z0-9가-힣\s]/g, ' ')
    .split(/\s+/)
    .map(stripParticle)
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !STOP_TOKENS.has(t));

  if (rawTokens.length === 0) return null;

  // 1. 브랜드 오타 추정 (예: "아크테릭수", "룰루래몬", "캐나다구수")
  let guessedBrandSlug: string | undefined;
  let bestBrandSim = 0;
  for (const tok of rawTokens) {
    for (const b of BRAND_CANONICAL) {
      for (const alias of b.aliases) {
        const sim = jamoSimilarity(tok, alias);
        if (sim >= 0.75 && sim > bestBrandSim) {
          bestBrandSim = sim;
          guessedBrandSlug = b.slug;
        }
      }
    }
  }

  // 브랜드 토큰 자체를 제외한 모델명 후보 토큰 추출
  const modelTokens = rawTokens.filter((tok) => {
    for (const b of BRAND_CANONICAL) {
      if (b.aliases.some((a) => jamoSimilarity(tok, a) >= 0.75)) return false;
    }
    return true;
  });

  if (modelTokens.length === 0) return null;

  let best: FuzzyProductGuess | null = null;

  for (const p of products) {
    if (guessedBrandSlug && p.brandSlug !== guessedBrandSlug) continue;

    const prodWords = `${p.name} ${p.slug.replace(/-/g, ' ')}`
      .toLowerCase()
      .replace(/[^a-z0-9가-힣\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && w !== p.brandSlug && w !== 'men' && w !== 'women' && w !== 'kids');

    let totalScore = 0;
    let hasDistinctiveMatch = false;
    let bestToken = '';

    for (const qTok of modelTokens) {
      let bestWordSim = 0;
      let matchedWord = '';
      for (const pWord of prodWords) {
        const sim = jamoSimilarity(qTok, pWord);
        if (sim > bestWordSim) {
          bestWordSim = sim;
          matchedWord = pWord;
        }
      }

      // 고유 모델명(예: 베타/알파/아톰/얼라인/칠리왁)은 자모 유사도 0.72 이상이면 오타 매칭 인정
      if (bestWordSim >= 0.72 && matchedWord) {
        const isGeneric = GENERIC_CATEGORY_WORDS.has(matchedWord);
        if (!isGeneric) {
          hasDistinctiveMatch = true;
          totalScore += bestWordSim * 5;
          if (!bestToken) bestToken = qTok;
        } else {
          totalScore += bestWordSim * 1.5;
        }
      }
    }

    if (!hasDistinctiveMatch) continue;
    if (guessedBrandSlug) totalScore += 2;
    if (genderHint && p.gender === genderHint) totalScore += 1.2;

    if (!best || totalScore > best.score) {
      best = { product: p, score: totalScore, matchedFromToken: bestToken };
    }
  }

  // 브랜드 + 고유 모델명 오타(>= 5.5) 또는 고유 모델명 강한 유사도(>= 3.8)일 때만 제안
  if (!best || best.score < 3.8) return null;
  return best;
}

export type MetricTypoGuess = {
  heightCm?: number;
  weightKg?: number;
  summaryText: string;
  normalizedSnippet: string;
};

/**
 * 키/몸무게 입력 중 흔한 자릿수 오타("1750에 72", "175에 720", "키 1759 몸무게 72")를 감지해 추정치를 제안합니다.
 */
export function detectMetricTypo(text: string): MetricTypoGuess | null {
  // 패턴 1: 4자리 키 오타 (1400~2099 → 앞 3자리로 추정) + 정상 몸무게
  const h4Pair = text.match(
    /(?:키\s*(?:가|는|은)?\s*)?(1[4-9]\d|20\d)\d\s*(?:cm|센치|센티)?\s*(?:\/|에|이고|,\s*|\s+몸무게\s*|\s+)\s*(\d{2,3})\s*(?:kg|키로|킬로)?(?![\d])/i,
  );
  if (h4Pair) {
    const h = Number(h4Pair[1]);
    const w = Number(h4Pair[2]);
    if (h >= 140 && h <= 209 && w >= 30 && w <= 150) {
      return {
        heightCm: h,
        weightKg: w,
        summaryText: `키 ${h}cm, 몸무게 ${w}kg`,
        normalizedSnippet: `${h}cm ${w}kg`,
      };
    }
  }

  // 패턴 2: 정상 키 + 3~4자리 몸무게 끝자리 0 오타 (예: 175/720 → 175cm, 72kg)
  const w3Pair = text.match(
    /(?:키\s*(?:가|는|은)?\s*)?(1[4-9]\d|20\d)\s*(?:cm|센치|센티)?\s*(?:\/|에|이고|,\s*|\s+몸무게\s*|\s+)\s*([4-9]\d|1[0-4]\d)0\s*(?:kg|키로|킬로)?(?![\d])/i,
  );
  if (w3Pair) {
    const h = Number(w3Pair[1]);
    const w = Number(w3Pair[2]);
    if (h >= 140 && h <= 209 && w >= 40 && w <= 149) {
      return {
        heightCm: h,
        weightKg: w,
        summaryText: `키 ${h}cm, 몸무게 ${w}kg`,
        normalizedSnippet: `${h}cm ${w}kg`,
      };
    }
  }

  return null;
}

/**
 * 의도가 명백한 단순 오타(배숑→배송, 관새→관세, 싸이즈→사이즈 등)는
 * 고객을 불필요하게 되묻지 않도록 내부 의도 판별용으로 정규화합니다.
 */
export function normalizeObviousIntentTypos(text: string): string {
  return text
    .replace(/싸이즈|사이주|사잊/g, '사이즈')
    .replace(/배숑|배손|베송/g, '배송')
    .replace(/관새|간세/g, '관세')
    .replace(/부가새/g, '부가세')
    .replace(/반풍|밤품/g, '반품')
    .replace(/교한|교완/g, '교환')
    .replace(/재고\s*잇/g, '재고 있')
    .replace(/재고\s*업/g, '재고 없');
}

const CONFIRM_YES_RE = /^(네+|예+|응+|어+|ㅇㅇ|맞아요|맞습니다|맞습니다요|맞아|맞음|그거|그겁니다|그거요|그렇습니다|맞으|네\s*맞|예\s*맞|맞는\s*것\s*같)/;
const CONFIRM_NO_RE = /^(아니|아뇨|아닌데|아닙니다|다른|틀렸|그거\s*아니|ㄴㄴ)/;

export function classifyConfirmationReply(text: string): 'yes' | 'no' | 'other' {
  const cleaned = text.trim().replace(/[.?!,~]+$/g, '').trim();
  if (!cleaned) return 'other';
  if (CONFIRM_NO_RE.test(cleaned)) return 'no';
  if (CONFIRM_YES_RE.test(cleaned)) return 'yes';
  return 'other';
}
