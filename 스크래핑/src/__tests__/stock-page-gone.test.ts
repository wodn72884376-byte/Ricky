import { describe, expect, it } from 'vitest';
import { captureToStock, looksLikeNotFound, mergeProductStock, PAGE_GONE_REASON } from '../stock/import.ts';
import type { ProductStock, StockRow } from '../stock/types.ts';

/*
 * 실측(2026-11-07): 캐나다구스 Freestyle Crew Vest 가 404 를 돌려줬는데, 10월 수집분과 합쳐져
 * 리포트에 '404 Not Found' 라는 상품이 재고 28/41 로 실렸다.
 */
const URL = 'https://www.canadagoose.com/ca/en/pr/freestyle-crew-vest-2054M.html?Color=63';
const ORG_LD = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: 'Canada Goose Inc.' });

describe('looksLikeNotFound', () => {
  it('공식몰 404 제목을 알아본다', () => {
    expect(looksLikeNotFound('404 Not Found | Canada Goose')).toBe(true);
    expect(looksLikeNotFound('Page Not Found – Nobis')).toBe(true);
  });
  it('상품 제목은 404 로 보지 않는다', () => {
    expect(looksLikeNotFound('Freestyle Crew Vest | Canada Goose')).toBe(false);
    expect(looksLikeNotFound('Model 404 Backpack | TUMI')).toBe(false);
    expect(looksLikeNotFound('')).toBe(false);
    expect(looksLikeNotFound(null)).toBe(false);
  });
});

describe('404 페이지 수집분', () => {
  const gone = captureToStock({
    v: 2,
    url: URL,
    title: '404 Not Found | Canada Goose',
    capturedAt: '2026-11-07T19:38:00.000Z',
    jsonld: [ORG_LD],
  } as never);

  it('페이지 없음으로 실패하고, 제목을 상품명으로 쓰지 않는다', () => {
    expect(gone.error).toBe(PAGE_GONE_REASON);
    expect(gone.rows).toEqual([]);
    expect(gone.productName).not.toMatch(/404/);
  });

  it('가장 새 캡처가 404 면 옛 재고를 끌어오지 않고 이름만 빌린다', () => {
    const row = { colour: 'Black', size: { label: 'M' }, availability: 'in_stock', checkedAt: '2026-10-14T06:14:49.131Z' } as unknown as StockRow;
    const old: ProductStock = {
      brand: 'canadagoose',
      productUrl: URL,
      productName: 'Freestyle Crew Vest',
      productCode: '2054M',
      rows: [row],
      error: null,
      checkedAt: '2026-10-14T06:14:49.131Z',
    };
    const merged = mergeProductStock([old, gone]);
    expect(merged.rows).toEqual([]);
    expect(merged.error).toBe(PAGE_GONE_REASON);
    expect(merged.productName).toBe('Freestyle Crew Vest');
    expect(merged.productCode).toBe('2054M');
  });

  it('404 뒤에 다시 읽히면 새 재고가 이긴다 — 일시적인 404 에 갇히지 않는다', () => {
    const row = { colour: 'Black', size: { label: 'M' }, availability: 'in_stock', checkedAt: '2026-11-08T00:00:00.000Z' } as unknown as StockRow;
    const back: ProductStock = { ...gone, productName: 'Freestyle Crew Vest', rows: [row], error: null, checkedAt: '2026-11-08T00:00:00.000Z' };
    const merged = mergeProductStock([gone, back]);
    expect(merged.error).toBeNull();
    expect(merged.rows).toHaveLength(1);
  });
});

describe('빈 캡처·차단 캡처의 이름 (실측 2026-11-20 룰루레몬)', () => {
  const LULU = 'https://shop.lululemon.com/en-ca/p/flannel-jacket/fzed06nf3n?color=79451';
  const row = { sku: '160081567', colour: 'Heathered Black', size: { label: 'S' }, availability: 'in_stock', checkedAt: '2026-11-19T21:46:45.242Z' } as unknown as StockRow;
  const good: ProductStock = {
    brand: 'lululemon',
    productUrl: LULU,
    productName: 'Insulated Flannel Jacket',
    productCode: 'fzed06nf3n',
    rows: [row],
    error: null,
    checkedAt: '2026-11-19T21:46:45.242Z',
  };

  it('가장 새 캡처가 비어 있으면 재고가 읽힌 캡처의 이름을 쓴다', () => {
    const empty: ProductStock = { ...good, productName: 'fzed06nf3n', productCode: null, rows: [], error: '상품 데이터 없음', checkedAt: '2026-11-20T03:47:28.258Z' };
    const merged = mergeProductStock([good, empty]);
    expect(merged.productName).toBe('Insulated Flannel Jacket');
    expect(merged.productCode).toBe('fzed06nf3n');
    expect(merged.rows).toHaveLength(1);
  });

  it("차단 페이지('Access Denied')를 상품명으로 쓰지 않는다", () => {
    const denied: ProductStock = { ...good, productName: 'Access Denied', rows: [], error: '상품 데이터 없음', checkedAt: '2026-11-20T03:47:28.258Z' };
    expect(mergeProductStock([denied, good]).productName).toBe('Insulated Flannel Jacket');
  });
});
