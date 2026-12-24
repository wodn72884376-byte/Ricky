/**
 * 상품 상세의 사이즈표.
 *
 * **공식 출처로 확인한 값만 싣는다.** 판매처(evo·Altitude Sports 등)가 옮긴 표는 같은 브랜드인데도
 * 허리·소매 수치가 서로 달랐다(2026-11-09 조사). 사이즈표는 반품 사유가 되는 정보라 틀린 표를
 * 보여 주느니 없는 편이 낫다. 출처를 못 찾은 상품은 `sizeChartFor` 가 null 을 돌려주고
 * 상세에 섹션이 생기지 않는다.
 *
 * 인치로 된 공식 표는 **인치 값을 그대로 적고** 화면에서 cm 로 바꾼다. 환산한 숫자를 손으로
 * 적어 두면 어디서 반올림했는지 다시 확인할 수 없다.
 *
 * 두 종류다.
 *   body    신체 치수 — 이 몸이면 이 사이즈 (브랜드 공통 표)
 *   garment 옷 실측 — 이 사이즈 한 벌을 잰 값 (상품마다 다르다)
 */
import type { CatalogProduct } from '@/lib/catalog';

const CHECKED = '2026-11-09';

/** 한 칸: cm 범위·단일값, 또는 공식 표가 인치면 인치 값 */
type Cell = number | string | [number, number] | { in: number | [number, number] };

export type SizeChart = {
  kind: 'body' | 'garment';
  /** 표 위 한 줄 — 무엇을 잰 표인지 */
  title: string;
  /** 첫 열 머리. 기본 '사이즈' */
  rowHeader?: string;
  columns: string[];
  rows: { size: string; cells: Cell[] }[];
  notes: string[];
  source: { label: string; url: string; checked: string };
};

const inch = (v: number | [number, number]): Cell => ({ in: v });

/**
 * 칸 → 화면 문자열. 인치는 cm 정수로 반올림한다. 범위는 `81–84`.
 * cm 값은 0.5 단위로 반올림한다 — 공식 표가 인치를 환산한 소수(34.29 · 78.74)를 그대로 적어 두어
 * 읽기 어려웠다(2026-12-23). 표 아래에 "근사값"이라고 밝혀 둔다. 원래 값은 위 데이터에 그대로 남는다.
 */
export function formatCell(c: Cell): string {
  const cm = (n: number) => Math.round(n * 2.54);
  const half = (n: number) => String(Math.round(n * 2) / 2);
  if (typeof c === 'string') return c;
  if (typeof c === 'number') return half(c);
  if (Array.isArray(c)) return `${half(c[0])}–${half(c[1])}`;
  const v = c.in;
  return Array.isArray(v) ? `${cm(v[0])}–${cm(v[1])}` : String(cm(v));
}

const BETWEEN_LARGER = '두 사이즈 사이에 해당하면 큰 사이즈를 권장합니다 (브랜드 공식 안내).';
const BODY_NOTE = '제품 실측이 아닌 신체 치수 기준입니다.';

// ── Arc'teryx ───────────────────────────────────────────────────
// arcteryx.com/ca/en/help/sizing — "Your body measurements in centimetres"
const ARCTERYX_MEN: SizeChart = {
  kind: 'body',
  title: '남성 재킷·상의 — 신체 치수 (cm)',
  columns: ['가슴둘레', '허리둘레', '엉덩이둘레', '소매길이'],
  rows: [
    { size: 'XXS', cells: [87, 71, 85, 79] },
    { size: 'XS', cells: [92, 76, 90, 81] },
    { size: 'S', cells: [97, 81, 95, 84] },
    { size: 'M', cells: [102, 86, 100, 86] },
    { size: 'L', cells: [110, 94, 108, 89] },
    { size: 'XL', cells: [118, 102, 116, 91] },
    { size: 'XXL', cells: [128, 112, 126, 94] },
    { size: 'XXXL', cells: [138, 128, 142, 96] },
  ],
  notes: [
    BODY_NOTE,
    '소매길이는 목 뒤 중앙에서 어깨를 지나 손목까지 잰 값입니다.',
    '두 사이즈 사이에 해당하면 여유 있는 핏은 큰 사이즈, 딱 맞는 핏은 작은 사이즈를 권장합니다 (브랜드 공식 안내).',
  ],
  source: { label: "Arc'teryx 공식 사이즈 가이드", url: 'https://arcteryx.com/ca/en/help/sizing/mens/tops', checked: CHECKED },
};

const ARCTERYX_WOMEN: SizeChart = {
  ...ARCTERYX_MEN,
  title: '여성 재킷·상의 — 신체 치수 (cm)',
  rows: [
    { size: 'XS', cells: [84, 68, 92, 76] },
    { size: 'S', cells: [89, 73, 97, 78] },
    { size: 'M', cells: [94, 78, 102, 81] },
    { size: 'L', cells: [102, 86, 110, 82] },
    { size: 'XL', cells: [112, 96, 120, 84] },
  ],
  notes: [
    ...ARCTERYX_MEN.notes,
    // 공식몰 표 제목이 "former fit/sizing" 이다. 새 기준 표는 공식몰에 없다 (2026-11-09).
    '브랜드 공식몰 기준 이전 핏 표기이므로, 최근 출시 상품은 실제 핏에 차이가 있을 수 있습니다.',
  ],
  source: { ...ARCTERYX_MEN.source, url: 'https://arcteryx.com/ca/en/help/sizing/womens/tops' },
};

