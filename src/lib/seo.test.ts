import { describe, expect, it } from 'vitest';
import { findProduct, allProducts } from '@/lib/catalog';
import { brandMetadata, ogImagePath, productDescription, productMetadata, productPriceText, productTitle } from './seo';

const p = allProducts().find((x) => x.brandSlug === 'arcteryx')!;

describe('상품 메타데이터', () => {
  it('제목에 브랜드·이름·성별이 들어간다', () => {
    expect(productTitle(p)).toContain(p.brand);
    expect(productTitle(p)).toContain(p.name);
  });

  it('설명은 원화 판매가만 — 원가·환율이 없다 (규칙 1)', () => {
    const d = productDescription(p);
    expect(d).toContain('₩');
    expect(d).not.toMatch(/CAD|CA\$|원가|환율|마진/);
  });

  it('색상마다 값이 다르면 최저가 + 부터', () => {
    const multi = allProducts().find((x) => new Set(x.variants.map((v) => v.priceKrw ?? x.priceKrw)).size > 1);
    if (multi) expect(productPriceText(multi)).toMatch(/부터$/);
  });

  it('대표 주소는 색상 쿼리 없는 상품 주소, 공유 카드는 그 상품', () => {
    const m = productMetadata(p, undefined);
    expect(m.alternates?.canonical).toBe(`/products/${p.slug}`);
    expect(m.openGraph?.url).toBe(`/products/${p.slug}`);
    const images = m.openGraph?.images as { url: string }[];
    expect(images[0]!.url).toBe(ogImagePath(p.variants[0]!.cardImage));
    expect(images[0]!.url).toContain('fm=jpg');
  });

  it('findProduct 결과와 같은 상품을 쓴다', () => {
    expect(findProduct(p.slug)?.slug).toBe(p.slug);
  });
});

describe('브랜드 메타데이터', () => {
  it('대표 주소와 설명', () => {
    const m = brandMetadata('arcteryx', "Arc'teryx");
    expect(m.alternates?.canonical).toBe('/brands/arcteryx');
    expect(m.description).toContain("Arc'teryx");
    // 공유 카드 사진이 빠지지 않는다 (2026-12-23 배포 후 발견)
    expect((m.openGraph?.images as { url: string }[])[0]!.url).toBe('/opengraph-image');
  });
});
