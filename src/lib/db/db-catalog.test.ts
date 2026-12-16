import { describe, expect, it } from 'vitest';
import { toDbCatalog, type DbProductRow } from './db-catalog';

const row = (over: Partial<DbProductRow> = {}): DbProductRow => ({
  slug: 'arcteryx-beta-insulated-jacket-0866-men',
  name: '베타 인슐레이티드 재킷',
  name_en: 'Beta Insulated Jacket',
  gender: 'men',
  category: 'outerwear',
  status: 'draft',
  origin_country: null,
  material: null,
  care: null,
  official_url: 'https://arcteryx.com/ca/en/shop/mens/beta-insulated-jacket-0866',
  brands: { slug: 'arcteryx' },
  product_variants: [
    { sku: 'ARCTERYX-X-M-BLACK', size: 'M', color: 'Black', official_url: null, active: true },
    { sku: 'ARCTERYX-X-L-BLACK', size: 'L', color: 'Black', official_url: null, active: true },
    { sku: 'ARCTERYX-X-M-ORCA', size: 'M', color: 'Orca', official_url: null, active: true },
    { sku: 'ARCTERYX-X-S-OLD', size: 'S', color: 'Old', official_url: null, active: false },
  ],
  ...over,
});

describe('toDbCatalog', () => {
  it('관리자 화면에서만 등록된 상품을 수집 대상으로 넘긴다 — 색상 단위로 접고 사이즈를 모은다', () => {
    const f = toDbCatalog([row()], []);
    expect(f.products).toHaveLength(1);
    const p = f.products[0]!;
    expect(p.name).toBe('Beta Insulated Jacket');
    expect(p.brandSlug).toBe('arcteryx');
    expect(p.sizes).toEqual(['M', 'L']);
    expect(p.variants.map((v) => v.color)).toEqual(['Black', 'Orca']);
  });

  it('SKU 접두어가 상품코드로 읽히지 않는다 (CANADA-GOOSE-… → "CANADA" 오인 방지)', () => {
    const p = toDbCatalog([row({ brands: { slug: 'canada-goose' } })], []).products[0]!;
    expect(p.variants[0]!.sku.startsWith('DB-')).toBe(true);
  });

  it('주소가 없으면 넘기지 않는다', () => {
    expect(toDbCatalog([row({ official_url: null })], []).products).toEqual([]);
  });

  it('색상별 주소만 있어도 넘긴다', () => {
    const r = row({ official_url: null });
    r.product_variants[2] = { ...r.product_variants[2]!, official_url: 'https://arcteryx.com/ca/en/shop/mens/x-0866?color=orca' };
    expect(toDbCatalog([r], []).products[0]!.variants[1]!.officialUrl).toContain('orca');
  });

  it('보관(archived) 상품은 빼낸다', () => {
    expect(toDbCatalog([row({ status: 'archived' })], []).products).toEqual([]);
  });

  it('보관 상품 slug 는 수집기가 건너뛰도록 따로 넘긴다', () => {
    expect(toDbCatalog([row({ status: 'archived' })], []).archived).toEqual([row().slug]);
    expect(toDbCatalog([row()], []).archived).toEqual([]);
  });

  it('카탈로그 상품은 관리자 화면에서 바꾼 주소만 넘긴다', () => {
    const f = toDbCatalog(
      [row({ slug: 'arcteryx-alpha-sl-jacket-men', official_url: 'https://arcteryx.com/ca/en/shop/mens/alpha-sl-jacket-0287' })],
      [{ slug: 'arcteryx-alpha-sl-jacket-men', officialUrl: 'https://outlet.arcteryx.com/ca/en/shop/mens/alpha-sl-jacket-0287' }],
    );
    expect(f.products).toEqual([]);
    expect(f.officialUrls['arcteryx-alpha-sl-jacket-men']).toContain('://arcteryx.com/');
  });

  it('카탈로그와 같은 주소면 아무것도 넘기지 않는다', () => {
    const url = 'https://arcteryx.com/ca/en/shop/mens/alpha-sl-jacket-0287';
    const f = toDbCatalog([row({ slug: 'a', official_url: url })], [{ slug: 'a', officialUrl: url }]);
    expect(f.officialUrls).toEqual({});
  });
});
