import { describe, expect, it } from 'vitest';
import { CATALOG } from './catalog.generated';
import { swatchHex } from './color-swatch';

describe('swatchHex — 캐나다구스 디스크 접두사', () => {
  it('디스크는 옷 색이 아니다', () => {
    expect(swatchHex('Black Disc / North Star White')).toBe(swatchHex('North Star White'));
    expect(swatchHex('Black Disc / North Star White')).not.toBe(swatchHex('Black'));
    expect(swatchHex('Classic Disc / Black')).toBe(swatchHex('Black'));
    expect(swatchHex('Tonal Disc / Limestone')).toBe(swatchHex('Limestone'));
  });
  it('디스크가 없는 두 색 표기는 그대로 앞의 것', () => {
    expect(swatchHex('Black / White')).toBe(swatchHex('Black'));
  });
});

describe('swatchHex — 이름의 색 단어와 옷 색이 다른 것', () => {
  it('끝에 붙은 Black·Heather 를 옷 색으로 읽지 않는다', () => {
    expect(swatchHex('Euphoria Black')).not.toBe(swatchHex('Black'));
    expect(swatchHex('Aged Wine Heather')).not.toBe(swatchHex('Andover Heather'));
    expect(swatchHex('Navy Heather')).not.toBe(swatchHex('Andover Heather'));
  });
});

describe('swatchHex — 카탈로그 전체', () => {
  it('칩 색을 모르는 색상이 없다 (있으면 SWATCHES 에 상품 사진의 색을 더한다)', () => {
    const missing = new Set(CATALOG.flatMap((p) => p.variants.filter((v) => swatchHex(v.color) === null).map((v) => `${p.brandSlug} ${v.color}`)));
    expect([...missing]).toEqual([]);
  });
});
