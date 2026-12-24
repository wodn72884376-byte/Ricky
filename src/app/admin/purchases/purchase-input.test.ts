import { describe, expect, it } from 'vitest';
import { composeNote, officialOrderNoOf, previousMonth, purchaseWarnings, readPrefill } from './purchase-input';

describe('readPrefill', () => {
  it('주문 상세에서 넘어온 주소로 폼을 채운다', () => {
    expect(
      readPrefill({ sku: 'X000010932-BLACK-M', qty: '1', order_no: 'r261221-6kvg72', unit_cost: '$1,150', source: 'official_online' }),
    ).toEqual({
      values: { sku: 'X000010932-BLACK-M', qty: '1', order_no: 'R261221-6KVG72', unit_cost: '1150.00', source: 'official_online' },
      dropped: [],
    });
  });

  it('source 만 있으면 목록 거르기다', () => {
    expect(readPrefill({ source: 'official_online', month: '2026-12' })).toBeNull();
  });

  it('형식이 틀린 값은 버리고 이름을 알린다', () => {
    expect(
      readPrefill({ sku: '<b>x</b>', qty: '0', order_no: 'R261221-6KVG72', unit_cost: '459.999', source: 'shop' }),
    ).toEqual({ values: { order_no: 'R261221-6KVG72' }, dropped: ['SKU', '수량', '단가', '매입처'] });
    expect(readPrefill({ sku: ['A', 'B'] })).toEqual({ values: {}, dropped: ['SKU'] });
    expect(readPrefill({ sku: 'A', unit_cost: '0' })?.dropped).toEqual(['단가']);
  });
});

describe('공식몰 주문번호', () => {
  it('메모 앞에 넣고 다시 꺼낸다', () => {
    expect(composeNote('AX-123', '')).toBe('공식몰 주문 AX-123');
    expect(composeNote('AX-123', '색상 확인')).toBe('공식몰 주문 AX-123 · 색상 확인');
    expect(composeNote('', '메모')).toBe('메모');
    expect(composeNote('', '')).toBeNull();
    expect(officialOrderNoOf('공식몰 주문 AX-123 · 색상 확인')).toBe('AX-123');
    expect(officialOrderNoOf('공식몰 주문 AX-123')).toBe('AX-123');
    expect(officialOrderNoOf('영수증 #1234')).toBeNull();
    expect(officialOrderNoOf(null)).toBeNull();
  });
});

describe('purchaseWarnings', () => {
  const next = { qty: 1, orderId: 'o1', officialOrderNo: 'AX123' };

  it('처음 기록하는 매입은 조용하다', () => {
    expect(purchaseWarnings([], next, 1)).toEqual([]);
    expect(purchaseWarnings([{ qty: 1, order_id: 'o2', note: '공식몰 주문 AX999' }], next, 1)).toEqual([]);
  });

  it('같은 주문·같은 옵션이면 한 번만 알린다', () => {
    expect(purchaseWarnings([{ qty: 1, order_id: 'o1', note: '공식몰 주문 AX123' }], next, 1)).toEqual([
      '이 주문의 같은 옵션을 이미 1개 기록했습니다.',
    ]);
  });

  it('스마트스토어 매입은 공식몰 주문번호로 찾는다', () => {
    const smart = { qty: 1, orderId: null, officialOrderNo: 'ax123' };
    expect(purchaseWarnings([{ qty: 2, order_id: null, note: '공식몰 주문 AX123 · 메모' }], smart, null)).toHaveLength(1);
    // 둘 다 비었다고 같은 매입은 아니다
    expect(purchaseWarnings([{ qty: 1, order_id: null, note: null }], { ...smart, officialOrderNo: '' }, null)).toEqual([]);
  });

  it('주문에 없는 SKU 와 주문보다 많은 수량을 알린다', () => {
    expect(purchaseWarnings([], next, 0)).toEqual(['이 주문에는 이 SKU가 없습니다.']);
    expect(purchaseWarnings([], { ...next, qty: 3 }, 2)).toEqual(['주문 수량은 2개인데 3개를 적었습니다.']);
  });
});

it('previousMonth 는 해를 넘는다', () => {
  expect(previousMonth('2027-01')).toBe('2026-12');
  expect(previousMonth('2026-12')).toBe('2026-11');
});
