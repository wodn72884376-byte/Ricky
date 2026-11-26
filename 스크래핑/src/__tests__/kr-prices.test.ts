import { describe, expect, it } from 'vitest';
import { hiddenNormalPrice } from '../adapters/generic.ts';
import { caCodesOf } from '../details/kr-prices.ts';

describe('한국 공식몰 정발가 (2026-11-16)', () => {
  it('랄프로렌 한국 — 숨은 정상가 입력값을 읽는다', () => {
    const html = '<input class="js-product-normal-prices" type="hidden" value="369000.0 - 369000.0">';
    expect(hiddenNormalPrice(html, 'KRW')).toBe(369000);
  });

  it('범위면 높은 쪽 · 원화가 아니면 읽지 않는다', () => {
    const html = '<input class="js-product-normal-prices" type="hidden" value="289000.0 - 329000.0">';
    expect(hiddenNormalPrice(html, 'KRW')).toBe(329000);
    expect(hiddenNormalPrice(html, 'CAD')).toBeNull();
    expect(hiddenNormalPrice('<p>no price</p>', 'KRW')).toBeNull();
  });

  it('상품 주소와 색상별 주소에서 캐나다 상품코드를 모은다', () => {
    const p = {
      officialUrl: 'https://ca.coach.com/en/products/brooklyn-shoulder-bag-28/CDZ42.html',
      variants: [{ officialUrl: 'https://ca.coach.com/en/products/brooklyn-shoulder-bag-28/CDZ42.html' }, { officialUrl: null }],
    };
    expect(caCodesOf('coach', p)).toEqual(['CDZ42']);
    expect(caCodesOf('polo', { officialUrl: 'https://www.ralphlauren.ca/men-clothing/bi-swing-jacket/1594.html', variants: [] })).toEqual(['1594']);
  });
});
