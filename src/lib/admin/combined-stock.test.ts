import { describe, expect, it } from 'vitest';
import { buildCombined, compareSizeLabels, type CombinedListing } from './combined-stock';

const NOW = new Date('2026-12-22T12:00:00Z');
const opts = { hours: 6, maxFail: 3, now: NOW };
const h = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString();

const row = (o: Partial<CombinedListing>): CombinedListing => ({
  brand: 'lululemon', slug: 'align', product: 'Align', productStatus: 'draft',
  color: 'Black', size: 'M', availability: 'in_stock',
  last_checked_at: h(1), last_success_at: h(1), fail_count: 0, ...o,
});

describe('buildCombined — 두 컴퓨터 수집을 DB 한 곳에서', () => {
  it('한 칸에 리스팅이 여럿이면 가장 최근에 성공한 값을 쓴다', () => {
    const [b] = buildCombined([
      row({ availability: 'in_stock', last_success_at: h(10) }),
      row({ availability: 'out_of_stock', last_success_at: h(2) }),
    ], opts);
    const cell = b!.products[0]!.colours[0]!.cells[0]!;
    expect(cell.availability).toBe('out_of_stock');
    expect(cell.successAt).toBe(h(2));
    expect(b!.cells).toBe(1);
  });

  it('한 번도 못 읽은 칸은 재고 모름으로 센다 — 저장된 상태를 믿지 않는다', () => {
    const [b] = buildCombined([row({ last_success_at: null, availability: 'in_stock' })], opts);
    expect(b!.products[0]!.never).toBe(1);
    expect(b!.counts.unknown).toBe(1);
    expect(b!.counts.in_stock).toBe(0);
  });

  it('기준 시간 안에 확인된 칸만 신선하다', () => {
    const [b] = buildCombined([row({ size: 'S', last_success_at: h(1) }), row({ size: 'M', last_success_at: h(7) })], opts);
    expect(b!.fresh).toBe(1);
    expect(b!.cells).toBe(2);
    expect(b!.oldest).toBe(h(7));
    expect(b!.newest).toBe(h(1));
  });

  it('오래 못 읽은 상품이 위로 온다', () => {
    const [b] = buildCombined([
      row({ slug: 'a', product: 'A', last_success_at: h(1) }),
      row({ slug: 'b', product: 'B', last_success_at: h(30) }),
    ], opts);
    expect(b!.products.map((p) => p.slug)).toEqual(['b', 'a']);
  });

  it('연속 실패는 그 칸에 성공한 리스팅이 없을 때만 센다', () => {
    const [b] = buildCombined([
      row({ fail_count: 5, last_success_at: null }),
      row({ fail_count: 0, last_success_at: h(1) }),
    ], opts);
    expect(b!.products[0]!.failing).toBe(0);
  });
});

describe('compareSizeLabels', () => {
  it('문자 사이즈는 작은 것부터, 숫자는 숫자 순', () => {
    expect(['L', 'XS', 'M', 'XXL', 'S'].sort(compareSizeLabels)).toEqual(['XS', 'S', 'M', 'L', 'XXL']);
    expect(['10', '2', '0', '4'].sort(compareSizeLabels)).toEqual(['0', '2', '4', '10']);
    expect(['L (14/16)', 'S (8)', 'M (10/12)'].sort(compareSizeLabels)).toEqual(['S (8)', 'M (10/12)', 'L (14/16)']);
  });
});
