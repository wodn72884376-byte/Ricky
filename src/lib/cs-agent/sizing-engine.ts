import type { CatalogProduct } from '@/lib/catalog';
import { formatCell, sizeChartFor, type SizeChart } from '@/lib/size-charts';

export type FitPreference = 'slim' | 'regular' | 'relaxed';
export type LayeringLevel = 'light' | 'medium' | 'heavy';

export type ParsedBodyMetrics = {
  heightCm?: number;
  weightKg?: number;
  chestCm?: number;
  waistCm?: number;
  hipCm?: number;
  underbustCm?: number;
  ageYears?: number;
  genderHint?: 'men' | 'women' | 'kids';
  fitPref?: FitPreference;
  layering?: LayeringLevel;
  askedSizes: string[];
  bodyNotes: string[];
  koreanTopSize?: number; // 남성 90~115 또는 여성 44/55/66/77
  colorHint?: string;
};

export type StockStatus = {
  size: string;
  colorKo: string;
  purchasable: boolean;
  checkedWithinFreshnessWindow?: boolean;
  supplierCheckedAt?: string;
};

export type ProductFitProfile = {
  fitType: 'slim' | 'regular' | 'relaxed' | 'oversized';
  chestOffsetCm: number;
  sizeBands?: {
    size: string;
    heightMin: number;
    heightMax: number;
    weightMin: number;
    weightMax: number;
    note?: string;
  }[];
  layeringNote?: string;
};

export type SizingDecision = {
  tier: 1 | 2 | 3;
  confidence: 'high' | 'medium' | 'borderline' | 'none';
  recommendedSize?: string;
  alternativeSize?: string;
  estimatedChestCm?: number;
  chartBasis?: string;
  stockForRecommended?: StockStatus;
  stockForAlternative?: StockStatus;
  genderMismatchWarning?: string;
  needsFollowUpQuestion?: string;
  /** 추천할 사이즈는 없지만 그대로 답이 되는 문장 (단일 사이즈, 표 범위 밖) */
  directAnswer?: string;
  /** 추천의 근거가 된 고객 치수 (예: `허리둘레 68cm`). 없으면 키·몸무게로 적는다 */
  basis?: string;
  escalate: boolean;
  escalateReason?: string;
  reasons: string[];
};

const BRAND_DEFAULT_OFFSET_CM: Record<string, { fitType: ProductFitProfile['fitType']; chestOffsetCm: number }> = {
  arcteryx: { fitType: 'regular', chestOffsetCm: 0 },
  'canada-goose': { fitType: 'regular', chestOffsetCm: 1.5 },
  nobis: { fitType: 'regular', chestOffsetCm: 1.0 },
  polo: { fitType: 'relaxed', chestOffsetCm: 2.0 },
  lululemon: { fitType: 'slim', chestOffsetCm: -1.0 },
  alo: { fitType: 'relaxed', chestOffsetCm: 2.5 },
};

const KNOWN_SIZES = ['XXXL', 'XXL', '3XL', '2XL', 'XXS', 'XS', 'XL', 'S', 'M', 'L', 'XS/S', 'M/L', 'XL/XXL', 'XXS/XS', 'S/M', 'L/XL'];

// 국내 평소 상의 사이즈 → 추정 신체 가슴둘레(cm) 매핑
const KOREAN_SIZE_TO_CHEST_CM: Record<number, { gender: 'men' | 'women'; chestCm: number }> = {
  44: { gender: 'women', chestCm: 81 },
  55: { gender: 'women', chestCm: 86 },
  66: { gender: 'women', chestCm: 92 },
  77: { gender: 'women', chestCm: 99 },
  88: { gender: 'women', chestCm: 106 },
  90: { gender: 'men', chestCm: 91 },
  95: { gender: 'men', chestCm: 96 },
  100: { gender: 'men', chestCm: 101 },
  105: { gender: 'men', chestCm: 107 },
  110: { gender: 'men', chestCm: 114 },
  115: { gender: 'men', chestCm: 121 },
};

const COLOR_KEYWORDS = ['블랙', '네이비', '화이트', '그레이', '베이지', '카키', '브라운', '올리브', '레드', '블루', '아이보리', '차콜', '크림'];

