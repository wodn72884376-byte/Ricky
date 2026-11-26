import { describe, expect, it } from 'vitest';
import { extensionQueueNotes, findRegistered, normalizeOfficialUrl, parseIntakeLines } from '@/lib/admin/intake';

describe('공식몰 URL 등록 — 넣기 전에 거른다', () => {
  it('코치는 서버, 룰루레몬·폴로는 확장으로 받는다', () => {
    const r = parseIntakeLines(
      'https://ca.coach.com/en/products/teri/CCU00.html\nhttps://shop.lululemon.com/en-ca/p/x/_/prod1\nhttps://www.ralphlauren.ca/men-clothing-sweaters/x/100066198.html',
    );
    expect(r.map((l) => (l.ok ? `${l.brand}:${l.mode}` : 'x'))).toEqual(['coach:server', 'lululemon:extension', 'polo:extension']);
  });

  it('브랜드와 받는 방법을 읽는다', () => {
    const r = parseIntakeLines(
      [
        'https://outlet.arcteryx.com/ca/en/shop/mens/sabre-sv-jacket-9910',
        'https://www.canadagoose.com/ca/en/crofton-hoodie-2226M.html',
        'https://www.tumi.ca/en/search-backpack-0142481.html',
        'https://nobis.com/products/alta-mens-jacket',
      ].join('\n'),
    );
    expect(r.map((l) => (l.ok ? `${l.brand}:${l.mode}` : 'x'))).toEqual([
      'arcteryx:server',
      'canadagoose:extension',
      'tumi:bookmarklet',
      'nobis:server',
    ]);
  });

  it('지원하지 않는 브랜드·다른 사이트·http 는 이유와 함께 거절한다', () => {
    const r = parseIntakeLines('https://ca.tommy.com/en/x\nhttps://example.com/a\nhttp://arcteryx.com/x\n아무말');
    expect(r.every((l) => !l.ok)).toBe(true);
    expect(r[0]).toMatchObject({ ok: false, reason: expect.stringContaining('Tommy Hilfiger는 아직') });
    expect(r[1]).toMatchObject({ ok: false, reason: expect.stringContaining('공식몰 주소가 아닙니다') });
  });

  it('빈 줄과 중복을 건너뛰고 추적 쿼리·#을 뗀다', () => {
    const r = parseIntakeLines('\nhttps://arcteryx.com/ca/en/shop/a?utm_source=x#top\n\nhttps://arcteryx.com/ca/en/shop/a\n');
    expect(r).toEqual([{ ok: true, url: 'https://arcteryx.com/ca/en/shop/a', brand: 'arcteryx', mode: 'server' }]);
  });

  it('색상을 가르는 쿼리는 남긴다', () => {
    expect(normalizeOfficialUrl('https://nobis.com/products/a?variant=123&utm_medium=y')).toBe('https://nobis.com/products/a?variant=123');
  });
});

describe('findRegistered — 이미 등록된 상품의 주소', () => {
  const products = [
    { slug: 'polo-full-zip', name: 'Cable-Knit Cotton Full-Zip Sweater', urls: ['https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-full-zip-sweater/634135.html'] },
    { slug: 'cg-garson', name: 'Garson Vest', urls: ['https://www.canadagoose.com/en-ca/products/garson-vest-black-disc-2081mb?variant=1'] },
  ];

  it('검색 꼬리·끝 / 가 달라도 같은 페이지다', () => {
    const url = normalizeOfficialUrl(
      'https://www.ralphlauren.ca/men-clothing-sweaters/cable-knit-cotton-full-zip-sweater/634135.html/?q=zip&start=1#lang=en_CA',
    )!;
    expect(findRegistered(url, products)?.slug).toBe('polo-full-zip');
  });

  it('색상을 고르는 주소는 색상까지 같아야 같다 — 다른 색상은 새로 받을 수 있다', () => {
    expect(findRegistered('https://www.canadagoose.com/en-ca/products/garson-vest-black-disc-2081mb?variant=1', products)?.slug).toBe('cg-garson');
    expect(findRegistered('https://www.canadagoose.com/en-ca/products/garson-vest-black-disc-2081mb?variant=2', products)).toBeNull();
  });

  it('처음 보는 주소', () => {
    expect(findRegistered('https://www.ralphlauren.ca/x/y/999999.html', products)).toBeNull();
  });
});

describe('extensionQueueNotes — 확장 대기 순번', () => {
  const req = (id: string, brand: string, minute: number) => ({
    id, brand_slug: brand, created_at: `2026-11-15T06:${String(minute).padStart(2, '0')}:00+00:00`,
  });

  it('브랜드별로 들어온 순서대로 세고, 회차당 몫을 넘으면 다음 회차로 미룬다', () => {
    const notes = extensionQueueNotes([req('l3', 'lululemon', 3), req('l1', 'lululemon', 1), req('l2', 'lululemon', 2), req('p1', 'polo', 5)], 2);
    expect(notes.get('l1')).toBe('다음 확장 수집 때 받아옵니다 (대기 3건 중 1번째).');
    expect(notes.get('l2')).toBe('다음 확장 수집 때 받아옵니다 (대기 3건 중 2번째).');
    expect(notes.get('l3')).toBe('확장 수집 2회차째에 받아옵니다 (대기 3건 중 3번째 · 회차당 2건).');
    expect(notes.get('p1')).toBe('다음 확장 수집 때 받아옵니다 (대기 1건 중 1번째).');
  });

  it('확장으로 받지 않는 브랜드(북마클릿 등)는 순번을 매기지 않는다', () => {
    expect(extensionQueueNotes([req('t1', 'tumi', 1)]).size).toBe(0);
  });
});
