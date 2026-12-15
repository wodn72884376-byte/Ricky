import { describe, expect, it } from 'vitest';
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
