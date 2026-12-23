import { describe, expect, it } from 'vitest';

import { readGolden, scoreGolden } from '../details/golden.ts';
import { compareReading } from '../details/score.ts';

describe('고시 판독 채점', () => {
  const golden = readGolden();

  it('정답지가 비어 있지 않다', () => {
    expect(Object.keys(golden).length).toBeGreaterThan(100);
  });

  // 규칙을 고쳐 값이 좋아졌으면 `npm run disclose:check -- --accept` 로 정답을 새로 적는다
  it('실제로 걷은 원문에서 값이 사라지거나 달라지지 않는다', () => {
    expect(scoreGolden(golden)).toEqual([]);
  });
});

describe('compareReading', () => {
  it('항목이 하나라도 빠지면 lost', () => {
    const c = compareReading('x', { care: 'Do not bleach. Do not iron.' }, { care: 'Do not iron.' });
    expect(c[0]).toMatchObject({ kind: 'lost', words: ['do', 'not', 'bleach'] });
  });
  it('같은 낱말이 두 번이었다가 한 번이 되어도 lost', () => {
    expect(compareReading('x', { material: 'Body: 100% Nylon, Lining: 100% Nylon' }, { material: 'Body Lining: 100% Nylon' })[0]!.kind).toBe('lost');
  });
  it('통째로 비면 lost, 늘어나면 changed, 없던 것이 생기면 gained', () => {
    expect(compareReading('x', { care: 'Hand wash' }, {})[0]!.kind).toBe('lost');
    expect(compareReading('x', { care: 'Hand wash' }, { care: 'Hand wash. Do not iron.' })[0]!.kind).toBe('changed');
    expect(compareReading('x', {}, { care: 'Hand wash' })[0]!.kind).toBe('gained');
  });
  it('원산지는 달라지기만 해도 lost 로 본다 — 관세 계산에 들어간다', () => {
    expect(compareReading('x', { origin: 'Canada' }, { origin: 'Canada China' })[0]!.kind).toBe('lost');
  });
});
