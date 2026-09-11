import { describe, expect, it } from 'vitest';

import { collectorSource } from '../stock/bookmarklet.ts';
import { isSizeLink, pickUnknown } from '../stock/colours.ts';
import type { BatchItem } from '../stock/bookmarklet.ts';

const PR = 'https://www.canadagoose.com/ca/en/pr';

const item = (url: string, colours: { label: string | null; url: string }[]): BatchItem => ({
  url,
  title: '',
  jsonld: [],
  colourUrls: colours,
});

/*
 * 색상이 곧 주소인 브랜드는 주소 하나에 색상 하나뿐이다. 알려 주지 않으면
 * 색상 한두 개로 등록이 끝나고 아무 표시가 없다 — 실측: 캐나다구스 3상품·TUMI 3상품.
 */
describe('모르는 색상 주소 고르기', () => {
  it('카탈로그가 아는 주소는 빼고 남긴다', () => {
    const have = `${PR}/shelburne-parka-3802W.html?Color=9061`;
    const New = `${PR}/shelburne-parka-3802W.html?Color=9955`;
    const out = pickUnknown(
      [item(have, [{ label: 'Black', url: have }, { label: 'Elderberry', url: New }])],
      [have],
    );
    expect(out).toEqual([{ label: 'Elderberry', url: New, from: have }]);
  });

  it('지금 보고 있던 주소 자신도 뺀다', () => {
    const here = `${PR}/mystique-parka-3035W.html`;
    expect(pickUnknown([item(here, [{ label: 'Black', url: here }])], [])).toEqual([]);
  });

  it('여러 캡처에 같은 색상이 나와도 한 번만 센다', () => {
    const a = `${PR}/x-1.html`;
    const b = `${PR}/x-2.html`;
    const c = `${PR}/x-3.html`;
    const out = pickUnknown(
      [item(a, [{ label: 'Navy', url: c }]), item(b, [{ label: 'Navy', url: c }])],
      [],
    );
    expect(out).toHaveLength(1);
  });

  /*
   * canonicalUrl 을 쓰면 안 되는 이유. 그건 재고를 상품 단위로 묶으려고 쿼리를 떼는데,
   * 캐나다구스는 **쿼리가 곧 색상**이라 떼는 순간 모든 색상이 한 주소가 된다.
   */
  it('쿼리만 다른 주소를 서로 다른 색상으로 본다', () => {
    const base = `${PR}/langford-parka-2052M.html`;
    const out = pickUnknown(
      [item(`${base}?Color=61`, [
        { label: 'Black', url: `${base}?Color=9061` },
        { label: 'Limestone', url: `${base}?Color=432` },
      ])],
      [`${base}?Color=61`],
    );
    expect(out.map((c) => c.label)).toEqual(['Black', 'Limestone']);
  });

  it('색상 주소를 안 실어 온 캡처는 아무것도 내지 않는다', () => {
    expect(pickUnknown([{ url: `${PR}/y.html`, title: '', jsonld: [] }], [])).toEqual([]);
  });
});


/*
 * 실측 2026-09-03: 48건이 잡혔는데 절반이 사이즈였다. 캐나다구스 사이즈 스와치도
 * 주소에 색상을 달고 다닌다 — `?Color=9394&Size=XS`. 색상 목록이 사이즈로 채워지면
 * 그걸 신규상품.txt 에 넣는 순간 같은 색상을 사이즈 수만큼 다시 받는다.
 */
describe('사이즈 링크는 색상이 아니다', () => {
  function readColourLinks(doc: unknown) {
    const fn = new Function(`${collectorSource()}; return readColourLinks;`)() as (
      d: unknown,
      w: unknown,
    ) => { label: string | null; url: string }[];
    return fn(doc, {
      location: { href: `${PR}/shelburne-parka-3802WT.html`, origin: 'https://www.canadagoose.com' },
    });
  }

  const link = (href: string, label: string) => ({
    href,
    className: '',
    textContent: label,
    getAttribute: (k: string) => (k === 'aria-label' ? label : null),
  });

  it('Size 가 붙은 주소는 버린다', () => {
    const doc = {
      querySelectorAll: (q: string) =>
        q === 'a[href]'
          ? [
              link(`${PR}/shelburne-parka-3802WT.html?Color=9394&Size=XS`, 'XS'),
              link(`${PR}/shelburne-parka-3802WT.html?Color=9856`, 'Lucent Rose'),
            ]
          : [],
    };
    expect(readColourLinks(doc).map((c) => c.label)).toEqual(['Lucent Rose']);
  });

  it('이름이 사이즈처럼 생겼으면 버린다 — 주소에 Size 가 없어도', () => {
    const doc = {
      querySelectorAll: (q: string) =>
        q === 'a[href]' ? [link(`${PR}/x.html?Color=1`, '2XS')] : [],
    };
    expect(readColourLinks(doc)).toEqual([]);
  });
});


/*
 * 수집기에서도 거르지만 **이미 받아 둔 캡처**에는 사이즈가 남아 있다.
 * 읽는 쪽에서도 걸러야 지난 회차 파일이 목록을 더럽히지 않는다(실측: 48건 중 절반).
 */
describe('이미 받아 둔 캡처의 사이즈 링크', () => {
  it('Size 파라미터가 있으면 사이즈다', () => {
    expect(isSizeLink({ label: 'XS', url: `${PR}/x.html?Color=9394&Size=XS` })).toBe(true);
  });

  it('이름이 사이즈면 사이즈다', () => {
    expect(isSizeLink({ label: '2XS', url: `${PR}/x.html?Color=1` })).toBe(true);
  });

  it('색상 이름은 통과한다', () => {
    expect(isSizeLink({ label: 'Lucent Rose', url: `${PR}/x.html?Color=9856` })).toBe(false);
  });

  it('목록에서 사이즈를 빼고 센다', () => {
    const out = pickUnknown(
      [
        item(`${PR}/a.html`, [
          { label: 'XS', url: `${PR}/a.html?Color=9394&Size=XS` },
          { label: 'Terra', url: `${PR}/a.html?Color=9842` },
        ]),
      ],
      [],
    );
    expect(out.map((c) => c.label)).toEqual(['Terra']);
  });
});
