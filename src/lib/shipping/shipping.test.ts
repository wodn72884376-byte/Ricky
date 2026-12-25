import { describe, expect, it } from 'vitest';
import { chargeableWeightG, isOversize, quoteShipping, volumetricWeightG } from '@/lib/shipping';

describe('부피무게', () => {
  it('30×20×10cm는 divisor 6000 기준 1000g이다', () => {
    expect(volumetricWeightG({ lengthMm: 300, widthMm: 200, heightMm: 100 })).toBe(1000);
  });

  it('가볍고 부피 큰 패딩은 부피무게가 운임 기준이 된다', () => {
    const dims = { lengthMm: 600, widthMm: 400, heightMm: 300 }; // 12,000g
    expect(chargeableWeightG(800, dims)).toBe(12_000);
  });

  it('무겁고 작은 상품은 실무게가 운임 기준이다', () => {
    const dims = { lengthMm: 200, widthMm: 150, heightMm: 100 }; // 500g
    expect(chargeableWeightG(2_000, dims)).toBe(2_000);
  });

  it('치수가 없으면 실무게를 쓴다', () => {
    expect(chargeableWeightG(1_500)).toBe(1_500);
  });
});

describe('대형 화물 할증 (최장변 1m)', () => {
  it('정확히 1000mm는 할증 대상이 아니다', () => {
    expect(isOversize({ lengthMm: 1000, widthMm: 200, heightMm: 200 })).toBe(false);
  });

  it('1001mm부터 할증 대상이다', () => {
    expect(isOversize({ lengthMm: 1001, widthMm: 200, heightMm: 200 })).toBe(true);
  });

  it('할증 시 요금에 30,000원이 더해진다', () => {
    const small = quoteShipping(1000, { lengthMm: 900, widthMm: 100, heightMm: 100 });
    const large = quoteShipping(1000, { lengthMm: 1100, widthMm: 100, heightMm: 100 });
    expect(large.oversize).toBe(true);
    expect(large.shippingKrw - small.shippingKrw).toBe(30_000 + (large.chargeableWeightG > small.chargeableWeightG ? 4500 : 0));
  });
});

describe('배송비 견적', () => {
  it('500g 단위로 올림 과금한다', () => {
    const a = quoteShipping(500);
    const b = quoteShipping(501);
    expect(b.shippingKrw - a.shippingKrw).toBe(4_500);
  });

  it('기본료 + 무게요금 구조', () => {
    expect(quoteShipping(1_000).shippingKrw).toBe(5_000 + 2 * 4_500);
  });
});

