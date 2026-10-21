import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { contributionsOf, pruneCaptures, pruneRunArtefacts, readCaptureFiles } from '../stock/retention.ts';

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

describe('수집 파일 정리 — 기여가 덮였을 때만 지운다', () => {
  /*
   * 두 번 틀렸다.
   *   1) "최근 3건만" — 캐나다구스 20건·룰루레몬 4건이 든 캡처가 랄프로렌 캡처 3건에
   *      밀려 지워졌다(실측 2026-09-04). 개수로 세면 브랜드가 통째로 사라진다.
   *   2) "주소로" — 쿼리를 떼고 세서 캐나다구스 `?Color=9061` 과 `?Color=9063` 이
   *      한 주소가 됐다. 그런데 **그 시험은 정규화를 건너뛰고** 함수에 주소를 바로 넣어서
   *      통과했다. 그래서 여기서는 실제 파일을 써서 실제 경로로 읽는다.
   */
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ricky-retention-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const write = async (stamp: number, batch: object[]) =>
    writeFile(
      join(dir, `ricky-stock-${stamp}.json`),
      JSON.stringify({ v: 2, url: 'x', title: '', capturedAt: '', jsonld: [], batch }),
    );
  const item = (url: string, extra: object = {}) => ({ url, title: '', jsonld: ['{}'], ...extra });
  const prune = async () => pruneCaptures(await readCaptureFiles(dir, await readdir(dir)));

  const CG = 'https://www.canadagoose.com/ca/en/pr/langford-parka-2052M.html';
  const LULU = 'https://shop.lululemon.com/en-ca/p/x/_/prod1';
  const RL = 'https://www.ralphlauren.ca/x/625239.html';

  it('새 파일에 없는 브랜드를 가진 옛 파일은 남는다 — 실측 사고 1', async () => {
    await write(100, [item(CG), item(LULU)]);
    await write(200, [item(RL)]);
    await write(300, [item(RL)]);
    const { keep, drop } = await prune();
    expect(keep).toContain('ricky-stock-100.json');
    // 200 은 300 이 같은 것을 다시 담았으니 할 일이 끝났다.
    expect(drop).toEqual(['ricky-stock-200.json']);
  });

  it('쿼리로 갈린 색상 주소는 다른 기여다 — 실측 사고 2', async () => {
    await write(100, [item(`${CG}?Color=9061`)]);
    await write(200, [item(`${CG}?Color=9063`)]);
    expect((await prune()).drop).toEqual([]);
  });

  it('주소가 같아도 화면 색상이 다르면 다른 기여다 — 색상을 바꿔 가며 찍은 단건 캡처', async () => {
    const dom = (colour: string) => ({
      dom: { selectedColour: colour, sizes: [{ label: 'S', available: true, selected: true }] },
    });
    await write(100, [item(RL, dom('Polo Black'))]);
    await write(200, [item(RL, dom('Hunter Navy'))]);
    expect((await prune()).drop).toEqual([]);
  });

  it('고시 항목을 가진 옛 파일은 새 파일이 고시 항목을 다시 담기 전까지 남는다', async () => {
    // 고시 항목은 필요할 때만 걷는다. 이 파일이 유일한 출처면 지우는 순간 disclosure 에서 빠진다.
    await write(100, [item(CG, { sections: [{ h: 'Material', t: 'Polyester' }] })]);
    await write(200, [item(CG)]);
    expect((await prune()).drop).toEqual([]);
  });

  it('같은 것을 다시 담은 새 파일이 오면 옛 파일을 지운다', async () => {
    await write(100, [item(CG), item(RL)]);
    await write(200, [item(RL), item(CG)]);
    const { keep, drop } = await prune();
    expect(keep).toEqual(['ricky-stock-200.json']);
    expect(drop).toEqual(['ricky-stock-100.json']);
  });

  it('전부 실패한 옛 파일은 기여가 없다 — 새 파일이 있으면 지운다', async () => {
    await write(100, [{ url: CG, title: '', jsonld: [], error: '시간 초과' }]);
    await write(200, [item(RL)]);
    expect((await prune()).drop).toEqual(['ricky-stock-100.json']);
  });

  it('가장 새 파일은 전부 실패여도 남긴다', async () => {
    await write(100, [item(RL)]);
    await write(200, [{ url: CG, title: '', jsonld: [], error: '시간 초과' }]);
    expect((await prune()).keep).toContain('ricky-stock-200.json');
  });

  it('읽지 못한 파일은 지우지 않는다 — 무엇이 들었는지 모른다', async () => {
    await writeFile(join(dir, 'ricky-stock-100.json'), '{깨진');
    await write(200, [item(RL)]);
    expect((await prune()).drop).toEqual([]);
  });

  it('다운로드 폴더의 남의 파일은 건드리지 않는다', async () => {
    await writeFile(join(dir, '보고서.xlsx'), 'x');
    await writeFile(join(dir, 'ricky-북마클릿-설치.html'), 'x');
    await write(1, [item(RL)]);
    const { keep, drop } = await prune();
    expect(drop).toEqual([]);
    expect(keep).toEqual(['ricky-stock-1.json']);
  });
});

describe('contributionsOf', () => {
  it('실패한 항목은 아무것도 기여하지 않는다', () => {
    expect(contributionsOf({ url: 'https://a.com/x', error: '시간 초과', jsonld: [] })).toEqual([]);
  });

  it('색상 전용 페이지에서 받아 온 것도 색상별 기여다', () => {
    const k = contributionsOf({
      url: 'https://www.ralphlauren.ca/x/625239.html',
      jsonld: ['{}'],
      colourJsonld: [{ colour: 'Polo Black' }, { colour: 'Hunter Navy' }],
    });
    expect(k.filter((x) => x.includes('|colour|'))).toHaveLength(2);
  });
});
