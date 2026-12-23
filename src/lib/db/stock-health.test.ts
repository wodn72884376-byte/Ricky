import { describe, expect, it } from 'vitest';
import { evaluateHealth, newAlerts, parseRuns, type HealthInput } from './stock-health';

const LOG = `
16:04:44 + 새 수집 파일 1개 — 파이프라인을 돌린다
!   ✗ CDZ42.html — variant 정보가 없다 (사이즈·색상 마크업)
variant 대조: 붙음 7875행 · 못 붙음 21행
리스팅 정리: 단종 518행 (색상 493 · 사이즈 15 · 페이지 없음(404) 10) · 끔 24행
리스팅 정리: 단종 518행 · 끔 24행
18:03:35 + 새 수집 파일 1개 — 파이프라인을 돌린다
!   ✗ CDZ42.html — variant 정보가 없다 (사이즈·색상 마크업)
!   ✗ u3041rg-accolade-full-zip-hoodie-gravel — 공식몰에 페이지가 없다
variant 대조: 붙음 7875행 · 못 붙음 145행
18:17:07 ✗ Supabase 적재 실패 (종료 1) — 수집분은 남아 있다
`;

const base = (over: Partial<HealthInput> = {}): HealthInput => ({
  now: new Date('2026-12-16T03:00:00Z'),
  serviceActive: true,
  lastPayloadAt: new Date('2026-12-16T02:40:00Z'),
  runs: [],
  lululemon: null,
  activePriceDrops: [],
  goneUrls: [],
  ...over,
});

describe('parseRuns', () => {
  it('회차마다 못 붙음·404·실패 상품·적재 오류를 읽는다', () => {
    const runs = parseRuns(LOG);
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({ startedAt: '16:04:44', unmatched: 21, gone404: 10, failed: ['CDZ42.html'] });
    expect(runs[1]!.unmatched).toBe(145);
    expect(runs[1]!.failed).toEqual(['CDZ42.html', 'u3041rg-accolade-full-zip-hoodie-gravel']);
    expect(runs[1]!.errors).toHaveLength(1);
  });
});

describe('evaluateHealth', () => {
  it('정상이면 경보가 없다', () => {
    expect(evaluateHealth(base())).toEqual([]);
  });

  it('서비스 정지와 3시간 넘은 공백을 알린다', () => {
    const keys = evaluateHealth(
      base({ serviceActive: false, lastPayloadAt: new Date('2026-12-15T23:00:00Z') }),
    ).map((a) => a.key);
    expect(keys).toEqual(['service-down', 'stale']);
  });

  it("못 붙음 급증·새 실패 상품·적재 오류를 알린다 — 계속 실패하던 상품은 다시 알리지 않는다", () => {
    const alerts = evaluateHealth(base({ runs: parseRuns(LOG) }));
    expect(alerts.map((a) => a.key)).toEqual([
      'pipeline-error:18:03:35',
      'unmatched-jump:18:03:35',
      'new-failed:18:03:35',
    ]);
    expect(alerts[2]!.body).toBe('u3041rg-accolade-full-zip-hoodie-gravel');
  });

  it('룰루레몬 조기 차단과 판매 중 상품 판매가 하락을 알린다', () => {
    const alerts = evaluateHealth(
      base({
        lululemon: { capturedAt: '2026-12-16T02:32', visited: 30, read: 3 },
        activePriceDrops: [
          { id: 'b', slug: 'arcteryx-atom-hoody-men', color: 'Stratus', beforeKrw: 488700, afterKrw: 392500 },
          { id: 'a', slug: 'arcteryx-atom-hoody-men', color: 'Mongoose Bracken', beforeKrw: 488700, afterKrw: 392500 },
        ],
      }),
    );
    expect(alerts.map((a) => a.key)).toEqual(['lululemon-low:2026-12-16T02:32', 'price-drop:a,b']);
    expect(alerts[1]!.body).toContain('₩488,700 → ₩392,500');
  });
});

describe('회차가 작아진 뒤의 룰루레몬 감시 (2026-12-23)', () => {
  const keys = (visited: number, read: number) =>
    evaluateHealth(base({ lululemon: { capturedAt: 't', visited, read } })).map((a) => a.key);

  it('10페이지 중 8페이지를 읽었으면 정상이다', () => {
    expect(keys(10, 8)).toEqual([]);
    expect(keys(16, 10)).toEqual([]);
  });
  it('절반도 못 읽으면 알린다', () => {
    expect(keys(10, 3)).toEqual(['lululemon-low:t']);
  });
});

it('고시 누락은 상품·항목마다 한 번 알리고, 다른 항목이 새로 빠지면 다시 알린다', () => {
  const at = (items: string[]) =>
    evaluateHealth(base({ disclosureMissed: [{ slug: 'lululemon-x', field: 'care', items }] }));
  const first = at(['표백 금지']);
  expect(first).toHaveLength(1);
  expect(first[0]!.body).toContain('취급주의');
  expect(newAlerts(at(['표백 금지']), [first[0]!.key]).fresh).toEqual([]);
  expect(newAlerts(at(['다림질']), [first[0]!.key]).fresh).toHaveLength(1);
});

describe('newAlerts', () => {
  it('이미 알린 사건은 거르고, 끝난 사건은 잊어 다시 생기면 알린다', () => {
    const a = { key: 'service-down', title: '', body: '' };
    const first = newAlerts([a], []);
    expect(first.fresh).toEqual([a]);
    expect(newAlerts([a], first.seen).fresh).toEqual([]);
    const cleared = newAlerts([], first.seen);
    expect(newAlerts([a], cleared.seen).fresh).toEqual([a]);
  });
});
