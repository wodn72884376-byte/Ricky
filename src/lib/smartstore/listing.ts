/**
 * 스마트스토어 일괄등록 엑셀의 순수 계산 — 카테고리·상품명·옵션·판매가.
 * 파일을 만드는 쪽은 scripts/smartstore-excel.mjs 다. 네이버 규칙은 양식(ExcelSaveTemplate)의 작성 가이드에서 옮겼다.
 */

export type ListingProduct = { slug: string; name: string; brandSlug?: string | null; gender?: string | null; category?: string | null };

/**
 * 네이버 카테고리 — 상품 이름으로 고른다. 우리 category 값만으로는 모자라다
 * (아크테릭스 Hoody 는 top 이지만 실제로는 재킷·패딩이고, 몇몇 상품은 분류가 잘못 들어가 있다).
 * 코드는 스마트스토어 「카테고리 찾기」 엑셀(category_20261220.xls)에서 옮겼다. 위에서부터 먼저 맞는 규칙이 이긴다.
 */
const CAT = {
  men: {
    vest: '50021759', padding: '50021739', jacket: '50021640', hoodzip: '50021620',
    cardigan: '50021599', knit: '50021579', shirt: '50000833', tee: '50000830', pants: '50000836',
  },
  women: {
    vest: '50021441', padding: '50021321', jacket: '50021360', hoodzip: '50021399',
    cardigan: '50021319', knit: '50021299', shirt: '50000804', tee: '50000803', pants: '50000810',
  },
  kids: {
    vest: '50000270', padding: '50000419', jacket: '50000418', coat: '50000420',
    cardigan: '50000410', knit: '50000409', set: '50000271', tee: '50000535',
  },
  legging: '50000812',
  yogaTop: '50003171',
  bag: { backpack: '50000651', womenBackpack: '50000644', cross: '50000641', tote: '50000640', shoulder: '50000639' },
  hairPin: '50000561',
} as const;

export function categoryFor(p: ListingProduct): string {
  const n = p.name;
  const brand = p.brandSlug;
  const has = (re: RegExp) => re.test(n);
  if (has(/claw|hair clip/i)) return CAT.hairPin;
  if (p.category === 'bag') {
    if (has(/backpack|brief pack/i)) return p.gender === 'women' ? CAT.bag.womenBackpack : CAT.bag.backpack;
    if (has(/crossbody/i)) return CAT.bag.cross;
    if (has(/carryall/i)) return CAT.bag.tote;
    return CAT.bag.shoulder;
  }
  if (p.gender === 'kids') {
    const c = CAT.kids;
    if (has(/& skirt/i)) return c.set;
    if (has(/cardigan/i)) return c.cardigan;
    if (has(/sweater vest/i)) return c.knit;
    if (has(/vest/i)) return c.vest;
    if (has(/toggle coat/i)) return c.coat;
    if (has(/parka|down|puffer|quilted|packable/i) || brand === 'canada-goose') return c.padding;
    if (has(/jacket|full-zip hoodie/i)) return c.jacket;
    if (has(/sweatshirt/i)) return c.tee;
    return c.knit;
  }
  const c = p.gender === 'men' ? CAT.men : CAT.women;
  if (p.gender !== 'men') {
    if (has(/\bbra\b|bralette|tank top/i)) return CAT.yogaTop;
    // 'Hold Tight Hooded Half Zip' 같은 이름이 있어서 'tight' 뒤에 길이 숫자나 with 가 올 때만 타이츠다
    if (has(/legging|\btight(\s+\d|\s+with)/i)) return CAT.legging;
  }
  // 'Short-Sleeve' · 'Short Parka' 의 short 는 반바지가 아니다
  if (has(/\b(pant|pants|jogger|sweatpant|trouser|short(?![- ]sleeve))\b/i) && !has(/parka|jacket/i)) return c.pants;
  if (has(/sweater vest/i)) return c.knit;
  if (has(/\bvest\b/i)) return c.vest;
  // Thorium 은 이름에 down 이 없지만 750 필 다운 재킷이다 (공식몰 소재 표기)
  if (has(/parka|puffer|down|insulated|\bpuff\b|\batom\b|clarkia|thorium/i)) return c.padding;
  if (brand === 'canada-goose' && p.category === 'outerwear' && !has(/fleece|knit/i)) return c.padding;
  if (has(/cardigan/i)) return c.cardigan;
  if (has(/sweater|knit|pullover|henley|crew\b/i) && !has(/hoodie/i)) return has(/corduroy polo shirt/i) ? c.tee : c.knit;
  if (has(/oxford shirt/i)) return c.shirt;
  if (brand === 'arcteryx' && has(/hoody/i)) return c.jacket;
  if (has(/full[- ]zip.*(hoodie|jacket)|zip up/i) && p.category !== 'outerwear') return c.hoodzip;
  if (p.category === 'outerwear' || has(/jacket|windbreaker|coat|bomber/i)) return c.jacket;
  return c.tee;
}