/** 둘레 한 값을 cm 로 읽는다. 단위가 없고 50 미만이면 인치로 본다 (`허리 26`) */
function girthCm(text: string, part: string, min: number, max: number): number | undefined {
  const m = text.match(
    new RegExp(`${part}\\s*(?:둘레|사이즈)?\\s*(?:이|가|은|는)?\\s*(\\d{2,3}(?:\\.\\d+)?)\\s*(인치|inch|in|"|cm|센치|센티)?`, 'i'),
  );
  if (!m) return undefined;
  const raw = Number(m[1]);
  const isInch = m[2] ? /^(인치|in|")/i.test(m[2]) : raw < 50;
  const cm = isInch ? Math.round(raw * 25.4) / 10 : raw;
  return cm >= min && cm <= max ? cm : undefined;
}

/**
 * 한국어 고객 문의에서 키, 몸무게, 가슴둘레, 국내 사이즈(55/66, 95/100/105),
 * 아동 나이, 핏 선호, 이너 두께, 색상, 후보 사이즈를 추출합니다.
 */
export function parseBodyMetrics(text: string): ParsedBodyMetrics {
  const result: ParsedBodyMetrics = {
    askedSizes: [],
    bodyNotes: [],
  };

  // 1. 명시적 가슴둘레
  const chestMatch = text.match(/(?<!밑\s?)가슴(?:둘레)?\s*(?:이|은|는)?\s*(\d{2,3}(?:\.\d)?)\s*(?:cm|센치|센티)?/);
  if (chestMatch) {
    const val = Number(chestMatch[1]);
    if (val >= 50 && val <= 150) result.chestCm = val;
  }

  // 1-B. 하의·브라 공식 표가 쓰는 둘레
  result.waistCm = girthCm(text, '허리', 50, 140);
  result.hipCm = girthCm(text, '(?:엉덩이|힙)', 70, 160);
  result.underbustCm = girthCm(text, '밑\\s?가슴', 55, 120);

  // 2. 아동 나이
  const ageMatch = text.match(/(\d{1,2})\s*(?:살|세)/);
  if (ageMatch) {
    const age = Number(ageMatch[1]);
    if (age >= 1 && age <= 16) {
      result.ageYears = age;
      result.genderHint = 'kids';
    }
  }

  // 3. 키/몸무게 조합 패턴 ("175/72", "175에 72", "175 정도에 72 정도요", "175cm 72kg", "175 72")
  const pairMatch = text.match(
    /(?:키\s*(?:가|는|은)?\s*)?(1\d{2}|[89]\d)\s*(?:cm|센치|센티)?\s*(?:정도\s*)?(?:\/|에|이고|고요|,\s*|\s+몸무게\s*(?:가|는|은)?\s*|\s+)\s*(\d{2,3})\s*(?:kg|키로|킬로|정도)?(?![\d])/i,
  );
  if (pairMatch) {
    const h = Number(pairMatch[1]);
    const w = Number(pairMatch[2]);
    if (h >= 80 && h <= 210 && w >= 12 && w <= 160) {
      result.heightCm = h;
      result.weightKg = w;
    }
  }

  // 패턴 B: 키 단독 표기
  if (!result.heightCm) {
    const hMatch = text.match(/(?:키\s*(?:가|는|은)?\s*(1\d{2}|[89]\d)|(?:^|\s)(1\d{2}|[89]\d)\s*(?:cm|센치|센티))/i);
    if (hMatch) {
      const h = Number(hMatch[1] ?? hMatch[2]);
      if (h >= 80 && h <= 210) result.heightCm = h;
    }
  }

  // 패턴 C: 몸무게 단독 표기
  if (!result.weightKg) {
    const wMatch = text.match(/(?:몸무게\s*(?:가|는|은)?\s*(\d{2,3})|(\d{2,3})\s*(?:kg|키로|킬로))/i);
    if (wMatch) {
      const w = Number(wMatch[1] ?? wMatch[2]);
      if (w >= 12 && w <= 160) result.weightKg = w;
    }
  }

  // 4. 국내 평소 사이즈 (남성 90~115, 여성 44~88)
  const krMenMatch = text.match(/(?:평소|보통|상의|국내)\s*(90|95|100|105|110|115)(?:\s*사이즈)?/);
  const krWomenMatch = text.match(/(?:평소|보통|상의|국내|여자|여성)?\s*(44|55|66|77|88)\s*(?:사이즈|반|입)/);
  if (krMenMatch) {
    result.koreanTopSize = Number(krMenMatch[1]);
  } else if (krWomenMatch) {
    result.koreanTopSize = Number(krWomenMatch[1]);
    if (!result.genderHint) result.genderHint = 'women';
  }

  // 5. 성별 힌트
  if (!result.genderHint) {
    if (/(남자|남성|남편|남친|아빠|신랑)/.test(text)) result.genderHint = 'men';
    else if (/(여자|여성|와이프|여친|아내|엄마)/.test(text)) result.genderHint = 'women';
    else if (/(아이|아들|딸|초등|유치원|아동|키즈)/.test(text)) result.genderHint = 'kids';
  }

  // 6. 선호 핏
  if (/(딱\s*맞|슬림|타이트|핏하게|몸에\s*맞|정핏)/.test(text)) result.fitPref = 'slim';
  else if (/(여유|오버|루즈|낙낙|넉넉|크게)/.test(text)) result.fitPref = 'relaxed';
  else if (/(정사이즈|적당|무난|기본)/.test(text)) result.fitPref = 'regular';

  // 7. 이너 레이어링
  if (/(두꺼운|후드|맨투맨|니트|플리스|경량\s*패딩|껴입|레이어링)/.test(text)) result.layering = 'heavy';
  else if (/(반팔|티셔츠|얇게|얇은|단독)/.test(text)) result.layering = 'light';

  // 8. 체형 특이사항
  if (/어깨.{0,4}(넓|발달|있)/.test(text)) result.bodyNotes.push('어깨가 넓은 편');
  if (/팔.{0,4}(길|긴)/.test(text)) result.bodyNotes.push('팔이 긴 편');
  if (/(상체|가슴|근육).{0,4}(발달|크|있)/.test(text)) result.bodyNotes.push('상체 발달 체형');
  if (/(뱃살|배가\s*좀|배가\s*나)/.test(text)) result.bodyNotes.push('복부 여유 필요');

  // 9. 색상 힌트
  for (const color of COLOR_KEYWORDS) {
    if (text.includes(color)) {
      result.colorHint = color;
      break;
    }
  }

  // 10. 질문한 후보 사이즈 추출
  const upper = text.toUpperCase();
  const seen = new Set<string>();
  for (const s of KNOWN_SIZES) {
    const escaped = s.replace('/', '\\/');
    const re = new RegExp(`(^|[^A-Z0-9])${escaped}(?=([^A-Z0-9]|$))`, 'g');
    if (re.test(upper) && !seen.has(s)) {
      seen.add(s);
      result.askedSizes.push(s);
    }
  }

  return result;
}

/**
 * 한국 성인 인체치수(Size Korea) 기반 예상 가슴둘레(cm) 근사식.
 * 재검증 교정 완료:
 * - 남성: 170/63≈92.9, 173/66≈95.3, 175/72≈99.3, 178/78≈103.4, 180/85≈107.9
 * - 여성: 158/46≈81.7, 162/51≈85.2, 165/56≈88.6, 168/63≈93.0
 */
export function estimateChestCm(heightCm: number, weightKg: number, gender: 'men' | 'women'): number {
  if (gender === 'men') {
    return Math.round((0.22 * heightCm + 0.58 * weightKg + 19.0) * 10) / 10;
  }
  return Math.round((0.18 * heightCm + 0.56 * weightKg + 27.5) * 10) / 10;
}

function cellRangeCm(cell: SizeChart['rows'][number]['cells'][number]): [number, number] | null {
  const toCm = (n: number) => Math.round(n * 2.54 * 10) / 10;
  if (typeof cell === 'number') return [cell, cell];
  if (typeof cell === 'string') {
    const nums = cell.match(/\d+(?:\.\d+)?/g)?.map(Number);
    if (!nums || nums.length === 0) return null;
    return nums.length >= 2 ? [nums[0]!, nums[1]!] : [nums[0]!, nums[0]!];
  }
  if (Array.isArray(cell)) return [cell[0], cell[1]];
  if (Array.isArray(cell.in)) return [toCm(cell.in[0]), toCm(cell.in[1])];
  const v = toCm(cell.in);
  return [v, v];
}

function normalizeSizeKey(s: string): string {
  return s.toUpperCase().replace(/^3XL$/, 'XXXL').replace(/^2XL$/, 'XXL').trim();
}

function findStock(stockList: StockStatus[], size?: string, preferredColorKo?: string): StockStatus | undefined {
  if (!size) return undefined;
  const target = normalizeSizeKey(size);
  if (preferredColorKo) {
    const exactColor = stockList.find(
      (st) => normalizeSizeKey(st.size) === target && st.colorKo.includes(preferredColorKo),
    );
    if (exactColor) return exactColor;
  }
  return stockList.find((st) => normalizeSizeKey(st.size) === target);
}

export function isOneSize(product: CatalogProduct): boolean {
  return product.sizes.length === 1 && /^(one\s*size|free|os)$/i.test(product.sizes[0]!);
}

/**
 * 고객이 말한 사이즈가 이 상품에서 어느 사이즈인가.
 * 숫자로 파는 상품에 `S` 를 물으면 공식 표의 알파벳·숫자 대응으로 찾는다. 못 찾으면 빈 배열 —
 * 재고가 없는 것과 그런 사이즈가 없는 것은 다르다.
 */
export function matchProductSize(product: CatalogProduct, asked: string): { sizes: string[]; exact: boolean } {
  const target = normalizeSizeKey(asked);
  const same = product.sizes.filter((s) => normalizeSizeKey(s) === target);
  if (same.length > 0) return { sizes: same, exact: true };

  // `S/M`, `S (7-8)` 처럼 묶어 파는 표기
  const grouped = product.sizes.filter((s) => s.split(/[/()\s]+/).some((t) => t && normalizeSizeKey(t) === target));
  if (grouped.length > 0) return { sizes: grouped, exact: false };

  const chart = sizeChartFor(product);
  const alias = chart?.columns[0];
  if (chart && (alias === '알파벳 사이즈' || alias === '숫자 사이즈')) {
    const mapped = chart.rows.filter((r) => normalizeSizeKey(String(r.cells[0])) === target).map((r) => r.size);
    return { sizes: product.sizes.filter((s) => mapped.includes(s)), exact: false };
  }
  return { sizes: [], exact: false };
}

/** 가슴둘레가 없는 공식 신체 치수표(하의: 허리·엉덩이, 브라: 밑가슴)로 고른다 */
function recommendByGirth(
  chart: SizeChart,
  metrics: ParsedBodyMetrics,
  stockList: StockStatus[],
  targetColor?: string,
): SizingDecision | null {
  const columns = [
    { label: '허리둘레', value: metrics.waistCm },
    { label: '엉덩이둘레', value: metrics.hipCm },
    { label: '밑가슴둘레', value: metrics.underbustCm },
  ]
    .map((c) => ({ ...c, idx: chart.columns.indexOf(c.label) }))
    .filter((c) => c.idx !== -1);
  if (columns.length === 0) return null;

  const names = columns.map((c) => c.label).join('와 ');
  const given = columns.filter((c): c is typeof c & { value: number } => c.value !== undefined);
  if (given.length === 0) {
    return {
      tier: 2,
      confidence: 'none',
      escalate: false,
      needsFollowUpQuestion: `이 모델의 공식 사이즈표는 ${names} 기준입니다. ${names}를 cm로 알려 주시면 맞는 사이즈를 안내해 드리겠습니다.`,
      reasons: [`공식 사이즈표가 ${names} 기준입니다.`],
    };
  }

  const picks: number[] = [];
  const reasons: string[] = [];
  for (const c of given) {
    const ranked = chart.rows
      .map((row, order) => {
        const range = cellRangeCm(row.cells[c.idx]!);
        if (!range) return null;
        const [lo, hi] = range;
        return { order, lo, hi, dist: c.value < lo ? lo - c.value : c.value > hi ? c.value - hi : 0 };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => a.dist - b.dist || a.order - b.order);
    const best = ranked[0];
    if (!best) return null;
    const cell = `${chart.rows[best.order]!.size} 사이즈는 ${c.label} ${formatCell(chart.rows[best.order]!.cells[c.idx]!)}cm`;
    // 표의 끝 사이즈보다도 멀리 벗어난 치수에 끝 사이즈를 권하지 않는다
    if (best.dist > 4) {
      const edge = c.value > best.hi ? '가장 큰' : '가장 작은';
      return {
        tier: 2,
        confidence: 'none',
        escalate: false,
        directAnswer: `말씀하신 ${c.label} ${c.value}cm는 이 모델의 공식 사이즈표 범위를 벗어납니다. 판매 중인 ${edge} ${cell}입니다.`,
        reasons: [`${c.label} ${c.value}cm 가 표 범위 밖입니다.`],
      };
    }
    picks.push(best.order);
    // 두 사이즈 사이에 놓인 치수
    const second = ranked[1];
    if (best.dist > 0 && second && second.dist - best.dist <= 1) picks.push(second.order);
    reasons.push(`공식 표 기준 ${cell}입니다.`);
  }

  const basis = given.map((c) => `${c.label} ${c.value}cm`).join(', ');
  const small = chart.rows[Math.min(...picks)]!.size;
  const large = chart.rows[Math.max(...picks)]!.size;
  const borderline = small !== large;
  const rec = borderline && metrics.fitPref === 'slim' ? small : large;
  const alt = borderline ? (rec === large ? small : large) : undefined;
  return {
    tier: 2,
    confidence: borderline ? 'borderline' : 'medium',
    recommendedSize: rec,
    alternativeSize: alt,
    basis,
    chartBasis: `${chart.title} (${chart.source.label})`,
    stockForRecommended: findStock(stockList, rec, targetColor),
    stockForAlternative: findStock(stockList, alt, targetColor),
    escalate: false,
    reasons: [`${basis} 기준으로 대조했습니다.`, ...reasons],
  };
}

/**
 * 3단계 사이즈 추천 엔진 (Tier 1 → Tier 2 → Tier 3).
 * 성별 불일치 감지, 국내 사이즈(55/66, 95/100/105) 폴백, 색상 지정 재고 조회를 포함합니다.
 */
export function recommendSize(
  product: CatalogProduct,
  metrics: ParsedBodyMetrics,
  stockList: StockStatus[],
  fitProfile?: ProductFitProfile,
  preferredColorKo?: string,
): SizingDecision {
  const reasons: string[] = [];
  const targetColor = metrics.colorHint ?? preferredColorKo;

  if (isOneSize(product)) {
    return {
      tier: 1,
      confidence: 'none',
      directAnswer: `${product.name}은 사이즈 구분 없이 한 가지로 나오는 단일 사이즈 상품입니다.`,
      escalate: false,
      reasons: ['단일 사이즈 상품입니다.'],
    };
  }

  // ── 0. 성별·아동 불일치 사전 경고 (오주문 방지) ──
  if (product.gender === 'kids' && metrics.heightCm && metrics.heightCm >= 170) {
    return {
      tier: 1,
      confidence: 'none',
      genderMismatchWarning: `문의하신 ${product.name}은 아동·청소년용 모델입니다. 키 ${metrics.heightCm}cm이시면 성인용 모델로 확인해 드리는 편이 맞습니다.`,
      escalate: false,
      reasons: ['아동용 모델에 성인 체형 입력 감지'],
    };
  }
  if (
    metrics.genderHint &&
    product.gender !== 'unisex' &&
    metrics.genderHint !== product.gender &&
    !(metrics.genderHint === 'kids' && product.gender === 'kids')
  ) {
    const prodLabel = product.gender === 'women' ? '여성용' : product.gender === 'men' ? '남성용' : '아동용';
    const userLabel = metrics.genderHint === 'women' ? '여성' : metrics.genderHint === 'men' ? '남성' : '아동';
    return {
      tier: 2,
      confidence: 'none',
      genderMismatchWarning: `보고 계신 ${product.name}은 ${prodLabel} 모델입니다. ${userLabel} 체형 기준으로 찾으시는 것이라면 같은 브랜드의 ${userLabel}용 모델로 안내해 드릴지 말씀해 주십시오.`,
      escalate: false,
      reasons: [`상품 성별(${prodLabel})과 고객 성별(${userLabel}) 불일치`],
    };
  }

  // ── Tier 1A: 운영자 검증 핏 프로필 ──
  if (fitProfile?.sizeBands && fitProfile.sizeBands.length > 0 && metrics.heightCm && metrics.weightKg) {
    const matches = fitProfile.sizeBands.filter(
      (b) =>
        metrics.heightCm! >= b.heightMin &&
        metrics.heightCm! <= b.heightMax &&
        metrics.weightKg! >= b.weightMin &&
        metrics.weightKg! <= b.weightMax,
    );
    if (matches.length === 1) {
      const pick = matches[0]!;
      reasons.push(`검증된 모델 핏 기준(${pick.heightMin}~${pick.heightMax}cm, ${pick.weightMin}~${pick.weightMax}kg)에 해당합니다.`);
      if (fitProfile.layeringNote) reasons.push(fitProfile.layeringNote);
      return {
        tier: 1,
        confidence: 'high',
        recommendedSize: pick.size,
        stockForRecommended: findStock(stockList, pick.size, targetColor),
        escalate: false,
        reasons,
      };
    }
    if (matches.length >= 2) {
      const [smaller, larger] = [matches[0]!, matches[1]!];
      const preferLarger = metrics.fitPref === 'relaxed' || metrics.layering === 'heavy' || metrics.bodyNotes.length > 0;
      const rec = preferLarger ? larger.size : metrics.fitPref === 'slim' ? smaller.size : larger.size;
      const alt = rec === larger.size ? smaller.size : larger.size;
      reasons.push(`${smaller.size}와 ${larger.size} 사이즈 경계 구간입니다.`);
      return {
        tier: 1,
        confidence: 'borderline',
        recommendedSize: rec,
        alternativeSize: alt,
        stockForRecommended: findStock(stockList, rec, targetColor),
        stockForAlternative: findStock(stockList, alt, targetColor),
        needsFollowUpQuestion: !metrics.fitPref
          ? '안에 두꺼운 이너를 주로 입으시는 편인지, 딱 맞는 핏을 선호하시는지 알려 주시면 한 사이즈로 좁혀 드리겠습니다.'
          : undefined,
        escalate: false,
        reasons,
      };
    }
  }

  const chart = sizeChartFor(product);

  // ── Tier 3: 공식 사이즈표 및 핏 프로필 미등록 → 절대 추측 금지 ──
  if (!chart) {
    return {
      tier: 3,
      confidence: 'none',
      escalate: true,
      escalateReason: `공식 사이즈표 및 핏 프로필 미등록 상품 (${product.brandSlug}/${product.slug})`,
      reasons: ['해당 모델은 공식 실측 표가 아직 등록되어 있지 않습니다.'],
    };
  }

  // ── Tier 1B: 아동/청소년 공식 '키' 컬럼 ──
  const heightColIdx = chart.columns.indexOf('키');
  if (heightColIdx !== -1) {
    if (!metrics.heightCm) {
      return {
        tier: 1,
        confidence: 'none',
        escalate: false,
        needsFollowUpQuestion: '아동 제품은 키 기준으로 사이즈를 맞추는 것이 정확합니다. 아이의 현재 키(cm)를 알려 주시겠습니까.',
        reasons: ['아동 공식 사이즈표는 키(cm) 기준입니다.'],
      };
    }
    const candidates = chart.rows
      .map((row) => {
        const range = cellRangeCm(row.cells[heightColIdx]!);
        if (!range) return null;
        const [minH, maxH] = range;
        const mid = (minH + maxH) / 2;
        const dist = metrics.heightCm! < minH ? minH - metrics.heightCm! : metrics.heightCm! > maxH ? metrics.heightCm! - maxH : 0;
        return { row, minH, maxH, mid, dist };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
    if (candidates.length === 0) {
      return {
        tier: 3,
        confidence: 'none',
        escalate: true,
        escalateReason: '키 수치 파싱 불가 표',
        reasons: ['해당 사이즈표는 직접 확인이 필요합니다.'],
      };
    }
    candidates.sort((a, b) => a.dist - b.dist || Math.abs(metrics.heightCm! - a.mid) - Math.abs(metrics.heightCm! - b.mid));
    const best = candidates[0]!;
    const second = candidates[1];

    const isBorderline = best.dist > 0 || Boolean(second && Math.abs(metrics.heightCm - best.maxH) <= 2);
    const rec = isBorderline && second && second.minH > best.maxH ? second.row.size : best.row.size;
    const alt = isBorderline && second ? (rec === second.row.size ? best.row.size : second.row.size) : undefined;

    reasons.push(`공식 아동 사이즈표 기준 ${best.row.size}는 키 ${formatCell(best.row.cells[heightColIdx]!)}cm 권장입니다.`);
    if (isBorderline) {
      reasons.push('두 사이즈 경계에 가까워 성장과 이너 착용을 고려하면 큰 쪽이 여유 있습니다.');
    }
    return {
      tier: 1,
      confidence: isBorderline ? 'borderline' : 'high',
      recommendedSize: rec,
      alternativeSize: alt,
      chartBasis: `${chart.title} (${chart.source.label})`,
      stockForRecommended: findStock(stockList, rec, targetColor),
      stockForAlternative: findStock(stockList, alt, targetColor),
      escalate: false,
      reasons,
    };
  }

  // ── 가슴둘레 기준값 확보 (직접 가슴둘레 > 키·몸무게 추정 > 국내 평소 사이즈 55/66/95/100/105) ──
  const resolvedGender: 'men' | 'women' =
    product.gender === 'women'
      ? 'women'
      : product.gender === 'men'
        ? 'men'
        : metrics.genderHint === 'women'
          ? 'women'
          : 'men';

  let baseChest: number | undefined;
  let basisLabel = '';
  if (metrics.chestCm) {
    baseChest = metrics.chestCm;
    basisLabel = `가슴둘레 ${metrics.chestCm}cm 기준으로 대조했습니다.`;
  } else if (metrics.heightCm && metrics.weightKg) {
    baseChest = estimateChestCm(metrics.heightCm, metrics.weightKg, resolvedGender);
    basisLabel = `${metrics.heightCm}cm에 ${metrics.weightKg}kg 기준 추정 가슴둘레 약 ${Math.round(baseChest)}cm로 대조했습니다.`;
  } else if (metrics.koreanTopSize && KOREAN_SIZE_TO_CHEST_CM[metrics.koreanTopSize]) {
    baseChest = KOREAN_SIZE_TO_CHEST_CM[metrics.koreanTopSize]!.chestCm;
    basisLabel = `평소 국내 ${metrics.koreanTopSize} 사이즈 기준 추정 가슴둘레 약 ${baseChest}cm로 대조했습니다.`;
  }

  // ── Tier 2A: 옷 실측(garment) 단일 행 표 (Polo) ──
  if (chart.kind === 'garment' && chart.rows.length === 1) {
    if (!baseChest) {
      return {
        tier: 2,
        confidence: 'none',
        escalate: false,
        needsFollowUpQuestion: '정확한 안내를 위해 키와 몸무게, 평소 착용하시는 국내 상의 사이즈를 알려 주시겠습니까.',
        reasons: ['체형 정보가 부족합니다.'],
      };
    }
    const approxSteps =
      resolvedGender === 'men'
        ? [
            { size: 'XS', chest: 90 },
            { size: 'S', chest: 95 },
            { size: 'M', chest: 101 },
            { size: 'L', chest: 108 },
            { size: 'XL', chest: 115 },
            { size: 'XXL', chest: 122 },
          ]
        : [
            { size: 'XS', chest: 82 },
            { size: 'S', chest: 87 },
            { size: 'M', chest: 93 },
            { size: 'L', chest: 100 },
          ];
    const available = approxSteps.filter((st) => product.sizes.map(normalizeSizeKey).includes(normalizeSizeKey(st.size)));
    const pool = available.length > 0 ? available : approxSteps;

    const adj =
      (metrics.layering === 'heavy' ? 2.5 : metrics.layering === 'light' ? -1 : 0) +
      (metrics.fitPref === 'relaxed' ? 2.5 : metrics.fitPref === 'slim' ? -2 : 0) +
      (metrics.bodyNotes.length > 0 ? 1.5 : 0);
    const target = baseChest + adj;

    const sorted = [...pool].sort((a, b) => Math.abs(a.chest - target) - Math.abs(b.chest - target));
    const best = sorted[0]!;
    const second = sorted[1];
    const isBorderline = Boolean(second && Math.abs(Math.abs(best.chest - target) - Math.abs(second.chest - target)) <= 2.5);

    const mRow = chart.rows[0]!;
    const summaryCols = chart.columns.map((c, i) => `${c} ${formatCell(mRow.cells[i]!)}cm`).join(', ');
    reasons.push(`공식 M 사이즈 옷 실측은 ${summaryCols}입니다.`);
    const modelNote = chart.notes.find((n) => n.includes('모델'));
    if (modelNote) reasons.push(`공식 안내 기준 ${modelNote}입니다.`);

    return {
      tier: 2,
      confidence: isBorderline ? 'borderline' : 'medium',
      recommendedSize: best.size,
      alternativeSize: isBorderline ? second?.size : undefined,
      estimatedChestCm: baseChest,
      chartBasis: `${chart.title} (${chart.source.label})`,
      stockForRecommended: findStock(stockList, best.size, targetColor),
      stockForAlternative: isBorderline ? findStock(stockList, second?.size, targetColor) : undefined,
      needsFollowUpQuestion:
        isBorderline && !metrics.fitPref
          ? '몸에 맞게 입으시는 편인지, 약간 여유 있게 입으시는 편인지 알려 주시면 한 사이즈로 좁혀 드리겠습니다.'
          : undefined,
      escalate: false,
      reasons,
    };
  }

  // ── Tier 2B: 공식 신체 치수표 (가슴둘레 기준) ──
  const chestColIdx = chart.columns.indexOf('가슴둘레');
  if (chestColIdx === -1) {
    const byGirth = recommendByGirth(chart, metrics, stockList, targetColor);
    if (byGirth) return byGirth;
    return {
      tier: 3,
      confidence: 'none',
      escalate: true,
      escalateReason: '가슴둘레 컬럼이 없는 미지원 표 형식',
      reasons: ['해당 사이즈표는 직접 확인이 필요합니다.'],
    };
  }

  if (!baseChest) {
    return {
      tier: 2,
      confidence: 'none',
      escalate: false,
      needsFollowUpQuestion: '정확한 사이즈 안내를 위해 키와 몸무게, 주로 안에 입으실 이너 두께를 알려 주시겠습니까.',
      reasons: ['키·몸무게 또는 가슴둘레 정보가 필요합니다.'],
    };
  }

  const brandDefault = BRAND_DEFAULT_OFFSET_CM[product.brandSlug] ?? { fitType: 'regular', chestOffsetCm: 0 };
  const brandOffset = fitProfile?.chestOffsetCm ?? brandDefault.chestOffsetCm;

  const layeringDelta = metrics.layering === 'heavy' ? 2.5 : metrics.layering === 'light' ? -1.0 : 0;
  const fitPrefDelta = metrics.fitPref === 'relaxed' ? 2.5 : metrics.fitPref === 'slim' ? -2.5 : 0;
  const bodyNoteDelta = metrics.bodyNotes.length > 0 ? 1.5 : 0;

  const effectiveChest = Math.round((baseChest + layeringDelta + fitPrefDelta + bodyNoteDelta - brandOffset) * 10) / 10;

  const scored = chart.rows
    .map((row) => {
      const range = cellRangeCm(row.cells[chestColIdx]!);
      if (!range) return null;
      const [minC, maxC] = range;
      const mid = (minC + maxC) / 2;
      const distToRange = effectiveChest < minC ? minC - effectiveChest : effectiveChest > maxC ? effectiveChest - maxC : 0;
      return {
        size: row.size,
        minC,
        maxC,
        mid,
        distToRange,
        distToMid: Math.abs(effectiveChest - mid),
        cellText: formatCell(row.cells[chestColIdx]!),
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  if (scored.length === 0) {
    return {
      tier: 3,
      confidence: 'none',
      escalate: true,
      escalateReason: '가슴둘레 수치 파싱 불가 표',
      reasons: ['해당 사이즈표는 직접 확인이 필요합니다.'],
    };
  }

  scored.sort((a, b) => a.distToRange - b.distToRange || a.distToMid - b.distToMid);
  const best = scored[0]!;
  const second = scored[1];

  const gapBetweenTopTwo = second ? Math.abs(second.distToMid - best.distToMid) : 99;
  const isBorderline = Boolean(second && (gapBetweenTopTwo <= 2.5 || best.distToRange > 2.0));

  let primary = best;
  let secondary = isBorderline ? second : undefined;
  if (isBorderline && secondary) {
    const smaller = primary.mid < secondary.mid ? primary : secondary;
    const larger = primary.mid < secondary.mid ? secondary : primary;
    if (metrics.fitPref === 'slim') {
      primary = smaller;
      secondary = larger;
    } else if (metrics.fitPref === 'relaxed' || metrics.layering === 'heavy' || metrics.bodyNotes.length > 0) {
      primary = larger;
      secondary = smaller;
    }
  }

  reasons.push(basisLabel);
  reasons.push(`공식 표 기준 ${primary.size} 사이즈는 가슴둘레 ${primary.cellText}cm입니다.`);
  if (secondary) {
    reasons.push(`인접 사이즈 ${secondary.size}(가슴둘레 ${secondary.cellText}cm)와의 경계 구간입니다.`);
  }
  if (chart.notes.some((n) => n.includes('이전 핏'))) {
    reasons.push('공식몰 표에 이전 핏 기준 안내가 포함되어 있어 최근 출시 모델은 약간의 핏 차이가 있을 수 있습니다.');
  }

  return {
    tier: 2,
    confidence: isBorderline ? 'borderline' : 'medium',
    recommendedSize: primary.size,
    alternativeSize: secondary?.size,
    estimatedChestCm: baseChest,
    chartBasis: `${chart.title} (${chart.source.label})`,
    stockForRecommended: findStock(stockList, primary.size, targetColor),
    stockForAlternative: secondary ? findStock(stockList, secondary.size, targetColor) : undefined,
    needsFollowUpQuestion:
      isBorderline && !metrics.fitPref && !metrics.layering
        ? '안에 두꺼운 니트나 후드를 자주 입으시는 편인지, 몸에 딱 맞게 입으시는 편인지 알려 주시겠습니까.'
        : undefined,
    escalate: false,
    reasons,
  };
}