// ── Canada Goose ────────────────────────────────────────────────
// 성인 여성: canadagoose.com 상품 페이지 SIZE CHART → WOMEN'S SIZE GUIDE, NORTH AMERICA, CM
// (Shelburne Parka 3802WT 에서 운영자가 저장한 화면, 2026-12-14). 공식몰이 cm 로 주므로 그대로 적는다.
// 예전 값(Generations 인치 표)과 XS–XL 이 일치하고 2XS·2XL 이 더 있다.
// 성인 남성: 같은 SIZE CHART → MEN'S SIZE GUIDE (Original fit), NORTH AMERICA, CM
// (Lodge Hoodie 5078M 에서 운영자가 저장한 화면, 2026-12-14).
const CANADA_GOOSE_WOMEN: SizeChart = {
  kind: 'body',
  title: '여성 — 신체 치수 (cm)',
  columns: ['가슴둘레', '허리둘레', '엉덩이둘레', '소매길이'],
  rows: [
    { size: '2XS', cells: [[76, 79], [61, 64], [86, 89], [74, 75]] },
    { size: 'XS', cells: [[81, 84], [66, 69], [91, 94], [76, 77]] },
    { size: 'S', cells: [[86, 89], [71, 74], [97, 99], [78, 79]] },
    { size: 'M', cells: [[91, 94], [76, 79], [102, 104], [80, 81]] },
    { size: 'L', cells: [[98, 102], [83, 86], [108, 112], [81, 82]] },
    { size: 'XL', cells: [[105, 109], [90, 94], [116, 119], [83, 84]] },
    { size: '2XL', cells: [[114, 119], [99, 104], [124, 130], [85, 86]] },
  ],
  notes: [BODY_NOTE, BETWEEN_LARGER],
  source: {
    label: 'Canada Goose 공식몰 사이즈 가이드',
    url: 'https://www.canadagoose.com/en-ca/products/shelburne-parka-tonal-disc-3802wt',
    checked: '2026-12-14',
  },
};

const CANADA_GOOSE_MEN: SizeChart = {
  ...CANADA_GOOSE_WOMEN,
  title: '남성 — 신체 치수 (cm)',
  rows: [
    { size: '2XS', cells: [[84, 86], [66, 69], [84, 86], [82, 83]] },
    { size: 'XS', cells: [[89, 91], [71, 74], [89, 91], [84, 85]] },
    { size: 'S', cells: [[94, 97], [76, 79], [94, 97], [86, 87]] },
    { size: 'M', cells: [[99, 102], [81, 84], [99, 102], [88, 89]] },
    { size: 'L', cells: [[105, 109], [88, 91], [105, 109], [90, 91]] },
    { size: 'XL', cells: [[113, 117], [95, 99], [113, 117], [91, 93]] },
    { size: '2XL', cells: [[122, 127], [104, 109], [122, 127], [93, 95]] },
    { size: '3XL', cells: [[132, 137], [114, 119], [132, 137], [96, 97]] },
  ],
  source: {
    ...CANADA_GOOSE_WOMEN.source,
    url: 'https://www.canadagoose.com/en-ca/products/lodge-hoodie-black-disc-5078mb',
  },
};

/*
 * 아동 두 표는 캐나다구스 공식몰 사이즈 가이드(cm)를 운영자가 저장한 화면이 원본이다
 * (`캐나다구스/KIDS(…)/KIDS SIZE(…).png`). 그 글꼴은 5와 6이 구분되지 않아 같은 표의
 * 인치판(Generations)을 환산해 자리마다 맞춰 읽었다 — 예: 6–7세 엉덩이 25–25¾" = 64–65.
 */
const CANADA_GOOSE_KIDS: SizeChart = {
  kind: 'body',
  title: '아동 (2–7세) — 신체 치수 (cm)',
  columns: ['키', '가슴둘레', '허리둘레', '엉덩이둘레', '다리 안쪽 길이', '소매길이'],
  rows: [
    { size: '2-3', cells: [[89, 97], [52, 53], [53, 55], [53, 56], [36, 40], [45, 47]] },
    { size: '4-5', cells: [[104, 112], [56, 58], [56, 57], [58, 61], [44, 48], [50, 52]] },
    { size: '6-7', cells: [[118, 123], [61, 63], [58, 60], [64, 65], [51, 56], [56, 57]] },
  ],
  notes: [BODY_NOTE, BETWEEN_LARGER],
  source: { label: 'Canada Goose 공식 사이즈 가이드', url: 'https://www.canadagoose.com/en-ca', checked: CHECKED },
};

const CANADA_GOOSE_YOUTH: SizeChart = {
  ...CANADA_GOOSE_KIDS,
  title: '청소년 (6세 이상) — 신체 치수 (cm)',
  columns: ['키', '가슴둘레', '허리둘레', '엉덩이둘레', '소매길이'],
  rows: [
    { size: 'XS (6)', cells: [[118, 123], [61, 63], [58, 60], [64, 65], [56, 57]] },
    { size: 'S (7-8)', cells: [[126, 133], [65, 69], [58, 62], [67, 72], [57, 60]] },
    { size: 'M (10-12)', cells: [[140, 149], [70, 76], [64, 67], [74, 81], [63, 67]] },
    { size: 'L (14-16)', cells: [[155, 163], [78, 85], [71, 76], [81, 91], [70, 74]] },
    { size: 'XL (18)', cells: [[163, 167], [85, 90], [79, 81], [89, 97], [74, 77]] },
  ],
};

