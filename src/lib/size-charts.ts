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
type Cell = number | [number, number] | { in: number | [number, number] };

export type SizeChart = {
  kind: 'body' | 'garment';
  /** 표 위 한 줄 — 무엇을 잰 표인지 */
  title: string;
  columns: string[];
  rows: { size: string; cells: Cell[] }[];
  notes: string[];
  source: { label: string; url: string; checked: string };
};

const inch = (v: number | [number, number]): Cell => ({ in: v });

/** 칸 → 화면 문자열. cm 정수로 반올림한다. 범위는 `81–84`. */
export function formatCell(c: Cell): string {
  const cm = (n: number) => Math.round(n * 2.54);
  if (typeof c === 'number') return String(c);
  if (Array.isArray(c)) return `${c[0]}–${c[1]}`;
  const v = c.in;
  return Array.isArray(v) ? `${cm(v[0])}–${cm(v[1])}` : String(cm(v));
}

const BETWEEN_LARGER = '두 사이즈 사이라면 큰 쪽을 권합니다 (브랜드 공식 안내).';
const BODY_NOTE = '옷의 실측이 아니라 입는 사람의 신체 치수입니다.';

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
    '두 사이즈 사이라면 여유 있게 입으실 때는 큰 쪽, 몸에 맞게 입으실 때는 작은 쪽을 고르십시오 (브랜드 공식 안내).',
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
    '브랜드 공식몰이 이 표를 "이전 핏 기준"으로 표기합니다. 최근 출시 상품은 핏이 다를 수 있습니다.',
  ],
  source: { ...ARCTERYX_MEN.source, url: 'https://arcteryx.com/ca/en/help/sizing/womens/tops' },
};

// ── Canada Goose ────────────────────────────────────────────────
// 성인 여성 표준: Canada Goose Generations(공식 리세일) 사이즈 가이드 — 인치 표기.
// 성인 남성 표준은 공식 출처의 전체 표를 아직 확보하지 못했다 → 싣지 않는다.
const CANADA_GOOSE_WOMEN: SizeChart = {
  kind: 'body',
  title: '여성 표준 핏 — 신체 치수 (cm)',
  columns: ['가슴둘레', '허리둘레', '엉덩이둘레', '소매길이'],
  rows: [
    { size: 'XS', cells: [inch([32, 33]), inch([26, 27]), inch([36, 37]), inch([29.5, 30.5])] },
    { size: 'S', cells: [inch([34, 35]), inch([28, 29]), inch([38, 39]), inch([30, 31])] },
    { size: 'M', cells: [inch([36, 37]), inch([30, 31]), inch([40, 41]), inch([30.5, 31.5])] },
    { size: 'L', cells: [inch([38, 40]), inch([32, 34]), inch([42, 44]), inch([31, 32])] },
    { size: 'XL', cells: [inch([41, 43]), inch([35, 37]), inch([45, 47]), inch([31.5, 32.5])] },
  ],
  notes: [BODY_NOTE, '공식 표는 인치이며 cm 는 환산 후 반올림한 값입니다.', BETWEEN_LARGER],
  source: { label: 'Canada Goose 공식 사이즈 가이드', url: 'https://generations.canadagoose.com/pages/size-guide', checked: CHECKED },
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

// ── Polo Ralph Lauren — 상품 페이지 'Size medium has …' (인치, 옷 실측) ──
type PoloFit = { url: string; length: number; shoulder?: number; chest?: number; sleeve: number; model: string; fit?: string };
const POLO: Record<string, PoloFit> = {
  'polo-cable-knit-cotton-cardigan-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-cardigan/100066198.html', length: 26.75, shoulder: 16.75, chest: 41, sleeve: 25.5, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴이 넉넉한 현대적 실루엣' },
  'polo-cable-knit-cotton-full-zip-sweater-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-full-zip-sweater/634135.html', length: 26.75, shoulder: 17.5, chest: 41.5, sleeve: 25.5, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴이 넉넉한 현대적 실루엣' },
  'polo-cable-knit-cotton-polo-sweater-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-polo-sweater-/650001.html', length: 26.75, shoulder: 16, chest: 40, sleeve: 0, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴이 넉넉한 현대적 실루엣' },
  'polo-cable-knit-wool-cashmere-cardigan-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-cardigan/100103776.html', length: 27, shoulder: 17.5, chest: 42.5, sleeve: 25.5, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴이 넉넉한 현대적 실루엣' },
  'polo-cable-knit-wool-cashmere-sweater-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-sweater/100066187.html', length: 26.5, shoulder: 16.75, chest: 41.5, sleeve: 25.75, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴이 넉넉한 현대적 실루엣' },
  'polo-cable-knit-wool-cashmere-sweater2-men': { url: 'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-wool-cashmere-sweater/625239.html', length: 26.75, shoulder: 18, chest: 41.5, sleeve: 25.25, model: '키 185cm 모델이 M 착용', fit: '레귤러 핏 — 가슴이 넉넉한 현대적 실루엣' },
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
      '옷 한 벌을 잰 값입니다. 다른 사이즈는 한 단계마다 조금씩 달라집니다.',
      ...(f.fit ? [f.fit] : []),
      f.model,
      '공식 표기는 인치이며 cm 는 환산 후 반올림한 값입니다.',
    ],
    source: { label: 'Ralph Lauren 공식 상품 페이지', url: f.url || p.officialUrl || 'https://www.ralphlauren.ca', checked: CHECKED },
  };
}

/** 이 상품에 보여 줄 사이즈표. 공식 출처가 없으면 null — 섹션을 만들지 않는다. */
export function sizeChartFor(p: CatalogProduct): SizeChart | null {
  const apparel = p.category === 'outerwear' || p.category === 'top';

  if (p.brandSlug === 'arcteryx' && apparel) {
    if (p.gender === 'men') return onlySizes(ARCTERYX_MEN, p.sizes);
    if (p.gender === 'women') return onlySizes(ARCTERYX_WOMEN, p.sizes);
  }
  if (p.brandSlug === 'canada-goose') {
    if (p.gender === 'women') return onlySizes(CANADA_GOOSE_WOMEN, p.sizes);
    if (p.gender === 'kids') return p.sizes.includes('2-3') ? CANADA_GOOSE_KIDS : CANADA_GOOSE_YOUTH;
    return null; // 남성 표준 — 공식 표 미확보
  }
  if (p.brandSlug === 'nobis' && p.gender === 'men') return onlySizes(NOBIS_MEN, p.sizes);
  if (p.brandSlug === 'lululemon' && /trail-running-vest/.test(p.slug) && p.officialUrl) {
    if (p.gender === 'men' || p.gender === 'women') return lululemonVest(p.gender, p.officialUrl);
  }
  const polo = POLO[p.slug];
  if (polo) return poloChart(p, polo);
  return null;
}

/**
 * 우리가 파는 사이즈 행만 남긴다. 하나도 안 겹치면 표를 통째로 보인다 —
 * 표기가 달라 못 맞춘 것이지 표가 틀린 게 아니다.
 */
function onlySizes(chart: SizeChart, sizes: readonly string[]): SizeChart {
  const want = new Set(sizes.map((s) => s.toUpperCase().replace(/^3XL$/, 'XXXL').replace(/^2XL$/, 'XXL')));
  const rows = chart.rows.filter((r) => want.has(r.size.toUpperCase().replace(/^3XL$/, 'XXXL').replace(/^2XL$/, 'XXL')));
  return rows.length > 0 ? { ...chart, rows } : chart;
}
