import { describe, expect, it } from 'vitest';

import { auditProduct } from '../details/audit.ts';
import { keepServerValues } from '../details/collect.ts';
import { readDisclosure } from '../details/disclose.ts';
import { needsDisclosure } from '../extension/build.ts';

const none = { material: null, care: null, origin: null, originText: null };
const LULU = [
  {
    h: 'Materials & Care',
    t: 'Body: 77% Nylon, 23% Lycra ElastaneMachine Wash ColdDo Not BleachTumble Dry LowNew Mystery Instruction',
  },
];

describe('고시 누락 감지', () => {
  it('원문에 있는데 결과가 비면 누락이다 (실측 2026-12-23 룰루레몬 Wunder Puff)', () => {
    const f = auditProduct('x', [LULU], none);
    expect(f.map((x) => [x.kind, x.field])).toEqual([['missed', 'material'], ['missed', 'care']]);
    expect(f[1]!.items).toEqual(expect.arrayContaining(['기계 세탁', '표백 금지', '건조기']));
  });

  it('판독기가 모르는 새 관리 문구도 이름을 적어 알린다', () => {
    const care = 'Machine Wash Cold, Do Not Bleach, Tumble Dry Low';
    const f = auditProduct('x', [LULU], { ...none, material: 'Body: 77% Nylon, 23% Lycra Elastane', care });
    expect(f).toEqual([{ slug: 'x', kind: 'missed', field: 'care', items: ['New Mystery Instruction'] }]);
  });

  it('한 번도 못 읽은 상품과 페이지에 문구가 없는 상품을 가른다', () => {
    expect(auditProduct('x', [], none).map((f) => f.kind)).toEqual(['unread', 'unread']);
    expect(auditProduct('x', [[{ h: '(상세) Details', t: 'Slim fit.' }]], none).map((f) => f.kind)).toEqual(['absent', 'absent']);
  });

  it('할인 문구는 혼용률이 아니다 (실측: 폴로 22개 오탐)', () => {
    const r = [[{ h: '(혼용률·관리)', t: 'CYBER MONDAY: 30% OFF SELECT STYLES APPLIED IN CART' }]];
    expect(auditProduct('x', r, none).map((f) => f.kind)).toEqual(['absent', 'absent']);
  });

  it('색상 할인율과 소개 문장의 숫자는 혼용률이 아니다 (실측 2026-12-23 노비스)', () => {
    const r = [
      ['-40% Clover', '-30% Black', 'Premium 100% Canadian origin White Duck Down traps body warmth in lofty clusters, delivering natural insulation with a light, comfortable feel.']
        .map((t) => ({ h: '(혼용률·관리)', t })),
    ];
    expect(auditProduct('x', r, none).map((f) => f.kind)).toEqual(['absent', 'absent']);
    const real = [[{ h: '(혼용률·관리)', t: 'Shell: 100% Nylon' }]];
    expect(auditProduct('x', real, none)[0]).toMatchObject({ kind: 'missed', items: ['100% Nylon'] });
  });
});

it('섬유유연제 금지를 빠뜨리지 않는다 (감지기가 찾음, 캐나다구스 유스 익스페디션)', () => {
  const t =
    'Machine Wash Cold (30°C) Gentle Cycle With Mild Detergent. Do not use fabric softener. Do not bleach. Tumble dry low.';
  expect(readDisclosure([{ h: '(혼용률·관리)', t }]).care).toBe(t);
});

describe('needsDisclosure — 구획을 다시 걷을 상품', () => {
  const p = {
    brandSlug: 'lululemon', material: '나일론', care: '세탁', originCountry: null as string | null,
    details: { description: null, groups: [{}] },
  };
  it('제조국을 브랜드 단위로 적는 브랜드는 원산지가 비어도 다 찬 것이다', () => {
    expect(needsDisclosure(p)).toBe(false);
    expect(needsDisclosure({ ...p, brandSlug: 'polo' })).toBe(false);
  });
  it('페이지에 제조국이 있는 캐나다구스는 계속 본다', () => {
    expect(needsDisclosure({ ...p, brandSlug: 'canada-goose' })).toBe(true);
    expect(needsDisclosure({ ...p, brandSlug: 'canada-goose', originCountry: 'CA' })).toBe(false);
  });
  it('소재나 취급이 비면 브랜드와 상관없이 다시 걷는다', () => {
    expect(needsDisclosure({ ...p, care: null })).toBe(true);
  });
});

it('고시가 다 차서 더 읽지 않는 서버 상품도 값을 잃지 않는다 (실측 2026-12-23 노비스 헤리티지)', () => {
  const prev = { heritage: { material: '100% Polyester', source: 'collected' }, gone: { care: 'x', source: 'collected' } };
  const now = { polo: { care: 'Machine washable', source: 'collected' } };
  // 카탈로그에서 빠진 상품(gone)까지 붙들지는 않는다
  expect(keepServerValues(now, prev, ['heritage', 'polo'])).toEqual({ ...now, heritage: prev.heritage });
  // 새로 읽은 값이 직전 값을 이긴다
  expect(keepServerValues({ heritage: { material: 'new', source: 'collected' } }, prev, ['heritage']).heritage!.material).toBe('new');
});