// ── Nobis ───────────────────────────────────────────────────────
// eu.nobis.com/pages/size-guide — "measurements of the body, not the garment", 인치
const NOBIS_MEN: SizeChart = {
  kind: 'body',
  title: '남성 — 신체 치수 (cm)',
  columns: ['가슴둘레', '허리둘레', '엉덩이둘레'],
  rows: [
    { size: 'XS', cells: [inch([35, 36]), inch([29, 30]), inch([35, 36])] },
    { size: 'S', cells: [inch([37, 38]), inch([31, 32]), inch([37, 38])] },
    { size: 'M', cells: [inch([39, 40]), inch([33, 34]), inch([39, 40])] },
    { size: 'L', cells: [inch([41, 42]), inch([35, 36]), inch([41, 42])] },
    { size: 'XL', cells: [inch([43, 44]), inch([37, 38]), inch([43, 44])] },
    { size: 'XXL', cells: [inch([45, 46]), inch([39, 40]), inch([45, 46])] },
    { size: '3XL', cells: [inch([47, 48]), inch([41, 42]), inch([47, 48])] },
  ],
  notes: [BODY_NOTE, '공식 표는 인치이며 cm 는 환산 후 반올림한 값입니다.'],
  source: { label: 'Nobis 공식 사이즈 가이드', url: 'https://eu.nobis.com/pages/size-guide', checked: CHECKED },
};

// ── lululemon — 상품 페이지 'Chest Measurements' ────────────────
const lululemonVest = (gender: 'men' | 'women', url: string): SizeChart => ({
  kind: 'body',
  title: '가슴둘레 — 신체 치수 (cm)',
  columns: ['가슴둘레'],
  rows:
    gender === 'men'
      ? [
          { size: 'XS/S', cells: [[88.9, 96.5]] },
          { size: 'M/L', cells: [[99.1, 106.7]] },
          { size: 'XL/XXL', cells: [[109.2, 121.9]] },
        ]
      : [
          { size: 'XXS/XS', cells: [[76.2, 81.3]] },
          { size: 'S/M', cells: [[83.8, 91.4]] },
          { size: 'L/XL', cells: [[94, 106.7]] },
        ],
  notes: [BODY_NOTE],
  source: { label: 'lululemon 공식 상품 페이지', url, checked: CHECKED },
});

// ── lululemon — 여성 Size guide (cm) ──────────────────────────────
// 공식몰 상품 페이지 Size guide 를 운영자가 저장한 화면(2026-12-14). 범주마다 같은 표가 나온다.
//   상의  Polartec 200 Series Fleece Half Zip — Chest
//   하의  Unrestricted Power High-Rise Tight 25" — Waist · Hip
//   브라  Focuser Scoop-Neck Bra Nulu — Band · Under bust
// 공식 표는 숫자(0–20)와 알파벳을 나란히 적는다. 사이즈는 공식몰 표기를 따르므로
// (운영자 결정 2026-12-14) 숫자로 파는 상품은 숫자 행, 알파벳으로 파는 상품은 알파벳 행이다.
// 알파벳 행에서 XL 은 12·14 두 줄이다 — 공식 표가 그렇게 적는다.
// 브라는 숫자↔알파벳 대응이 상의와 다르다(브라 4 = XXS, 상의 4 = XS). 공식 표 그대로다.
const LULU_SOURCE = { label: 'lululemon 공식몰 사이즈 가이드', url: 'https://shop.lululemon.com/en-ca', checked: '2026-12-14' };

type LuluRow = { num: string; alpha: string; cells: Cell[] };
type LuluTable = { title: string; columns: string[]; rows: LuluRow[]; notes: string[] };

const LULU_WOMEN_TOPS: LuluTable = {
  title: '여성 상의 — 신체 치수 (cm)',
  columns: ['가슴둘레'],
  rows: [
    { num: '0', alpha: 'XXXS', cells: [72.4] },
    { num: '2', alpha: 'XXS', cells: [76.2] },
    { num: '4', alpha: 'XS', cells: [[78.7, 81.3]] },
    { num: '6', alpha: 'S', cells: [[83.8, 86.4]] },
    { num: '8', alpha: 'M', cells: [[88.9, 91.4]] },
    { num: '10', alpha: 'L', cells: [[94, 97.8]] },
    { num: '12', alpha: 'XL', cells: [101.6] },
    { num: '14', alpha: 'XL', cells: [106.7] },
    { num: '16', alpha: '1X', cells: [114.3] },
    { num: '18', alpha: '1X', cells: [119.4] },
    { num: '20', alpha: '2X', cells: [[124.5, 129.5]] },
  ],
  notes: [BODY_NOTE],
};

const LULU_WOMEN_BOTTOMS: LuluTable = {
  title: '여성 하의 — 신체 치수 (cm)',
  columns: ['허리둘레', '엉덩이둘레'],
  rows: [
    { num: '0', alpha: 'XXXS', cells: [54.6, 80] },
    { num: '2', alpha: 'XXS', cells: [58.4, 83.8] },
    { num: '4', alpha: 'XS', cells: [[61, 63.5], [86.4, 88.9]] },
    { num: '6', alpha: 'S', cells: [[66, 68.6], [91.4, 94]] },
    { num: '8', alpha: 'M', cells: [[71.1, 73.7], [96.5, 99.1]] },
    { num: '10', alpha: 'L', cells: [[76.2, 80], [101.6, 105.4]] },
    { num: '12', alpha: 'XL', cells: [83.8, 109.2] },
    { num: '14', alpha: 'XL', cells: [88.9, 114.3] },
    { num: '16', alpha: '1X', cells: [99.1, 119.4] },
    { num: '18', alpha: '1X', cells: [104.1, 124.5] },
    { num: '20', alpha: '2X', cells: [109.2, 129.5] },
  ],
  notes: [BODY_NOTE],
};