describe('경쟁사식 배송비', () => {
  it('캐나다구스·노비스는 가격과 상관없이 99,000원', async () => {
    const { competitorShippingKrw } = await import('@/lib/shipping');
    expect(competitorShippingKrw('canada-goose', 'outerwear', 717_000)).toBe(99_000);
    expect(competitorShippingKrw('canada-goose', 'top', 150_000)).toBe(99_000);
    expect(competitorShippingKrw('nobis', 'outerwear', 1_500_000)).toBe(99_000);
  });

  it('브랜드·품목·가격대로 갈린다 — 경계 금액은 아래 구간에 든다', async () => {
    const { competitorShippingKrw } = await import('@/lib/shipping');
    expect(competitorShippingKrw('polo', 'top', 100_000)).toBe(15_000);
    expect(competitorShippingKrw('polo', 'top', 100_100)).toBe(19_000);
    expect(competitorShippingKrw('polo', 'top', 498_000)).toBe(25_000);
    expect(competitorShippingKrw('polo', 'outerwear', 185_000)).toBe(30_000);
    expect(competitorShippingKrw('lululemon', 'bottom', 158_000)).toBe(15_000);
    expect(competitorShippingKrw('lululemon', 'bottom', 200_100)).toBe(19_000);
    expect(competitorShippingKrw('lululemon', 'outerwear', 339_000)).toBe(69_000);
    // 상품별로 정한 배송비가 표보다 먼저다 — 판매가와 상관없이 같다
    for (const price of [100_000, 480_000]) {
      expect(competitorShippingKrw('lululemon', 'outerwear', price, 'lululemon-wunder-puff-oversized-jacket')).toBe(49_000);
      expect(competitorShippingKrw('lululemon', 'outerwear', price, 'lululemon-wunder-puff-600-down-fill-long-jacket-women')).toBe(99_000);
    }
    expect(competitorShippingKrw('lululemon', 'outerwear', 480_000, 'lululemon-define-jacket-luon')).toBe(69_000);
    expect(competitorShippingKrw('alo', 'top', 176_000)).toBe(20_000);
    expect(competitorShippingKrw('lululemon', 'accessory', 55_000)).toBe(15_000);
    expect(competitorShippingKrw('coach', 'bag', 200_000)).toBe(35_000);
    expect(competitorShippingKrw('coach', 'bag', 300_000)).toBe(49_000);
    expect(competitorShippingKrw('coach', 'bag', 300_100)).toBe(59_000);
    expect(competitorShippingKrw('coach', 'bag', 400_100)).toBe(69_000);
    expect(competitorShippingKrw('tumi', 'bag', 817_800)).toBe(69_000);
    expect(competitorShippingKrw('arcteryx', 'outerwear', 280_000)).toBe(49_000);
    expect(competitorShippingKrw('arcteryx', 'outerwear', 1_078_600)).toBe(49_000);
    expect(competitorShippingKrw('arcteryx', 'top', 354_600)).toBe(49_000);
  });

  it('아크테릭스 패딩은 30만 원 넘으면 79,000, 얇은 옷은 49,000', async () => {
    const { competitorShippingKrw } = await import('@/lib/shipping');
    const at = (slug: string, price = 400_000) => competitorShippingKrw('arcteryx', 'top', price, `arcteryx-${slug}`);
    for (const s of ['atom-hoody-men', 'atom-sv-jacket-women', 'proton-sl-hoody-men', 'sabre-insulated-jacket-men', 'fissile-sv-down-jacket-men', 'thorium-jacket-women'])
      expect(at(s)).toBe(79_000);
    for (const s of ['atom-sl-hoody-women', 'beta-sl-jacket-outlet-men', 'sabre-sv-jacket-men', 'altira-cropped-jacket-women', 'gamma-hoody-women', 'selection-jacket-men'])
      expect(at(s)).toBe(49_000);
    expect(at('atom-hoody-men', 300_000)).toBe(49_000);
  });

  it('자료가 없는 브랜드·품목은 2026-11-16 표 그대로다', async () => {
    const { competitorShippingKrw } = await import('@/lib/shipping');
    expect(competitorShippingKrw('', 'bag', 400_000)).toBe(49_000);
    expect(competitorShippingKrw('', 'bag', 400_100)).toBe(79_000);
    expect(competitorShippingKrw('polo', 'outerwear', 458_300)).toBe(79_000);
  });

  it('구간이 빈틈없이 이어지고, 판매가가 오르면 배송비가 내려가지 않는다', async () => {
    const { competitorShippingKrw, shippingPriceBands } = await import('@/lib/shipping');
    for (const b of ['arcteryx', 'canada-goose', 'coach', 'polo', 'lululemon', 'alo', 'nobis', 'tumi']) {
      for (const c of ['top', 'bottom', 'outerwear', 'bag', 'accessory']) {
        const bands = shippingPriceBands(b, c);
        expect(bands[0]![0]).toBe(0);
        expect(bands.at(-1)![1]).toBe(Number.MAX_SAFE_INTEGER);
        bands.slice(1).forEach(([lo], i) => {
          expect(lo).toBe(bands[i]![1] + 100);
          expect(competitorShippingKrw(b, c, lo)).toBeGreaterThan(competitorShippingKrw(b, c, bands[i]![1]));
        });
      }
    }
  });
});
