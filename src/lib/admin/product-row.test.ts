import { describe, expect, it } from 'vitest';
import { rangeCause, uniformOrRange } from './product-row';

describe('rangeCause — 범위가 색상 때문인가, 사이즈 때문인가', () => {
  const price = (v: { price: number | null }) => v.price;
  it('색상끼리만 다르면 colour', () => {
    expect(rangeCause([
      { color: 'Black', price: 100 }, { color: 'Black', price: 100 },
      { color: 'Green', price: 80 }, { color: 'Green', price: 80 },
    ], price)).toBe('colour');
  });
  it('한 색상 안에서 사이즈마다 다르면 option — 색상이 하나여도', () => {
    expect(rangeCause([
      { color: 'Newport Navy', price: 172_700 }, { color: 'Newport Navy', price: 221_500 },
    ], price)).toBe('option');
  });
  it('값이 없는 옵션은 셈에서 뺀다', () => {
    expect(rangeCause([{ color: 'Black', price: 100 }, { color: 'Black', price: null }], price)).toBe('colour');
  });
});

describe('uniformOrRange', () => {
  it('하나면 그 값, 여럿이면 범위', () => {
    expect(uniformOrRange([5, 5, null])).toEqual({ one: 5, range: null });
    expect(uniformOrRange([5, 9, 7])).toEqual({ one: null, range: [5, 9] });
  });
});
