import { describe, expect, it } from 'vitest';
import { latestReportTag, reportsToPrune, summarizeReport, type StockSnapshot } from './stock-report';

describe('latestReportTag', () => {
  it('json 과 html 이 둘 다 있는 가장 최근 회차', () => {
    expect(
      latestReportTag([
        '재고-20261005221810.json', '재고-20261005221810.html',
        '재고-20261006041835.json', '재고-20261006041835.html',
        '재고-20261006041835.md', '연동-20261007000000.json',
      ]),
    ).toBe('20261006041835');
  });

  it('한쪽만 남은 회차(수집 도중 죽음)는 건너뛴다', () => {
    expect(
      latestReportTag(['재고-20261005221810.json', '재고-20261005221810.html', '재고-20261006041835.json']),
    ).toBe('20261005221810');
  });

  it('없으면 null', () => {
    expect(latestReportTag(['watch.log', '재고-20260904042136.md'])).toBeNull();
  });
});

describe('summarizeReport', () => {
  const snap: StockSnapshot = {
    meta: { startedAt: '2026-10-06T04:14:57.720Z', tag: '20261006041835', collector: '노트북', missing: [{}, {}], alerts: ['캐나다구스: 상품 20건 → 1건'] },
    results: [
      { brand: 'arcteryx', rows: [{ availability: 'in_stock' }, { availability: 'low_stock' }] },
      { brand: 'arcteryx', rows: [{ availability: 'out_of_stock' }, { availability: 'discontinued' }] },
      { brand: 'polo', rows: [{ availability: 'unknown' }] },
      // 실패한 상품의 행은 세지 않는다 — 리포트 본문도 그렇게 그린다
      { brand: 'canadagoose', error: '로그인 화면으로 넘어갔다', rows: [{ availability: 'in_stock' }] },
    ],
    events: [{}, {}, {}],
  };

  it('화면 머리의 숫자', () => {
    expect(summarizeReport(snap)).toEqual({
      products: 3,
      failed: 1,
      missing: 2,
      cells: 5,
      inStock: 1,
      lowStock: 1,
      outOfStock: 2,
      unknown: 1,
      events: 3,
      alerts: ['캐나다구스: 상품 20건 → 1건'],
      brands: { arcteryx: 2, polo: 1 },
      collector: '노트북',
    });
  });

  it('경고가 없던 옛 스냅샷도 읽는다', () => {
    const old = { ...snap, meta: { startedAt: snap.meta.startedAt, tag: snap.meta.tag } };
    expect(summarizeReport(old).alerts).toEqual([]);
    expect(summarizeReport(old).missing).toBe(0);
    // 컴퓨터 이름을 찍기 전 회차 — 지어내지 않는다
    expect(summarizeReport(old).collector).toBeNull();
  });
});

describe('reportsToPrune', () => {
  it('최근 keep 개만 남기고 나머지', () => {
    expect(reportsToPrune(['20261003030421', '20261006041835', '20261005221810'], 2)).toEqual(['20261003030421']);
  });
  it('keep 이하이면 지울 것 없음', () => {
    expect(reportsToPrune(['20261006041835'], 30)).toEqual([]);
  });
});
