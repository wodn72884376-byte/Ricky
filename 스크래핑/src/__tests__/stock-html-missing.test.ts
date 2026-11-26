import { describe, expect, it } from 'vitest';

import { renderStockHtml } from '../stock/html.ts';

const meta = (missing: Parameters<typeof renderStockHtml>[2]['missing']) => ({
  startedAt: '2026-11-07T06:00:00Z',
  durationMs: 1000,
  comparedWith: null,
  missing,
});

describe('아직 못 받은 상품 — 북마클릿을 누를 페이지로 바로 간다', () => {
  it('공식몰 주소를 알면 상품명과 사유 칸에 그 페이지 링크를 단다', () => {
    const html = renderStockHtml([], [], meta([
      { brand: 'canadagoose', name: 'Crofton Hoodie', codes: ['2226M'], urls: ['https://www.canadagoose.com/ca/en/crofton-hoodie-2226M.html'] },
    ]));
    expect(html).toContain('href="https://www.canadagoose.com/ca/en/crofton-hoodie-2226M.html"');
    expect(html).toContain('아래 페이지를 열고 북마클릿을 누른다');
  });

  it('주소를 모르면 공식몰 검색 링크를 단다', () => {
    const html = renderStockHtml([], [], meta([
      { brand: 'tumi', name: 'Search Backpack', codes: ['0142481'], urls: [], searchUrl: 'https://www.tumi.ca/search?q=Search%20Backpack' },
    ]));
    expect(html).toContain('href="https://www.tumi.ca/search?q=Search%20Backpack"');
    expect(html).toContain('공식몰에서 «Search Backpack» 검색');
  });
});
