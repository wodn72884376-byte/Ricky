import { describe, expect, it } from 'vitest';
import { CATALOG } from '@/lib/catalog.generated';
import { formatCell, sizeChartFor } from '@/lib/size-charts';
import type { CatalogProduct } from '@/lib/catalog';

const bySlug = (slug: string) => (CATALOG as unknown as CatalogProduct[]).find((p) => p.slug === slug)!;

describe('사이즈표 칸', () => {
  it('cm 값은 그대로, 인치는 cm 로 반올림한다', () => {
    expect(formatCell(102)).toBe('102');
    expect(formatCell([88.9, 96.5])).toBe('88.9–96.5');
    expect(formatCell({ in: [32, 33] })).toBe('81–84');
    expect(formatCell({ in: 26.75 })).toBe('68');
  });
});

describe('어느 상품에 어떤 표가 붙나', () => {
  it('아크테릭스 남성은 우리가 파는 사이즈 행만 보인다', () => {
    const c = sizeChartFor(bySlug('arcteryx-alpha-jacket-men'))!;
    expect(c.rows.map((r) => r.size)).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    expect(c.rows.find((r) => r.size === 'M')!.cells).toEqual([102, 86, 100, 86]);
  });
  it('캐나다구스 아동은 나이 척도에 맞는 표', () => {
    const byName = (n: string) => (CATALOG as unknown as CatalogProduct[]).find((p) => p.name === n)!;
    expect(sizeChartFor(byName('Kids Vanier Vest'))!.title).toMatch(/2–7세/);
    expect(sizeChartFor(byName('Youth Juniper Parka'))!.title).toMatch(/6세 이상/);
  });
  it('공식 표를 확보하지 못한 상품에는 표를 만들지 않는다 — 캐나다구스 남성·가방', () => {
    expect(sizeChartFor(bySlug('canada-goose-langford-parka-men'))).toBeNull();
    expect(sizeChartFor(bySlug('coach-teri-shoulder-bag-women'))).toBeNull();
  });
  it('폴로는 상품마다 M 실측 — 반팔은 소매 칸이 없다', () => {
    const c = sizeChartFor(bySlug('polo-cable-knit-cotton-polo-sweater-men'))!;
    expect(c.kind).toBe('garment');
    expect(c.columns).toEqual(['총장', '어깨너비', '가슴둘레']);
    expect(c.rows[0]!.cells.map(formatCell)).toEqual(['68', '41', '102']);
  });
  it('모든 표에 공식 출처 주소가 있다', () => {
    for (const p of CATALOG as unknown as CatalogProduct[]) {
      const c = sizeChartFor(p);
      if (c) expect(c.source.url).toMatch(/^https:\/\/(?:[a-z]+\.)?(arcteryx|canadagoose|nobis|lululemon|ralphlauren)\./);
    }
  });
});
