import { describe, expect, it } from 'vitest';
import { liveVariants, rangeCause, uniformOrRange } from './product-row';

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

describe('liveVariants — 단종 색상의 옛 가격은 목록에서 뺀다', () => {
  const v = (price: number, availability: string | null, active = true) =>
    ({ price, supplier_listings: availability === null ? [] : [{ active, availability }] });
  const prices = (vs: ReturnType<typeof v>[]) => liveVariants(vs).map((x) => x.price);

  it('단종·꺼진 주소·주소 없는 옵션을 뺀다. 품절은 남긴다', () => {
    expect(prices([v(393_600, 'in_stock'), v(393_600, 'out_of_stock'), v(354_600, 'discontinued'), v(1, 'in_stock', false), v(2, null)]))
      .toEqual([393_600, 393_600]);
  });
  it('주소가 여럿이면 하나만 살아 있어도 남긴다', () => {
    expect(liveVariants([{ supplier_listings: [{ active: true, availability: 'discontinued' }, { active: true, availability: 'in_stock' }] }])).toHaveLength(1);
  });
  it('살아 있는 옵션이 없으면 전부', () => {
    expect(prices([v(1, 'discontinued'), v(2, null)])).toEqual([1, 2]);
  });
});
