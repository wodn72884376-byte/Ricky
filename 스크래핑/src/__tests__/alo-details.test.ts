/**
 * 알로는 재고를 서버가 Shopify `.js` 로 읽고, 소재·취급(FABRICATION)만 브라우저에서 읽는다 (2026-12-23).
 * 확장이 연 알로 페이지가 재고로 들어가면 축 없는 JSON-LD 때문에 틀린 줄이 생긴다.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BRANDS } from '../config/brands.ts';
import { importCaptures } from '../stock/import.ts';
import { CAPTURE_FILE_PREFIX } from '../stock/bookmarklet.ts';

let dir = '';
afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });

const aloProduct = JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', name: 'Accolade Straight Leg Sweatpant', sku: 'U5012RG',
  offers: [{ '@type': 'Offer', price: '168', priceCurrency: 'CAD', availability: 'https://schema.org/InStock' }],
});

describe('알로 — 고시만 브라우저로', () => {
  it('브랜드 설정: 재고는 서버(http·shopify), 고시는 브라우저', () => {
    expect(BRANDS.alo.ca.detailsViaBrowser).toBe(true);
    expect(BRANDS.alo.ca.transport).toBe('http');
    expect(BRANDS.alo.ca.automation).toBeUndefined();
  });

  it('확장이 연 알로 페이지는 재고 결과에 들어가지 않는다', async () => {
    dir = await mkdtemp(join(tmpdir(), 'ricky-alo-'));
    await writeFile(
      join(dir, `${CAPTURE_FILE_PREFIX}1.json`),
      JSON.stringify({
        v: 2, source: 'extension', url: 'chrome-extension://ricky', title: 'RICKY 확장 수집',
        capturedAt: '2026-12-23T10:00:00Z', jsonld: [], targetsFp: 'f',
        batch: [{ url: 'https://www.aloyoga.com/en-ca/products/u5012rg-accolade-straight-leg-sweatpant-midnight-green', title: 'Accolade', jsonld: [aloProduct] }],
      }),
    );
    const stocks = await importCaptures(dir);
    expect(stocks.filter((s) => s.brand === 'alo')).toEqual([]);
  });
});
