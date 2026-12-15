/*
 * 공식몰 404 → '페이지 없음' (2026-12-14).
 *
 * 실측: 알로는 색상마다 상품 주소가 따로라, 색상을 내리면 그 주소만 404 가 됐다
 * (Airlift Legging Dune Grass · Sway Bootcut Java Brown). '수집 실패'로만 남아 리포트에 쌓였다.
 * 404 만 단종 근거로 삼고, 차단(429)은 여전히 그냥 실패여야 한다 — 차단을 단종으로 적으면
 * 멀쩡한 상품이 내려간다.
 */
import { describe, expect, it, vi } from 'vitest';
import { HttpStatusError } from '../core/politeness.ts';

// vi.fn 은 쓰지 않는다 — 거부된 Promise 를 추적하려 붙인 처리기가 '처리 안 된 거부'로 잡힌다(Vitest 4)
let fail: () => Error = () => new Error('unset');
vi.mock('../core/fetcher.ts', async (orig) => ({
  ...(await orig<typeof import('../core/fetcher.ts')>()),
  fetchJson: async () => {
    throw fail();
  },
}));

const { checkProduct } = await import('../stock/check.ts');
const { PAGE_GONE_REASON } = await import('../stock/import.ts');

const URL = 'https://www.aloyoga.com/en-ca/products/w5766r-7-8-high-waist-airlift-legging-dune-grass';

describe('Shopify 상품 JSON 404', () => {
  it('404 면 페이지 없음으로 적고 gone 을 단다', async () => {
    fail = () => new HttpStatusError(404, `${URL}.js`);
    const r = await checkProduct('alo', URL);
    expect(r.gone).toBe(true);
    expect(r.error).toBe(PAGE_GONE_REASON);
    expect(r.rows).toEqual([]);
  });

  it('429(차단)는 그냥 수집 실패다 — 단종 근거가 아니다', async () => {
    fail = () => new HttpStatusError(429, `${URL}.js`);
    const r = await checkProduct('alo', URL);
    expect(r.gone).toBeUndefined();
    expect(r.error).not.toBe(PAGE_GONE_REASON);
  });

  it('시간 초과 같은 일반 오류도 그냥 실패다', async () => {
    fail = () => new Error('The operation was aborted due to timeout');
    const r = await checkProduct('alo', URL);
    expect(r.gone).toBeUndefined();
  });
});
