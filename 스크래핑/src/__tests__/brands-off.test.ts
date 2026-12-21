/**
 * 컴퓨터마다 브랜드를 나눠 수집할 때 (2026-12-20) — 가져오기가 확장 캡처의 brandsOff 를 읽는가.
 * 맡지 않은 브랜드를 '미수집' 으로 세면 리포트가 매 회차 거짓 경보를 낸다.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { importCaptures } from '../stock/import.ts';
import { CAPTURE_FILE_PREFIX } from '../stock/bookmarklet.ts';

let dir = '';
afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });

const capture = (capturedAt: string, brandsOff?: string[]) => ({
  v: 2, source: 'extension', url: 'chrome-extension://ricky', title: 'RICKY 확장 수집',
  capturedAt, jsonld: [], targetsFp: 'f', ...(brandsOff ? { brandsOff } : {}),
  batch: [{ url: 'https://www.canadagoose.com/ca/en/pr/x-1.html', jsonld: [], error: '시험' }],
});

describe('importCaptures — brandsOff', () => {
  it('가장 새 확장 캡처의 설정을 따른다', async () => {
    dir = await mkdtemp(join(tmpdir(), 'ricky-off-'));
    await writeFile(join(dir, `${CAPTURE_FILE_PREFIX}1.json`), JSON.stringify(capture('2026-12-20T01:00:00Z', ['polo'])));
    await writeFile(join(dir, `${CAPTURE_FILE_PREFIX}2.json`), JSON.stringify(capture('2026-12-20T03:00:00Z', ['lululemon'])));
    const off = new Set<string>();
    await importCaptures(dir, { brandsOff: off });
    expect([...off]).toEqual(['lululemon']);
  });

  it('옛 확장(설정 없음)이면 아무것도 끄지 않는다', async () => {
    dir = await mkdtemp(join(tmpdir(), 'ricky-off-'));
    await writeFile(join(dir, `${CAPTURE_FILE_PREFIX}1.json`), JSON.stringify(capture('2026-12-20T01:00:00Z')));
    const off = new Set<string>();
    await importCaptures(dir, { brandsOff: off });
    expect(off.size).toBe(0);
  });
});

describe('albertaStamp — 리포트 시각은 알버타 시간', () => {
  it('MST/MDT 를 붙인다', async () => {
    const { albertaStamp } = await import('../stock/report.ts');
    expect(albertaStamp('2026-12-20T17:52:00Z')).toBe('2026-12-20 10:52 MST');
    expect(albertaStamp('2026-07-01T17:52:00Z')).toBe('2026-07-01 11:52 MDT');
    // 서머타임 경계 (2026: 3/8 09:00Z 시작, 11/1 08:00Z 끝)
    expect(albertaStamp('2026-03-08T08:59:00Z')).toBe('2026-03-08 01:59 MST');
    expect(albertaStamp('2026-03-08T09:00:00Z')).toBe('2026-03-08 03:00 MDT');
    expect(albertaStamp('2026-11-01T07:59:00Z')).toBe('2026-11-01 01:59 MDT');
    expect(albertaStamp('2026-11-01T08:00:00Z')).toBe('2026-11-01 01:00 MST');
    // 시간대 데이터 없이도 같은 답 — 브라우저·서버의 ICU 와 맞춰 본다
    for (const iso of ['2026-01-15T12:00:00Z', '2026-06-15T12:00:00Z', '2027-03-14T10:00:00Z']) {
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
      expect(albertaStamp(iso).slice(11, 13)).toBe(parts.hour);
    }
  });
});
