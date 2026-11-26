import { describe, expect, it } from 'vitest';
import { mkdtemp, readdir, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { adoptStrayCaptures, captureEpochFromHead } from '../stock/adopt.ts';

const CAPTURE = (at: string) =>
  JSON.stringify({ v: 2, source: 'extension', url: 'chrome-extension://ricky', title: 'RICKY 확장 수집', capturedAt: at, jsonld: [], batch: [] });

describe('captureEpochFromHead — 이름이 아니라 내용으로 알아본다', () => {
  it('확장 수집 파일의 수집 시각을 읽는다', () => {
    expect(captureEpochFromHead(CAPTURE('2026-11-07T00:55:05.151Z'))).toBe(Date.parse('2026-11-07T00:55:05.151Z'));
  });
  it('수집 파일이 아니면 null', () => {
    expect(captureEpochFromHead('{"name":"package","version":"1.0.0"}')).toBeNull();
    expect(captureEpochFromHead('{"v":2,"capturedAt":"2026-11-07T00:00:00Z"}')).toBeNull(); // jsonld 없음
    expect(captureEpochFromHead('[1,2,3]')).toBeNull();
    expect(captureEpochFromHead('{"v":2,"jsonld":[],"capturedAt":"언제"}')).toBeNull();
  });
});

describe('adoptStrayCaptures — 크롬이 이름을 바꿔 저장한 파일을 건져 온다', () => {
  async function setup() {
    const root = await mkdtemp(join(tmpdir(), 'adopt-'));
    const cap = join(root, '재고수집');
    const old = new Date(Date.now() - 60_000);
    const put = async (name: string, body: string) => {
      await writeFile(join(root, name), body);
      await utimes(join(root, name), old, old);
    };
    return { root, cap, put };
  }

  it('"다운로드 (5).json" 을 수집 시각 이름으로 재고수집 폴더에 옮긴다', async () => {
    const { root, cap, put } = await setup();
    await put('다운로드 (5).json', CAPTURE('2026-11-07T00:55:05.151Z'));
    const moved = await adoptStrayCaptures(root, cap);
    const epoch = Date.parse('2026-11-07T00:55:05.151Z');
    expect(moved).toEqual([{ from: '다운로드 (5).json', to: `ricky-stock-${epoch}.json` }]);
    expect(await readdir(cap)).toEqual([`ricky-stock-${epoch}.json`]);
    expect(await readdir(root)).toEqual(['재고수집']);
  });

  it('이름이 맞는 예전 파일도 옮기고, 수집 파일이 아닌 JSON 은 건드리지 않는다', async () => {
    const { root, cap, put } = await setup();
    await put('ricky-stock-1791947691162.json', CAPTURE('2026-10-14T03:14:51Z'));
    await put('package.json', '{"name":"x"}');
    await put('메모.txt', 'hello');
    await adoptStrayCaptures(root, cap);
    expect(await readdir(cap)).toEqual(['ricky-stock-1791947691162.json']);
    expect((await readdir(root)).sort()).toEqual(['package.json', '메모.txt', '재고수집']);
  });

  it('같은 시각 파일이 둘이면 겹치지 않게 1ms 민다', async () => {
    const { root, cap, put } = await setup();
    await put('다운로드 (1).json', CAPTURE('2026-11-07T00:00:00.000Z'));
    await put('다운로드 (2).json', CAPTURE('2026-11-07T00:00:00.000Z'));
    await adoptStrayCaptures(root, cap);
    const e = Date.parse('2026-11-07T00:00:00.000Z');
    expect((await readdir(cap)).sort()).toEqual([`ricky-stock-${e + 1}.json`, `ricky-stock-${e}.json`].sort());
  });

  it('막 생긴 파일은 다음 회차로 미룬다 — 크롬이 다 쓰기 전에 옮기지 않는다', async () => {
    const { root, cap } = await setup();
    await writeFile(join(root, '다운로드 (9).json'), CAPTURE('2026-11-07T00:00:00Z'));
    expect(await adoptStrayCaptures(root, cap)).toEqual([]);
  });
});
