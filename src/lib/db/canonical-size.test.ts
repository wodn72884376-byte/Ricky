import { describe, expect, it } from 'vitest';
import { canonicalSize } from './seed-rows';

describe('canonicalSize — 숫자 표기 X 사이즈', () => {
  it('2XS·2XL 은 XXS·XXL 이다 (이미 쌓인 캐나다구스 수집 파일)', () => {
    expect(canonicalSize('2XS')).toBe('XXS');
    expect(canonicalSize('2XL')).toBe('XXL');
    expect(canonicalSize('3XL')).toBe('XXXL');
  });
  it('나머지는 그대로', () => {
    expect(canonicalSize('XL')).toBe('XL');
    expect(canonicalSize('32')).toBe('32');
  });
});
