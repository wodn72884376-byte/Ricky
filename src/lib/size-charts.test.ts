import { describe, expect, it } from 'vitest';
import { CATALOG } from '@/lib/catalog.generated';
import { formatCell, sizeChartFor, sizeChartsFor } from '@/lib/size-charts';
import type { CatalogProduct } from '@/lib/catalog';
import type { SizeChart } from '@/lib/size-charts';

const bySlug = (slug: string) => (CATALOG as unknown as CatalogProduct[]).find((p) => p.slug === slug)!;

describe('사이즈표 칸', () => {
  it('cm 값은 0.5 단위, 인치는 cm 정수로 반올림한다', () => {
    expect(formatCell(102)).toBe('102');
    expect(formatCell([88.9, 96.5])).toBe('89–96.5');
    expect(formatCell([33, 34.29])).toBe('33–34.5');
    expect(formatCell([78.74, 81.28])).toBe('78.5–81.5');
    expect(formatCell({ in: [32, 33] })).toBe('81–84');
    expect(formatCell({ in: 26.75 })).toBe('68');
  });
});

describe('어느 상품에 어떤 표가 붙나', () => {
  it('아크테릭스 남성은 우리가 파는 사이즈 행만 보인다', () => {
    const c = sizeChartFor(bySlug('arcteryx-alpha-jacket-men'))!;
    expect(c.rows.map((r) => r.size)).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL']);
    expect(c.rows.find((r) => r.size === 'M')!.cells).toEqual([102, 86, 100, 86]);
  });
  it('캐나다구스 아동은 나이 척도에 맞는 표', () => {
    const byName = (n: string) => (CATALOG as unknown as CatalogProduct[]).find((p) => p.name === n)!;
    expect(sizeChartFor(byName('Kids Vanier Vest'))!.title).toMatch(/2–7세/);
    expect(sizeChartFor(byName('Youth Juniper Parka'))!.title).toMatch(/6세 이상/);
  });
  it('폴로 아동은 사이즈 척도로 유아·주니어 표를 고른다', () => {
    const kid = (sizes: string[]) =>
      sizeChartsFor({ ...bySlug('polo-cable-knit-cotton-cardigan-men'), slug: 'polo-test-kids', gender: 'kids', sizes } as CatalogProduct);
    const little = kid(['2T', '3T', '4']);
    expect(little.map((c) => c.title)).toEqual([expect.stringMatching(/1\.5–6/)]);
    expect(little[0].rows.map((r) => r.size)).toEqual(['2T', '3T', '4']);
    const big = kid(['S', 'M', 'L', 'XL']);
    expect(big.map((c) => c.title)).toEqual([expect.stringMatching(/주니어/)]);
    expect(big[0].rows[1].cells).toEqual(['M (10/12)', 'L (12/14)', [140, 149], [28, 39], [61, 64]]);
    const baby = kid(['3M', '6M', '9M', '12M']);
    expect(baby.map((c) => c.title)).toEqual([expect.stringMatching(/베이비/)]);
    expect(baby[0].rows.map((r) => r.size)).toEqual(['3M', '6M', '9M', '12M']);
  });
  it('공식 표를 확보하지 못한 상품에는 표를 만들지 않는다 — 가방', () => {
    expect(sizeChartFor(bySlug('coach-teri-shoulder-bag-women'))).toBeNull();
  });
  it('폴로 남성은 신체 치수 표 다음에 상품마다 M 실측 — 반팔은 소매 칸이 없다', () => {
    const [body, c] = sizeChartsFor(bySlug('polo-cable-knit-cotton-polo-sweater-men')) as [SizeChart, SizeChart];
    expect(body.kind).toBe('body');
    expect(body.rows.find((r) => r.size === 'M')!.cells.map(formatCell)).toEqual(['96.5–101.5', '38–39.5', '86.5–89', '78.5–86.5']);
    expect(c.kind).toBe('garment');
    expect(c.columns).toEqual(['총장', '어깨너비', '가슴둘레']);
    expect(c.rows[0]!.cells.map(formatCell)).toEqual(['68', '41', '102']);
  });
  it('캐나다구스 여성은 공식몰 cm 표 — 2XS 는 XXS 로 판매해도 맞춘다', () => {
    const c = sizeChartFor(bySlug('canada-goose-shelburne-parka-women'))!;
    expect(c.title).toMatch(/여성/);
    expect(c.rows.find((r) => r.size === 'M')!.cells.map(formatCell)).toEqual(['91–94', '76–79', '102–104', '80–81']);
  });
  it('알로 여성 — 하의는 신체 치수와 길이 가이드, 브라는 브라 환산표, 후디는 재킷 표', () => {
    const [bottoms, length] = sizeChartsFor(bySlug('alo-7-8-high-waist-airlift-legging-women')) as [SizeChart, SizeChart];
    expect(bottoms.rows.find((r) => r.size === 'XL')!.cells.map(formatCell)).toEqual(['88', '16-18', '86.5–92.5', '109–115.5']);
    expect(length.rows.find((r) => r.size === '7/8')!.cells.map(formatCell)).toEqual(['61–63.5', '발목 위']);
    expect(sizeChartsFor(bySlug('alo-splendor-bra-women')).map((c) => c.title)).toEqual([
      '여성 브라·상의 — 신체 치수 (cm)',
      '브라 사이즈 환산 — 밴드 × 컵',
    ]);
    expect(sizeChartFor(bySlug('alo-muse-hoodie-women'))!.title).toMatch(/재킷·스웨트셔츠/);
  });
  it('캐나다구스 남성은 공식몰 cm 표 — XXL·XXXL 판매분에 2XL·3XL 행이 맞춰진다', () => {
    const c = sizeChartFor(bySlug('canada-goose-langford-parka-men'))!;
    expect(c.title).toMatch(/남성/);
    expect(c.rows.map((r) => r.size)).toEqual(['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']);
    expect(c.rows.find((r) => r.size === 'M')!.cells.map(formatCell)).toEqual(['99–102', '81–84', '99–102', '88–89']);
  });
  it('룰루레몬 여성 — 하의·브라·상의를 이름으로 가르고, XL 은 12·14 두 행 (숫자 상품)', () => {
    const tight = sizeChartFor(bySlug('lululemon-lululemon-align-high-rise-pant-25'))!;
    expect(tight.title).toMatch(/하의/);
    // 공식몰이 숫자로 파는 상품은 숫자가 행, 알파벳은 옆 칸
    expect(tight.columns[0]).toBe('알파벳 사이즈');
    expect(tight.rows.filter((r) => r.cells[0] === 'XL').map((r) => [r.size, ...r.cells.slice(1).map(formatCell)])).toEqual([
      ['12', '84', '109'],
      ['14', '89', '114.5'],
    ]);
    expect(sizeChartFor(bySlug('lululemon-hold-tight-hooded-half-zip'))!.title).toMatch(/상의/);
    expect(sizeChartFor(bySlug('lululemon-scuba-evolve-oversized-jogger-regular'))!.title).toMatch(/하의/);
    const bra = sizeChartFor(bySlug('lululemon-lululemon-energy-bra-medium-support-b-d-cups-evolve'))!;
    expect(bra.rows.find((r) => r.size === 'M')!.cells.map(formatCell)).toEqual(['10', '34/36', '78']);
    expect(sizeChartFor(bySlug('lululemon-extra-large-claw-hair-clip-women'))).toBeNull();
  });
  it('모든 표에 공식 출처 주소가 있다', () => {
    for (const p of CATALOG as unknown as CatalogProduct[]) {
      for (const c of sizeChartsFor(p)) expect(c.source.url).toMatch(/^https:\/\/(?:[a-z]+\.)?(arcteryx|canadagoose|nobis|lululemon|ralphlauren|aloyoga)\./);
    }
  });
});