const LULU_WOMEN_BRA: LuluTable = {
  title: '여성 브라 — 신체 치수 (cm)',
  columns: ['밴드', '밑가슴둘레'],
  rows: [
    { num: '2', alpha: 'XXS', cells: ['28', 63.3] },
    { num: '4', alpha: 'XXS', cells: ['28/30', 65.8] },
    { num: '6', alpha: 'XS', cells: ['30/32', 70.8] },
    { num: '8', alpha: 'S', cells: ['32/34', 74.4] },
    { num: '10', alpha: 'M', cells: ['34/36', 78] },
    { num: '12', alpha: 'L', cells: ['36/38', 83.4] },
    { num: '14', alpha: 'XL', cells: ['38/40', 88.8] },
    { num: '16', alpha: '1X', cells: ['40/42', 94.3] },
  ],
  notes: [BODY_NOTE, '밴드는 미국 브라 밴드 표기(인치)입니다. 밑가슴둘레는 가슴 바로 아래 갈비뼈 둘레입니다.'],
};

/** 상품이 파는 표기(숫자/알파벳)를 행 이름으로 세우고 다른 쪽은 첫 열에 남긴다. */
function luluChart(t: LuluTable, sizes: readonly string[]): SizeChart {
  return dualChart(t, sizes, LULU_SOURCE);
}

/** 숫자·알파벳을 나란히 적는 공식 표 — 룰루레몬, 폴로 여성 */
function dualChart(t: LuluTable, sizes: readonly string[], source: SizeChart['source']): SizeChart {
  const numeric = sizes.some((x) => /^\d+$/.test(x));
  const chart: SizeChart = {
    kind: 'body',
    title: t.title,
    columns: [numeric ? '알파벳 사이즈' : '숫자 사이즈', ...t.columns],
    rows: t.rows.map((r) => ({ size: numeric ? r.num : r.alpha, cells: [numeric ? r.alpha : r.num, ...r.cells] })),
    notes: t.notes,
    source,
  };
  return onlySizes(chart, sizes);
}

// ── Polo Ralph Lauren — 여성 Body Measurements (cm) ────────────────
// ralphlauren.ca 상품 페이지 Size Guide → BODY → Clothing, POLO RALPH LAUREN, CM
// (Leather-Trim Shearling Aviator Jacket 648806 에서 운영자가 저장한 화면, 2026-12-14).
// 알파벳 하나가 숫자 둘에 걸친다(XXS = 000·00 …). 표에 적힌 값 그대로다(18 의 가슴 113.03 포함).
const POLO_WOMEN_BODY: LuluTable = {
  title: '여성 — 신체 치수 (cm)',
  columns: ['가슴둘레', '허리둘레', '엉덩이둘레'],
  rows: [
    { num: '000', alpha: 'XXS', cells: [77.5, 59.7, 85.1] },
    { num: '00', alpha: 'XXS', cells: [80.1, 62.2, 87.6] },
    { num: '0', alpha: 'XS', cells: [82.6, 64.8, 90.2] },
    { num: '2', alpha: 'XS', cells: [85.1, 67.3, 92.7] },
    { num: '4', alpha: 'S', cells: [87.6, 69.9, 95.3] },
    { num: '6', alpha: 'S', cells: [90.2, 72.4, 97.8] },
    { num: '8', alpha: 'M', cells: [92.7, 74.9, 100.3] },
    { num: '10', alpha: 'M', cells: [95.3, 77.5, 102.9] },
    { num: '12', alpha: 'L', cells: [99.1, 81.3, 106.7] },
    { num: '14', alpha: 'L', cells: [102.9, 85.1, 110.5] },
    { num: '16', alpha: 'XL', cells: [108, 90.2, 115.6] },
    { num: '18', alpha: 'XL', cells: [113.03, 95.3, 120.7] },
    { num: '20', alpha: 'XXL', cells: [118.1, 100.3, 125.7] },
    { num: '22', alpha: 'XXL', cells: [123.2, 105.4, 130.8] },
  ],
  notes: [
    BODY_NOTE,
    'Polo Ralph Lauren은 슬림하고 모던한 핏으로 제작됩니다. 여유 있게 착용하시려면 한 사이즈 크게 선택하시기 바랍니다 (브랜드 공식 안내).',
  ],
};
const POLO_WOMEN_SOURCE = {
  label: 'Ralph Lauren 공식몰 사이즈 가이드',
  url: 'https://www.ralphlauren.ca/women-clothing/leather-trim-shearling-aviator-jacket/648806.html',
  checked: '2026-12-14',
};

// ── Alo Yoga — 여성 사이즈 가이드 ──────────────────────────────────
// 공식몰 상품 페이지 Size Guide 의 원본 데이터(Builder.io `size-guide-women`, 국가 South Korea · cm).
// 운영자 승인으로 2026-12-14 1회 받았다. Bottoms 표·Length Guide 는 운영자가 보낸 화면과 칸마다 맞췄다.
// 한국 사이즈·미국 사이즈는 공식 표의 행을 그대로 옮긴 것이다.
const ALO_CHECKED = '2026-12-14';
const ALO_SOURCE = { label: 'Alo Yoga 공식몰 사이즈 가이드', url: 'https://www.aloyoga.com/en-ca', checked: ALO_CHECKED };
const ALO_KR_US = ['한국 사이즈', '미국 사이즈'];

