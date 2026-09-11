import { describe, expect, it } from 'vitest';

import { pruneCaptures, pruneRunArtefacts } from '../stock/retention.ts';

/*
 * 실측 2026-09-04: `data/` 가 266건 100MB, 다운로드 폴더에 캡처 31건 12MB 였다.
 * 용량보다 무서운 건 캡처 쪽이다 — 회차마다 **전부** 다시 읽히므로 사흘 전 값이
 * 지금 재고에 섞이고, 고친 값이 옛 캡처에 덮여 되살아난다.
 */
describe('회차 산출물 정리', () => {
  const run = (stamp: string) => [`재고-${stamp}.html`, `재고-${stamp}.csv`, `재고-${stamp}.json`, `연동-${stamp}.json`];

  it('한 회차의 파일은 함께 남는다 — 파일 수로 자르면 링크가 깨진다', () => {
    const names = [...run('20260901010101'), ...run('20260904033048')];
    const { keep, drop } = pruneRunArtefacts(names, 1);
    expect(keep.sort()).toEqual(run('20260904033048').sort());
    expect(drop.sort()).toEqual(run('20260901010101').sort());
  });

  it('최근 회차부터 남긴다', () => {
    const names = ['20260901010101', '20260902020202', '20260904033048'].flatMap(run);
    const { drop } = pruneRunArtefacts(names, 2);
    expect(drop.every((n) => n.includes('20260901010101'))).toBe(true);
  });

  /*
   * `제품상세-*` 는 회차 산출물이 아니라 **누적해서 합쳐 읽는 원본**이다.
   * 지우면 아크테릭스 고시 항목이 사라지고, 그건 되돌릴 수 없다.
   */
  it('우리 회차 이름이 아닌 것은 손대지 않는다', () => {
    const names = [
      ...run('20260901010101'),
      '제품상세-20260829225502.json',
      'index.html',
      'watch.log',
      'supplier-urls.json',
      '가족사진.jpg',
    ];
    const { drop } = pruneRunArtefacts(names, 0);
    expect(drop.every((n) => n.startsWith('재고-') || n.startsWith('연동-'))).toBe(true);
  });

  it('남길 회차가 0 이어도 최신 하나는 남긴다 — 대조 기준이 사라지면 안 된다', () => {
    const names = ['20260901010101', '20260904033048'].flatMap(run);
    const { keep } = pruneRunArtefacts(names, 0);
    expect(keep.every((n) => n.includes('20260904033048'))).toBe(true);
  });
});

describe('수집 파일 정리 — 개수가 아니라 주소의 덮임으로 자른다', () => {
  /*
   * 실측 사고 2026-09-04. "최근 3건만 남긴다"로 만들었더니, 캐나다구스 20건·룰루레몬
   * 4건이 든 캡처가 랄프로렌만 든 새 캡처 3건에 밀려 지워졌다. 다음 회차에서 두 브랜드가
   * 통째로 사라진다. 캡처는 같은 것을 다시 찍은 스냅샷이 아니다 — 파일마다 담긴 주소가 다르다.
   */
  const cap = (stamp: number, urls: string[] | null) => ({
    name: `ricky-stock-${stamp}.json`,
    urls,
  });
  const CG = 'https://www.canadagoose.com/ca/en/a-2080M.html';
  const LULU = 'https://shop.lululemon.com/en-ca/p/x/_/prod1';
  const RL = 'https://www.ralphlauren.ca/x/625239.html';

  it('새 파일에 없는 주소를 가진 옛 파일은 남는다', () => {
    // 바로 이 사고였다. 랄프로렌 캡처 3건이 새로 생겨도 캐나다구스·룰루레몬은 남아야 한다.
    const { keep, drop } = pruneCaptures([
      cap(100, [CG, LULU]),
      cap(200, [RL]),
      cap(300, [RL]),
    ]);
    expect(keep).toContain('ricky-stock-100.json');
    // 200 은 300 이 같은 주소를 덮었으니 할 일이 끝났다.
    expect(drop).toEqual(['ricky-stock-200.json']);
  });

  it('주소가 전부 새 파일에 덮이면 지운다', () => {
    const { keep, drop } = pruneCaptures([cap(100, [RL]), cap(200, [RL])]);
    expect(keep).toEqual(['ricky-stock-200.json']);
    expect(drop).toEqual(['ricky-stock-100.json']);
  });

  it('일부만 덮였으면 남긴다 — 나머지 한 주소가 사라지면 안 된다', () => {
    const { drop } = pruneCaptures([cap(100, [RL, CG]), cap(200, [RL])]);
    expect(drop).toEqual([]);
  });

  it('쿼리로 색상이 갈린 주소도 각각 센다', () => {
    // 캐나다구스는 색상이 곧 주소다. 쿼리를 떼고 세면 색상 하나만 남기고 지운다.
    const { drop } = pruneCaptures([
      cap(100, [`${CG}?Color=9061`]),
      cap(200, [`${CG}?Color=1234`]),
    ]);
    expect(drop).toEqual([]);
  });

  it('읽지 못한 파일은 지우지 않는다 — 무엇이 들었는지 모른다', () => {
    const { drop } = pruneCaptures([cap(100, null), cap(200, [RL])]);
    expect(drop).toEqual([]);
  });

  it('다운로드 폴더의 남의 파일은 건드리지 않는다', () => {
    const { keep, drop } = pruneCaptures([
      { name: '보고서.xlsx', urls: null },
      { name: 'ricky-북마클릿-설치.html', urls: null },
      cap(1, [RL]),
    ]);
    expect(drop).toEqual([]);
    expect(keep).toEqual(['ricky-stock-1.json']);
  });

  it('하나뿐이면 지우지 않는다', () => {
    expect(pruneCaptures([cap(1, [RL])]).drop).toEqual([]);
  });
});
