import { describe, expect, it } from 'vitest';

import { planStock, type NaverOption } from './stock-sync';

const opt = (label: string, stock: number, addKrw = 0): NaverOption => ({ id: label, label, addKrw, stock, used: stock > 0 });
const only = (...labels: string[]) => (l: string) => labels.includes(l);

describe('planStock', () => {
  it('품절된 옵션은 닫고 재입고된 옵션은 연다', () => {
    const p = planStock(100_000, [opt('블랙 S', 10), opt('블랙 M', 0), opt('블랙 L', 10)], only('블랙 M', '블랙 L'), 10)!;
    expect(p.options.map((o) => [o.stock, o.used])).toEqual([[0, false], [10, true], [10, true]]);
    expect(p.closed).toEqual(['블랙 S']);
    expect(p.opened).toEqual(['블랙 M']);
    expect(p.changed).toBe(true);
  });

  it('바뀐 것이 없으면 changed 가 아니고, 팔려서 줄어든 수량을 되돌리지 않는다', () => {
    const p = planStock(100_000, [opt('S', 7), opt('M', 0)], only('S'), 10)!;
    expect(p.options[0].stock).toBe(7);
    expect(p.changed).toBe(false);
  });

  it('기준 수량을 낮추면 많은 재고를 줄인다', () => {
    const p = planStock(100_000, [opt('S', 10)], only('S'), 3)!;
    expect(p.options[0].stock).toBe(3);
    expect(p.changed).toBe(true);
  });

  it('0원 옵션이 품절되면 판매가 기준을 옮기되 옵션별 최종 금액은 그대로다', () => {
    const before = [opt('블랙 S', 10), opt('화이트 S', 10, 20_000), opt('네이비 S', 10, 30_000)];
    const p = planStock(100_000, before, only('화이트 S', '네이비 S'), 10)!;
    expect(p.rebased).toBe(true);
    expect(p.base).toBe(120_000);
    expect(p.options.map((o) => p.base + o.addKrw)).toEqual([100_000, 120_000, 130_000]);
    expect(p.options.some((o) => o.stock > 0 && o.addKrw === 0)).toBe(true);
  });

  it('옮긴 판매가가 옵션가 ±50% 를 벗어나면 null', () => {
    const p = planStock(100_000, [opt('S', 10, -50_000), opt('M', 10), opt('L', 10, 50_000)], only('L'), 10);
    expect(p).toBeNull();
  });

  it('전부 품절이면 전부 0 이고 판매가는 두다', () => {
    const p = planStock(100_000, [opt('S', 10), opt('M', 10, 5_000)], () => false, 10)!;
    expect(p.soldOut).toBe(true);
    expect(p.base).toBe(100_000);
    expect(p.options.every((o) => o.stock === 0 && !o.used)).toBe(true);
  });

  it('잘못된 기준 수량은 막는다', () => {
    expect(() => planStock(1000, [], () => true, 0)).toThrow();
  });
});