const ALO_WOMEN_TOPS: SizeChart = {
  kind: 'body',
  title: '여성 브라·상의 — 신체 치수 (cm)',
  columns: [...ALO_KR_US, '가슴둘레', '밑가슴둘레', '허리둘레'],
  rows: [
    { size: 'XXS', cells: ['44', '00-0', [76, 81.5], [63.5, 66], [59.5, 62]] },
    { size: 'XS', cells: ['44-55', '2-4', [81.5, 86.5], [68.5, 71], [63.5, 67.5]] },
    { size: 'S', cells: ['55', '4-6', [86.5, 91.5], [71, 73.5], [68.5, 72.5]] },
    { size: 'M', cells: ['66', '8-10', [91.5, 96.5], [76, 80], [73.5, 77.5]] },
    { size: 'L', cells: ['77', '12-14', [96.5, 101.5], [81.5, 85], [78.5, 85]] },
    { size: 'XL', cells: ['88', '16-18', [101.5, 108], [86.5, 91.5], [86.5, 92.5]] },
    { size: 'XXL', cells: ['99', '20-22', [108, 115.5], [91.5, 96.5], [94, 101.5]] },
  ],
  notes: [BODY_NOTE],
  source: ALO_SOURCE,
};

const ALO_WOMEN_JACKETS: SizeChart = {
  kind: 'body',
  title: '여성 재킷·스웨트셔츠 — 신체 치수 (cm)',
  columns: [...ALO_KR_US, '가슴둘레', '밑가슴둘레', '허리둘레'],
  rows: [
    { size: 'XXS', cells: ['44', '00-0', [76, 81.5], [63.5, 66], [59.5, 62]] },
    { size: 'XS', cells: ['44-55', '2-4', [81.5, 86.5], [68.5, 71], [63.5, 67.5]] },
    { size: 'S', cells: ['55', '4-6', [86.5, 91.5], [71, 73.5], [68.5, 72.5]] },
    { size: 'M', cells: ['66', '8-10', [91.5, 96.5], [76, 80], [73.5, 77.5]] },
    { size: 'L', cells: ['77', '12-14', [96.5, 101.5], [81.5, 85], [78.5, 85]] },
    { size: 'XL', cells: ['88', '16-18', [101.5, 108], [86.5, 91.5], [86.5, 92.5]] },
    { size: 'XXL', cells: ['99', '20-22', [108, 115.5], [91.5, 96.5], [94, 101.5]] },
  ],
  notes: [BODY_NOTE],
  source: ALO_SOURCE,
};

const ALO_WOMEN_BOTTOMS: SizeChart = {
  kind: 'body',
  title: '여성 하의 — 신체 치수 (cm)',
  columns: [...ALO_KR_US, '허리둘레', '엉덩이둘레'],
  rows: [
    { size: 'XXS', cells: ['44', '0-00', [59.5, 62], [84, 86.5]] },
    { size: 'XS', cells: ['44-55', '2-4', [63.5, 67.5], [87.5, 91.5]] },
    { size: 'S', cells: ['55', '4-6', [68.5, 72.5], [92.5, 96.5]] },
    { size: 'M', cells: ['66', '8-10', [73.5, 77.5], [98, 101.5]] },
    { size: 'L', cells: ['77', '12-14', [78.5, 85], [103, 108]] },
    { size: 'XL', cells: ['88', '16-18', [86.5, 92.5], [109, 115.5]] },
    { size: 'XXL', cells: ['99', '20-22', [94, 101.5], [117, 124.5]] },
  ],
  notes: [BODY_NOTE],
  source: ALO_SOURCE,
};

/** 밑가슴 밴드(미국 / 한국) × 컵 → 알로 사이즈. 한국 밴드가 없는 칸은 공식 표에도 없다. */
const ALO_WOMEN_BRA: SizeChart = {
  kind: 'body',
  title: '브라 사이즈 환산 — 밴드 × 컵',
  rowHeader: '컵',
  columns: ['밴드 28', '밴드 30', '밴드 32 / 70', '밴드 34 / 75', '밴드 36 / 80', '밴드 38 / 85', '밴드 40 / 90'],
  rows: [
    { size: 'A컵', cells: ['XS', 'XS', 'XS/S', 'S/M', 'M', 'L', 'XL'] },
    { size: 'B컵', cells: ['XS', 'XS', 'XS/S', 'S/M', 'M/L', 'L/XL', 'XL/2XL'] },
    { size: 'C컵', cells: ['S', 'S', 'S/M', 'M/L', 'L', 'XL', 'XL/2XL'] },
    { size: 'D컵', cells: ['S', 'S', 'S/M', 'M/L', 'L', 'XL', 'XL/2XL'] },
  ],
  notes: ['평소 착용하는 브라 사이즈(밑가슴 밴드와 컵)로 알로 사이즈를 찾는 표입니다.', '표 상단은 미국 밴드 / 한국 밴드 기준이며, 28·30은 한국 표기가 없습니다.', '두 사이즈가 함께 표기된 칸은 두 사이즈 모두 착용 가능합니다.'],
  source: ALO_SOURCE,
};

/** 같은 상품도 길이(FULL · 7/8 · CAPRI)마다 별도 상품이다. 이 표는 길이별 안쪽 기장이다. */
const ALO_LENGTH: SizeChart = {
  kind: 'garment',
  title: '길이 가이드 — 안쪽 기장 (cm)',
  rowHeader: '길이',
  columns: ['안쪽 기장', '떨어지는 위치'],
  rows: [
    { size: 'FULL', cells: [[71, 73.5], '발목 아래'] },
    { size: '7/8', cells: [[61, 63.5], '발목 위'] },
    { size: 'CAPRI', cells: [[53.5, 54.5], '종아리 아래쪽'] },
  ],
  notes: ['기장에 따라 별도 상품으로 구분되므로 상품명의 기장 표기(예: 7/8)를 확인해 주시기 바랍니다.'],
  source: ALO_SOURCE,
};