/** 엑셀 칸 구분자(콤마·줄바꿈)와 네이버 금지 문자를 뺀다. 상표 기호와 긴 줄표는 거부될 수 있어 함께 정리한다 */
export function cleanText(s: unknown): string {
  return String(s ?? '')
    .replace(/[™®©]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[\\*?"<>,\r\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 색상명에 남은 영문 단어를 발음으로 적는다 ('California 블루' → '캘리포니아 블루').
 * 카탈로그 색상명은 사전에 없는 단어를 영문으로 남긴다. 등급·약칭(II, RL)은 사전에 없으므로 그대로 둔다.
 */
export function colourLabel(colour: string, words: Readonly<Record<string, string>>): string {
  return (words[colour] ?? colour.replace(/[A-Za-z]+/g, (w) => words[w] ?? w)).replace(/\s*\/\s*/g, '/');
}

/** 단어 단위로 max 자 안에 맞춘다 */
export function fitWords(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1).replace(/\s+\S*$/, '');
  return cut.length <= max ? cut : s.slice(0, max);
}

/** 고객이 읽는 대상 표기. 폴로 아동은 같은 이름의 상품이 남아·여아·베이비로 나뉘어 있다 */
export function audienceLabel(p: ListingProduct): string {
  if (p.gender === 'kids') {
    if (/-kids-boys$/.test(p.slug)) return '남아';
    if (/-kids-girls$/.test(p.slug)) return '여아';
    if (/-kids-baby$/.test(p.slug)) return '베이비';
    return '아동';
  }
  return { men: '남성', women: '여성', unisex: '남녀공용' }[p.gender ?? ''] ?? '';
}

/** 상품명 100자. 넘치면 영문 원명부터 줄인다 — 한글 이름과 대상(여성·남성)은 잘리지 않는다 */
export function listingName(brandKo: string, nameKo: string, nameEn: string, audience: string, max = 100): string {
  const head = cleanText(`${brandKo} ${nameKo}`);
  const tail = cleanText(audience);
  const room = max - head.length - tail.length - 2;
  const en = room > 0 ? fitWords(cleanText(nameEn), room) : '';
  return fitWords([head, en, tail].filter(Boolean).join(' '), max);
}

export type ListingOption = {
  sku: string;
  /** 고객이 고르는 문구이자 주문 엑셀을 SKU 로 되돌리는 열쇠 */
  label: string;
  priceKrw: number;
  purchasable: boolean;
  /** 마지막으로 성공한 공식몰 확인 (ISO) */
  checkedAt: string | null;
};

/** 'L' 처럼 옛 표기로 남은 사이즈를 카탈로그 표기('L (14-16)')로 바꾼다 */
export function catalogSize(size: string, sizes: readonly string[]): string {
  if (sizes.includes(size)) return size;
  const hit = sizes.filter((s) => s.startsWith(`${size} (`));
  return hit.length === 1 ? hit[0] : size;
}

/** 같은 문구의 옵션은 하나만 남긴다 — 살 수 있는 것, 그다음 최근에 확인된 것 */
export function dedupeOptions(options: readonly ListingOption[]): ListingOption[] {
  const best = new Map<string, ListingOption>();
  for (const o of options) {
    const prev = best.get(o.label);
    const wins =
      !prev ||
      (o.purchasable !== prev.purchasable ? o.purchasable : (o.checkedAt ?? '') > (prev.checkedAt ?? ''));
    if (wins) best.set(o.label, o);
  }
  // Map 은 처음 넣은 순서를 지키므로 색상·사이즈 순서가 유지된다
  return [...best.values()];
}

/**
 * 판매가와 옵션가.
 * 네이버 규칙: 옵션가는 판매가의 -50%~+50%, 옵션가 0원이면서 재고가 있는 옵션이 하나 이상.
 * 그래서 판매가는 살 수 있는 옵션의 값 중 가장 낮은 것이고, 살 수 없는 옵션이 범위를 벗어나면 그 옵션을 뺀다.
 * 살 수 있는 옵션끼리 범위를 벗어나면 null — 상품을 나눠야 한다.
 */
export function priceOptions(
  options: readonly ListingOption[],
): { base: number; options: ListingOption[]; dropped: ListingOption[] } | null {
  const sellable = options.filter((o) => o.purchasable).map((o) => o.priceKrw);
  if (!sellable.length) return null;
  const lo = Math.min(...sellable);
  const hi = Math.max(...sellable);
  const base = [...new Set(sellable)].sort((a, b) => a - b).find((x) => x * 1.5 >= hi && x * 0.5 <= lo);
  if (base === undefined) return null;
  const inRange = (o: ListingOption) => Math.abs(o.priceKrw - base) <= base * 0.5;
  return { base, options: options.filter(inRange), dropped: options.filter((o) => !inRange(o)) };
}
