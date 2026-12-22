import { describe, expect, it } from 'vitest';
import { CATALOG } from '@app/lib/catalog.generated.ts';
import { colourChanges } from '../stock/colour-diff.ts';
import { linkStock } from '../stock/link.ts';
import type { StockRow } from '../stock/types.ts';

/**
 * 페이지와 카탈로그의 색상 차이. 실측(2026-12-22) 폴로 Relaxed Fit Cable-Knit Sweater Jacket:
 * 카탈로그는 Dark Granite Heather 하나, 공식몰 페이지는 Hunter Navy 하나.
 */
const SLUG = 'polo-relaxed-fit-cable-knit-sweater-jacket-men';
const product = CATALOG.find((p) => p.slug === SLUG)!;
const PAGE = 'https://www.ralphlauren.ca/men-clothing/relaxed-fit-cable-knit-sweater-jacket/100103909.html?cgid=men-clothing';
const T = '2026-12-22T05:43:15.340Z';

const row = (colour: string, size: string, over: Partial<StockRow> = {}): StockRow => ({
  brand: 'polo',
  productCode: '100103909',
  productName: 'Relaxed Fit Cable-Knit Sweater Jacket',
  productUrl: PAGE,
  sku: null,
  gtin: null,
  styleCode: null,
  colour,
  colourCode: null,
  size: { declared: size, code: size, width: null, label: size },
  availability: 'in_stock',
  priceCents: 79800,
  listPriceCents: null,
  onSale: false,
  checkedAt: T,
  source: 'manual',
  ...over,
});

const run = (rows: StockRow[]) => colourChanges(rows, CATALOG, linkStock(rows, CATALOG));

describe('colourChanges', () => {
  it('카탈로그 색상이 하나도 안 남은 페이지도 빠진 색상과 새 색상을 알린다', () => {
    expect(product?.variants.map((v) => v.color)).toEqual(['Dark Granite Heather']);
    const out = run(['XS', 'S', 'M'].map((s) => row('Hunter Navy', s)));
    expect(out.missing.filter((m) => m.slug === SLUG)).toEqual([
      expect.objectContaining({ color: 'Dark Granite Heather', readAt: T, lastSeenAt: null }),
    ]);
    expect(out.fresh.filter((f) => f.slug === SLUG)).toEqual([
      expect.objectContaining({ colour: 'Hunter Navy', sizes: ['XS', 'S', 'M'], inStock: 3, listCadCents: 79800 }),
    ]);
  });

  it('지난 회차에만 보이고 마지막 읽기에 없으면 빠짐, 마지막 읽기에 있으면 아님', () => {
    const old = row('Dark Granite Heather', 'M', { checkedAt: '2026-12-17T04:59:16.140Z' });
    const out = run([old, row('Hunter Navy', 'M')]);
    expect(out.missing.find((m) => m.slug === SLUG)?.lastSeenAt).toBe('2026-12-17T04:59:16.140Z');
    const now = run([row('Dark Granite Heather', 'M'), row('Hunter Navy', 'M')]);
    expect(now.missing.filter((m) => m.slug === SLUG)).toEqual([]);
  });

  it('세일이면 정가(취소선)를 따로 싣는다', () => {
    const out = run([row('Hunter Navy', 'M', { priceCents: 47999, listPriceCents: 79800, onSale: true })]);
    expect(out.fresh.find((f) => f.slug === SLUG)).toEqual(expect.objectContaining({ cadCents: 47999, listCadCents: 79800, onSale: true }));
  });

  it('메뉴 글자가 색상으로 읽힌 행은 새 색상이 아니다 (실측: Gifts · Sale)', () => {
    const out = run([row('Hunter Navy', 'M'), row('Gifts', 'M'), row('Sale', 'M')]);
    expect(out.fresh.filter((f) => f.slug === SLUG).map((f) => f.colour)).toEqual(['Hunter Navy']);
  });

  it('색상마다 주소가 따로인 브랜드는 보지 않는다 (캐나다구스)', () => {
    const cg = CATALOG.find((p) => p.brandSlug === 'canada-goose' && p.officialUrl)!;
    const rows = [row('Brand New Colour', 'M', { brand: 'canadagoose', productUrl: cg.officialUrl! })];
    const out = run(rows);
    expect(out.missing.some((m) => m.slug === cg.slug)).toBe(false);
    expect(out.fresh.some((f) => f.slug === cg.slug)).toBe(false);
  });
});
