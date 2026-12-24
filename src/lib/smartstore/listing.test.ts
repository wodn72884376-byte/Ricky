import { describe, expect, it } from 'vitest';

import { audienceLabel, catalogSize, categoryFor, cleanText, colourLabel, dedupeOptions, listingName, priceOptions, type ListingOption } from './listing';

const opt = (label: string, priceKrw: number, purchasable = true, checkedAt = '2026-12-24'): ListingOption => ({
  sku: `${label}-${priceKrw}`, label, priceKrw, purchasable, checkedAt,
});

describe('categoryFor', () => {
  const women = (name: string, brandSlug = 'polo', category = 'top') =>
    categoryFor({ slug: 'x', name, brandSlug, gender: 'women', category });
  it('반팔(Short-Sleeve)은 바지가 아니다', () => {
    expect(women('Mini-Cable Short-Sleeve Henley Sweater')).toBe('50021299');
    expect(women('lululemon Align No Line High-Rise Short 6"', 'lululemon', 'bottom')).toBe('50000810');
  });
  it('Thorium 은 다운 재킷이다', () => expect(women('Thorium Jacket', 'arcteryx', 'outerwear')).toBe('50021321'));
  it('Hold Tight 는 타이츠가 아니다', () => expect(women('Hold Tight Hooded Half Zip', 'lululemon')).toBe('50000803'));
  it('타이츠와 숏 파카', () => {
    expect(women('Wunder Train High-Rise Tight with Pockets 28"', 'lululemon', 'bottom')).toBe('50000812');
    expect(categoryFor({ slug: 'x', name: 'Milo Performance Short Parka', gender: 'men', category: 'outerwear' })).toBe('50021739');
  });
});

describe('listingName', () => {
  it('넘치면 영문만 줄이고 대상은 남긴다', () => {
    const n = listingName('룰루레몬', '패스트 앤 프리 6 포켓 하이라이즈 타이트 28 업데이티드 디자인', 'Fast and Free 6-Pocket High-Rise Tight 28" Updated Design', '여성');
    expect(n.length).toBeLessThanOrEqual(100);
    expect(n.endsWith(' 여성')).toBe(true);
    expect(n).toContain('업데이티드 디자인');
  });
  it('금지 문자와 상표 기호를 뺀다', () => expect(cleanText('Align™ "A–C", 25"')).toBe('Align A-C 25'));
  it('폴로 아동은 남아·여아·베이비로 나눈다', () => {
    expect(audienceLabel({ slug: 'polo-x-kids-boys', name: 'x', gender: 'kids' })).toBe('남아');
    expect(audienceLabel({ slug: 'canada-goose-youth-logan-parka', name: 'x', gender: 'kids' })).toBe('아동');
  });
});

describe('옵션', () => {
  it('색상명의 영문 단어만 발음으로 바꾼다', () => {
    const words = { Atlantic: '애틀랜틱', Nvy: '네이비', 'Lt / 레니게이드': '라이트 레니게이드 / 레니게이드' };
    expect(colourLabel('클래식 디스크 / Atlantic Nvy', words)).toBe('클래식 디스크/애틀랜틱 네이비');
    expect(colourLabel('Lt / 레니게이드', words)).toBe('라이트 레니게이드/레니게이드');
    expect(colourLabel('블랙 II', words)).toBe('블랙 II');
  });
  it('옛 사이즈 표기를 카탈로그 표기로 바꾼다', () => {
    expect(catalogSize('L', ['M (10-12)', 'L (14-16)', 'XL (18)'])).toBe('L (14-16)');
    expect(catalogSize('L', ['L', 'XL'])).toBe('L');
  });
  it('같은 문구는 살 수 있는 쪽만 남긴다', () => {
    const r = dedupeOptions([opt('화이트 L', 100, false), opt('블랙 L', 100), opt('화이트 L', 200, true)]);
    expect(r.map((o) => [o.label, o.priceKrw])).toEqual([['화이트 L', 200], ['블랙 L', 100]]);
  });
});

describe('priceOptions', () => {
  it('판매가는 살 수 있는 최저가다', () => {
    const r = priceOptions([opt('a', 232800, false), opt('b', 279300), opt('c', 300000)])!;
    expect(r.base).toBe(279300);
    expect(r.options).toHaveLength(3);
  });
  it('±50% 를 벗어난 품절 옵션은 뺀다', () => {
    const r = priceOptions([opt('a', 35600, false), opt('b', 78400)])!;
    expect(r.base).toBe(78400);
    expect(r.dropped.map((o) => o.label)).toEqual(['a']);
  });
  it('경계값 50% 는 허용한다', () => expect(priceOptions([opt('a', 100000), opt('b', 150000)])!.dropped).toEqual([]));
  it('최저가로 안 되면 범위에 드는 다음 값을 쓴다', () => expect(priceOptions([opt('a', 100000), opt('b', 120000), opt('c', 180000)])!.base).toBe(120000));
  it('살 수 있는 옵션끼리 범위를 벗어나거나 하나도 없으면 null', () => {
    expect(priceOptions([opt('a', 100000), opt('b', 300000)])).toBeNull();
    expect(priceOptions([opt('a', 100000, false)])).toBeNull();
  });
});
