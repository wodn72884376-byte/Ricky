import { describe, expect, it } from 'vitest';
import { CATALOG } from '@/lib/catalog.generated';
import { packagingFor } from '@/lib/packaging';

describe('packagingFor — 공식 패키지를 그대로 보내는 상품', () => {
  it('캐나다구스 아우터·상의는 기프트 박스 대상이다', () => {
    expect(packagingFor({ brandSlug: 'canada-goose', category: 'outerwear' })).not.toBeNull();
    expect(packagingFor({ brandSlug: 'canada-goose', category: 'top' })).not.toBeNull();
  });

  it('캐나다구스 액세서리·신발은 공식몰 예외라 싣지 않는다', () => {
    expect(packagingFor({ brandSlug: 'canada-goose', category: 'accessory' })).toBeNull();
    expect(packagingFor({ brandSlug: 'canada-goose', category: 'footwear' })).toBeNull();
  });

  it('다른 브랜드는 확인하지 않았으므로 싣지 않는다', () => {
    expect(packagingFor({ brandSlug: 'arcteryx', category: 'outerwear' })).toBeNull();
    expect(packagingFor({ brandSlug: 'polo', category: 'top' })).toBeNull();
  });

  it('지금 카탈로그의 캐나다구스 상품은 전부 대상이다 — 액세서리가 생기면 이 숫자가 갈린다', () => {
    const cg = CATALOG.filter((p) => p.brandSlug === 'canada-goose');
    expect(cg.length).toBeGreaterThan(0);
    expect(cg.filter((p) => packagingFor(p) === null).map((p) => p.slug)).toEqual([]);
  });
});
