import { describe, expect, it } from 'vitest';
import { ltcFreightCadCents } from '@/lib/shipping/ltc';

const fee = (g: number, formalClearance = false) => ltcFreightCadCents({ actualWeightG: g, formalClearance });

describe('LTC 드랍박스 운임', () => {
  it('LTC 가 보낸 품목별 예상 요금과 같다', () => {
    expect(fee(300)).toBe(999);
    expect(fee(500)).toBe(999);
    expect(fee(2_000)).toBe(2124);
    expect(fee(2_500)).toBe(2499);
    expect(fee(5_000)).toBe(4374);
  });

  it('500g 을 1g 만 넘어도 다음 구간이다', () => {
    expect(fee(501)).toBe(1374);
  });

  it('일반통관이면 $3 이 붙는다', () => {
    expect(fee(500, true)).toBe(1299);
  });

  it('부피무게가 더 크면 부피무게로 매긴다', () => {
    const dims = { lengthMm: 400, widthMm: 300, heightMm: 200 }; // 4,000g
    expect(ltcFreightCadCents({ actualWeightG: 900, dims, formalClearance: false })).toBe(999 + 7 * 375);
  });

  it('무게가 없으면 계산하지 않는다', () => {
    expect(() => fee(0)).toThrow();
  });
});