// ── Polo Ralph Lauren — 남성 의류 신체 치수 ─────────────────────
// ralphlauren.ca 상품 페이지 Size Chart → Body Measurements → Clothing, CM
// (Cable-Knit Cotton Polo Sweater 에서 운영자가 저장한 화면, 2026-12-14).
// 공식 표가 소수 둘째 자리까지 cm 로 주므로 그대로 적는다 (인치 환산값이다).
// 드레스 셔츠·수트·스포츠 코트·하의는 이 표가 아니다 — 지금 카탈로그에는 없다.
// ralphlauren.ca 아동 상품(Cable-Knit Cotton Sweater, Boys 8-20/Girls 7-16) Size Guide → BODY → Clothing, CM
// 유아(2T–7)와 주니어(S–XL) 두 표. 주니어는 남아·여아의 숫자 사이즈가 서로 다르다.
const POLO_KIDS_SOURCE = { label: 'Ralph Lauren 공식몰 사이즈 가이드', url: 'https://www.ralphlauren.ca/', checked: '2026-12-14' };
const POLO_KIDS_NOTES = [
  BODY_NOTE,
  '공용(유니섹스) 상품은 남아 사이즈 기준입니다. 평소 폴로 여아 사이즈를 착용한다면 한 사이즈 작게 선택하시길 권장합니다 (브랜드 공식 안내).',
  '모든 치수는 근사치입니다.',
];
const POLO_KIDS_COLUMNS = ['남아', '여아', '키', '몸무게 (kg)', '허리둘레'];

const POLO_KIDS_LITTLE: SizeChart = {
  kind: 'body',
  title: '아동 (남아 1.5–6세 · 여아 1.5–6.5세) — 신체 치수 (cm)',
  rowHeader: '공용',
  columns: POLO_KIDS_COLUMNS,
  rows: [
    { size: '2T', cells: ['2T', '2T', [88, 93], [13, 14], 50] },
    { size: '3T', cells: ['3T', '3T', [94, 100], [14, 16], 51] },
    { size: '4', cells: ['4', '4', [102, 108], [16, 18], 52] },
    { size: '5', cells: ['5', '5', [109, 116], [18, 20], 53] },
    { size: '6', cells: ['6', '6', [117, 123], [20, 22], 55] },
    { size: '7', cells: ['7', '6X', [124, 134], [22, 25], 56] },
  ],
  notes: POLO_KIDS_NOTES,
  source: POLO_KIDS_SOURCE,
};

const POLO_KIDS_BIG: SizeChart = {
  kind: 'body',
  title: '주니어 (남아 6–14세 · 여아 7–14세) — 신체 치수 (cm)',
  rowHeader: '공용',
  columns: POLO_KIDS_COLUMNS,
  rows: [
    { size: 'S (8)', cells: ['S (8)', 'M (8/10)', [136, 138], [25, 28], 58] },
    { size: 'M (10/12)', cells: ['M (10/12)', 'L (12/14)', [140, 149], [28, 39], [61, 64]] },
    { size: 'L (14/16)', cells: ['L (14/16)', 'XL (16)', [150, 161], [40, 52], [66, 69]] },
    { size: 'XL (18/20)', cells: ['XL (18/20)', '-', [163, 174], [52, 62], [71, 74]] },
  ],
  notes: POLO_KIDS_NOTES,
  source: POLO_KIDS_SOURCE,
};

// 같은 출처, 베이비 상품(Polo Bear Cable Cotton Full-Zip Sweater, Baby Boy) → Baby Size Guide · Apparel
const POLO_BABY: SizeChart = {
  kind: 'body',
  title: '베이비 — 신체 치수 (cm)',
  columns: ['키', '몸무게 (kg)', '허리둘레'],
  rows: [
    { size: 'Preemie', cells: ['46 이하', '2.7 이하', 40] },
    { size: 'Newborn', cells: [[46, 53], [2.7, 4], 41] },
    { size: '3M', cells: [[53, 60], [4, 6], 43] },
    { size: '6M', cells: [[62, 68], [6, 8], 44] },
    { size: '9M', cells: [[70, 74], [9, 10], 46] },
    { size: '12M', cells: [[75, 79], [10, 11], 47] },
    { size: '18M', cells: [[80, 83], [11, 12], 48] },
    { size: '24M', cells: [[85, 90], [12, 13], 50] },
    { size: 'One Size (9M-24M)', cells: [[70, 90], [9, 13], [46, 50]] },
  ],
  notes: [
    BODY_NOTE,
    '폴로 베이비 제품은 다소 작게 나오는 편입니다. 사이즈가 고민되시면 한 사이즈 크게 선택하시기 바랍니다 (브랜드 공식 안내).',
    '영아용(NB–24M)은 둥근 아기 체형에, 유아용(2T–5)은 활동량이 많아진 날씬한 체형에 맞춰 제작됩니다.',
    '표기 사이즈는 실제 나이와 다를 수 있으며, 두 사이즈 사이에 해당하면 큰 사이즈를 권장합니다.',
    '모든 치수는 근사치입니다.',
  ],
  source: POLO_KIDS_SOURCE,
};

