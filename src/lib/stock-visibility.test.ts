import { describe, expect, it } from 'vitest';
import { buildStockIndex, visibleVariants, withStock, type StockStatusRow } from './stock-visibility';

const row = (slug: string, color: string | null, sellable: boolean, checked = true, product_status = 'draft'): StockStatusRow =>
  ({ slug, color, sellable, checked, product_status });

const product = (slug: string, ...colors: string[]) => ({ slug, variants: colors.map((color) => ({ color })) });

describe('withStock', () => {
  it('단종·품절 색상을 빼고 살 수 있는 색상만 남긴다', () => {
    const index = buildStockIndex([row('tank', 'Black', true), row('tank', 'Red', false), row('tank', 'Blue', false, false)]);
    expect(withStock([product('tank', 'Black', 'Red', 'Blue')], index)[0]!.variants.map((v) => v.color)).toEqual(['Black']);
  });

  it('재입고가 수집되면 같은 색상이 다시 나온다', () => {
    const before = buildStockIndex([row('tank', 'Black', true), row('tank', 'Red', false)]);
    const after = buildStockIndex([row('tank', 'Black', true), row('tank', 'Red', true)]);
    expect(withStock([product('tank', 'Black', 'Red')], before)[0]!.variants).toHaveLength(1);
    expect(withStock([product('tank', 'Black', 'Red')], after)[0]!.variants).toHaveLength(2);
  });

  it('살 수 있는 색상이 하나도 없으면 상품을 뺀다', () => {
    const index = buildStockIndex([row('tank', 'Black', false), row('tank', 'Red', false)]);
    expect(withStock([product('tank', 'Black', 'Red')], index)).toEqual([]);
  });

  it('한 번도 확인하지 못한 상품은 그대로 둔다 — 모르는 것이지 품절이 아니다', () => {
    const index = buildStockIndex([row('new', 'Black', false, false), row('new', null, false, false)]);
    expect(withStock([product('new', 'Black'), product('absent', 'Red')], index)).toHaveLength(2);
  });

  it('보관·일시중지 상품은 재고와 상관없이 뺀다', () => {
    const index = buildStockIndex([row('clip', 'Black', true, true, 'archived'), row('p', 'Black', true, true, 'paused')]);
    expect(withStock([product('clip', 'Black'), product('p', 'Black')], index)).toEqual([]);
  });

  it('재고를 못 읽으면 아무것도 거르지 않는다', () => {
    const ps = [product('tank', 'Black')];
    expect(withStock(ps, null)).toEqual(ps);
    expect(visibleVariants('tank', ps[0]!.variants, null)).toEqual(ps[0]!.variants);
  });

  it('색상이 다 남으면 같은 객체를 돌려준다', () => {
    const p = product('tank', 'Black');
    expect(withStock([p], buildStockIndex([row('tank', 'Black', true)]))[0]).toBe(p);
  });
});
