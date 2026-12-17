import { describe, expect, it } from 'vitest';
import { edmontonDay, edmontonTime, groupByEdmontonDay, kindOfKey, kindOfTitle, logKey, parseHealthLog } from './health-alerts';
import { evaluateHealth } from './stock-health';

describe('kindOfKey', () => {
  it('키 접두어가 종류다', () => {
    expect(kindOfKey('service-down')).toBe('service-down');
    expect(kindOfKey('stale')).toBe('stale');
    expect(kindOfKey('pipeline-error:04:00:01')).toBe('pipeline-error');
    expect(kindOfKey('gone:https://www.aloyoga.com/en-ca/products/x')).toBe('gone');
    expect(kindOfKey('price-drop:1,2')).toBe('price-drop');
    expect(kindOfKey('db-unreachable')).toBe('db-unreachable');
    expect(kindOfKey('무엇')).toBe('other');
  });
});

describe('kindOfTitle — evaluateHealth 제목과 맞물린다', () => {
  it('실제 경보 제목마다 키와 같은 종류가 나온다', () => {
    const alerts = evaluateHealth({
      now: new Date('2026-12-16T12:00:00Z'),
      serviceActive: false,
      lastPayloadAt: new Date('2026-12-16T06:00:00Z'),
      runs: [
        { startedAt: '01:00:00', unmatched: 0, gone404: 0, failed: ['a'], errors: [] },
        { startedAt: '03:00:00', unmatched: 20, gone404: 1, failed: ['a', 'b'], errors: ['적재 실패 x'] },
      ],
      lululemon: { capturedAt: '2026-12-16T03:00', visited: 30, read: 2 },
      activePriceDrops: [{ id: '1', slug: 's', color: 'Black', beforeKrw: 2, afterKrw: 1 }],
      goneUrls: ['https://www.aloyoga.com/en-ca/products/x'],
    });
    expect(alerts.length).toBeGreaterThanOrEqual(8);
    for (const a of alerts) expect(kindOfTitle(a.title)).toBe(kindOfKey(a.key));
    expect(kindOfTitle('감시가 DB 를 못 읽음')).toBe('db-unreachable');
  });
});

describe('parseHealthLog', () => {
  const log = [
    '2026-12-16 04:00 UTC  공식몰 페이지가 없어짐 (404) — www.aloyoga.com/en-ca/products/a — 자동으로 단종 처리됩니다.',
    '2026-12-16 07:18 UTC  재고 수집이 3시간째 없음 — 크롬이 꺼져 있거나 확장이 멈췄을 수 있습니다.',
    '',
    '깨진 줄',
  ].join('\n');

  it('시각·제목·본문·종류를 읽는다 — 본문 안의 " — " 는 본문에 남는다', () => {
    const rows = parseHealthLog(log);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      raisedAt: '2026-12-16T04:00:00.000Z',
      title: '공식몰 페이지가 없어짐 (404)',
      body: 'www.aloyoga.com/en-ca/products/a — 자동으로 단종 처리됩니다.',
      kind: 'gone',
    });
    expect(rows[1]!.kind).toBe('stale');
    expect(logKey(rows[0]!)).toMatch(/^log:gone:/);
  });
});

describe('MST 날짜로 묶기', () => {
  it('UTC 새벽은 MST 전날이다', () => {
    expect(edmontonDay('2026-12-16T04:00:00Z')).toBe('2026-12-15');
    expect(edmontonTime('2026-12-16T04:00:00Z')).toBe('21:00');
    expect(edmontonDay('2026-12-16T18:01:00Z')).toBe('2026-12-16');
  });

  it('최신 날짜가 위, 날짜 안에서도 최신이 위', () => {
    const g = groupByEdmontonDay([
      { raised_at: '2026-12-16T04:00:00.000Z', id: 'a' },
      { raised_at: '2026-12-16T18:01:00.000Z', id: 'c' },
      { raised_at: '2026-12-16T07:18:00.000Z', id: 'b' },
    ]);
    expect(g.map((x) => x.day)).toEqual(['2026-12-16', '2026-12-15']);
    expect(g[0]!.rows.map((r) => r.id)).toEqual(['c', 'b']);
    expect(g[1]!.rows.map((r) => r.id)).toEqual(['a']);
  });
});