/** 상품 사이즈로 유아·주니어 표를 고른다. 어느 쪽인지 모르면 둘 다. */
function poloKidsCharts(sizes: readonly string[]): SizeChart[] {
  const s = sizes.map((x) => x.trim().toUpperCase());
  if (s.some((x) => /^(PREEMIE|NEWBORN|NB|\d{1,2}M)$|^ONE SIZE \(9M/.test(x))) return [onlySizes(POLO_BABY, sizes)];
  const little = s.some((x) => /^(2T|3T|4|5|6|6X|7)$/.test(x));
  const big = s.some((x) => /^(S|M|L|XL)\b|^(8|10|12|14|16|18|20)\b/.test(x));
  const out: SizeChart[] = [];
  if (little || !big) out.push(onlySizes(POLO_KIDS_LITTLE, sizes));
  if (big || !little) out.push(POLO_KIDS_BIG);
  return out;
}

const POLO_MEN_BODY: SizeChart = {
  kind: 'body',
  title: '남성 의류 — 신체 치수 (cm)',
  columns: ['가슴둘레', '목둘레', '소매길이', '허리둘레'],
  rows: [
    { size: 'XXS', cells: [[71.12, 78.74], [30.48, 31.75], [76.2, 78.74], [55.88, 63.5]] },
    { size: 'XS', cells: [[78.7, 86.4], [33, 34.29], [78.74, 81.28], [63.5, 71.12]] },
    { size: 'S', cells: [[88.9, 94], [35.6, 36.8], [81.3, 83.8], [71.12, 78.74]] },
    { size: 'M', cells: [[96.5, 101.6], [38.1, 39.4], [86.4, 88.9], [78.7, 86.4]] },
    { size: 'L', cells: [[106.7, 114.3], [40.6, 41.9], [88.9, 91.4], [88.9, 96.5]] },
    { size: 'XL', cells: [[116.8, 121.9], [43.2, 44.5], [91.4, 94], [101.6, 106.7]] },
    { size: 'XXL', cells: [[124.5, 132.1], [45.7, 47], [94, 96.5], [109.2, 114.3]] },
  ],
  notes: [BODY_NOTE, '드레스 셔츠·수트·스포츠 코트·하의는 별도 표를 따릅니다.', '모든 치수는 근사값입니다 (브랜드 공식 안내).'],
  source: {
    label: 'Ralph Lauren 공식 사이즈 차트',
    url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-polo-sweater-/650001.html',
    checked: '2026-12-14',
  },
};

// ── Polo Ralph Lauren — 상품 페이지 'Size medium has …' (인치, 옷 실측) ──
type PoloFit = { url: string; length: number; shoulder?: number; chest?: number; sleeve: number; model: string; fit?: string };
const POLO: Record<string, PoloFit> = {
  'polo-cable-knit-cotton-cardigan-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-cardigan/100066198.html', length: 26.75, shoulder: 16.75, chest: 41, sleeve: 25.5, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴 둘레에 여유가 있는 모던한 실루엣' },
  'polo-cable-knit-cotton-full-zip-sweater-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-full-zip-sweater/634135.html', length: 26.75, shoulder: 17.5, chest: 41.5, sleeve: 25.5, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴 둘레에 여유가 있는 모던한 실루엣' },
  'polo-cable-knit-cotton-polo-sweater-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-polo-sweater-/650001.html', length: 26.75, shoulder: 16, chest: 40, sleeve: 0, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴 둘레에 여유가 있는 모던한 실루엣' },
  'polo-cable-knit-wool-cashmere-cardigan-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-cardigan/100103776.html', length: 27, shoulder: 17.5, chest: 42.5, sleeve: 25.5, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴 둘레에 여유가 있는 모던한 실루엣' },
  'polo-cable-knit-wool-cashmere-sweater-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-sweater/100066187.html', length: 26.5, shoulder: 16.75, chest: 41.5, sleeve: 25.75, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴 둘레에 여유가 있는 모던한 실루엣' },
  'polo-cable-knit-wool-cashmere-sweater2-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-sweater/625239.html', length: 26.75, shoulder: 18, chest: 41.5, sleeve: 25.25, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴 둘레에 여유가 있는 모던한 실루엣' },
  'polo-cable-knit-cotton-crewneck-cardigan-women': { url: 'https://www.ralphlauren.ca/women-clothing-sweaters/cable-knit-cotton-crewneck-cardigan/638619.html', length: 22.25, sleeve: 24.5, model: '키 178cm 모델이 S 착용' },
  'polo-cable-knit-cotton-crewneck-sweater-women': { url: 'https://www.ralphlauren.ca/women-clothing-sweaters/cable-knit-cotton-crewneck-sweater/638616.html', length: 22.75, sleeve: 24.75, model: '키 178cm 모델이 S 착용' },
  'polo-cable-knit-cotton-quarter-zip-sweater-women': { url: 'https://www.ralphlauren.ca/women-clothing-sweaters/cable-knit-cotton-quarter-zip-sweater/100040971.html', length: 21.25, sleeve: 20, model: '키 178cm 모델이 S 착용' },
  'polo-cable-knit-wool-cashmere-polo-sweater-women': { url: 'https://www.ralphlauren.ca/women-clothing-sweaters/cable-knit-wool-cashmere-polo-sweater/100058394.html', length: 22.75, sleeve: 24.75, model: '키 178cm 모델이 S 착용' },
  'polo-cable-knit-wool-cashmere-sweater-women': { url: 'https://www.ralphlauren.ca/women-clothing-sweaters/cable-knit-wool-cashmere-sweater/648895.html', length: 23.5, sleeve: 23, model: '키 178cm 모델이 S 착용' },
};

function poloChart(p: CatalogProduct, f: PoloFit): SizeChart {
  const cols: [string, number | undefined][] = [
    ['총장', f.length],
    ['어깨너비', f.shoulder],
    ['가슴둘레', f.chest],
    ['소매길이', f.sleeve || undefined], // 반팔은 공식 표기에 소매길이가 없다
  ];
  const shown = cols.filter((c): c is [string, number] => c[1] !== undefined);
  return {
    kind: 'garment',
    title: 'M 사이즈 실측 (cm)',
    columns: shown.map(([label]) => label),
    rows: [{ size: 'M', cells: shown.map(([, v]) => inch(v)) }],
    notes: [
      'M 사이즈 제품 1벌 기준 실측값이며, 사이즈별로 단계에 따라 차이가 있습니다.',
      ...(f.fit ? [f.fit] : []),
      f.model,
      '공식 표기는 인치이며 cm 는 환산 후 반올림한 값입니다.',
    ],
    source: { label: 'Ralph Lauren 공식 상품 페이지', url: f.url || p.officialUrl || 'https://www.ralphlauren.ca', checked: CHECKED },
  };
}

/**
 * 이 상품에 보여 줄 사이즈표들. 공식 출처가 없으면 빈 배열 — 섹션을 만들지 않는다.
 * 신체 치수 표(이 몸이면 이 사이즈)가 먼저, 옷 실측(한 벌을 잰 값)이 다음이다.
 */
export function sizeChartsFor(p: CatalogProduct): SizeChart[] {
  const apparel = p.category === 'outerwear' || p.category === 'top';

  if (p.brandSlug === 'arcteryx' && apparel) {
    if (p.gender === 'men') return [onlySizes(ARCTERYX_MEN, p.sizes)];
    if (p.gender === 'women') return [onlySizes(ARCTERYX_WOMEN, p.sizes)];
  }
  if (p.brandSlug === 'canada-goose') {
    if (p.gender === 'women') return [onlySizes(CANADA_GOOSE_WOMEN, p.sizes)];
    if (p.gender === 'kids') return [p.sizes.includes('2-3') ? CANADA_GOOSE_KIDS : CANADA_GOOSE_YOUTH];
    if (p.gender === 'men') return [onlySizes(CANADA_GOOSE_MEN, p.sizes)];
    return [];
  }
  if (p.brandSlug === 'nobis' && p.gender === 'men') return [onlySizes(NOBIS_MEN, p.sizes)];
  if (p.brandSlug === 'lululemon' && /trail-running-vest/.test(p.slug) && p.officialUrl) {
    if (p.gender === 'men' || p.gender === 'women') return [lululemonVest(p.gender, p.officialUrl)];
  }
  if (p.brandSlug === 'lululemon' && p.gender === 'women' && p.category !== 'accessory') {
    // 카탈로그 분류가 어긋난 상품이 있어(조거가 top, 하프집이 bottom) 이름으로 가른다.
    if (/(^|-)bra(lette)?(-|$)/.test(p.slug)) return [luluChart(LULU_WOMEN_BRA, p.sizes)];
    const upper = /half-zip|hoodie|jacket|tank-top|windbreaker/.test(p.slug);
    if (!upper && /(^|-)(tight|pant|short|jogger|trouser|sweatpant)(-|$)/.test(p.slug)) {
      return [luluChart(LULU_WOMEN_BOTTOMS, p.sizes)];
    }
    return [luluChart(LULU_WOMEN_TOPS, p.sizes)];
  }
  if (p.brandSlug === 'alo' && p.gender === 'women') {
    if (p.category === 'bottom') return [onlySizes(ALO_WOMEN_BOTTOMS, p.sizes), ALO_LENGTH];
    if (/(^|-)bra(-|$)/.test(p.slug)) return [onlySizes(ALO_WOMEN_TOPS, p.sizes), ALO_WOMEN_BRA];
    if (p.category === 'outerwear' || /hoodie|pullover|sweatshirt|zip|coverup/.test(p.slug)) {
      return [onlySizes(ALO_WOMEN_JACKETS, p.sizes)];
    }
    if (apparel) return [onlySizes(ALO_WOMEN_TOPS, p.sizes)];
  }
  if (p.brandSlug === 'polo') {
    const charts: SizeChart[] = [];
    if (p.gender === 'men' && apparel) charts.push(onlySizes(POLO_MEN_BODY, p.sizes));
    if (p.gender === 'women' && apparel) charts.push(dualChart(POLO_WOMEN_BODY, p.sizes, POLO_WOMEN_SOURCE));
    if (p.gender === 'kids' && apparel) charts.push(...poloKidsCharts(p.sizes));
    const polo = POLO[p.slug];
    if (polo) charts.push(poloChart(p, polo));
    return charts;
  }
  return [];
}

/** 첫 번째 표 (없으면 null). */
export function sizeChartFor(p: CatalogProduct): SizeChart | null {
  return sizeChartsFor(p)[0] ?? null;
}

/**
 * 우리가 파는 사이즈 행만 남긴다. 하나도 안 겹치면 표를 통째로 보인다 —
 * 표기가 달라 못 맞춘 것이지 표가 틀린 게 아니다.
 */
function onlySizes(chart: SizeChart, sizes: readonly string[]): SizeChart {
  const norm = (x: string) => x.toUpperCase().replace(/^3XL$/, 'XXXL').replace(/^2XL$/, 'XXL').replace(/^2XS$/, 'XXS');
  const want = new Set(sizes.map(norm));
  const rows = chart.rows.filter((r) => want.has(norm(r.size)));
  return rows.length > 0 ? { ...chart, rows } : chart;
}
