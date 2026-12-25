import { describe, expect, it } from 'vitest';
import { buildWaybill, type WaybillItem, type WaybillOrder, type WaybillSender } from '@/lib/shipping/ltc-waybill';

const sender: WaybillSender = { code: 'DY', name: 'SMILE RICKY', phone: '1-000-000-0000', address: 'Calgary', homepage: 'https://rickyca.com' };
const item = (o: Partial<WaybillItem> = {}): WaybillItem => ({
  nameEn: 'Alpha Jacket', brand: "Arc'teryx", color: 'Black', size: 'M', qty: 1, unitPriceKrw: 700_000, origin: 'VN', hsCode: null, ...o,
});
const order = (o: Partial<WaybillOrder> = {}): WaybillOrder => ({
  orderNo: 'R1', status: 'at_forwarder', livemode: true, cancelOpen: false, receiverName: '홍길동', receiverPhone: '010-1234-5678',
  postcode: '04524', address1: '서울 중구 세종대로 110', address2: '101호', pccc: 'P123456789012',
  discountKrw: 0, subtotalKrw: 700_000, usdKrwRate: 1_400, items: [item()], ...o,
});

describe('LTC 운송장 행', () => {
  it('취소 요청이 걸린 주문은 접수하지 않는다', () => {
    const out = buildWaybill([order({ cancelOpen: true })], sender);
    expect(out.rows).toEqual([]);
    expect(out.errors[0]).toContain('취소 요청');
  });

  it('해외판매자(A)로 신고하고 구매대행 칸은 비운다', () => {
    const [row] = buildWaybill([order()], sender).rows;
    expect(row).toMatchObject({ E: 'DY1', Q: 'A', S: 'SMILE RICKY', N: 1, O: 1, AC: 1, AD: 1, I: '04524', K: '101호' });
    for (const blank of ['A', 'G', 'R', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AF', 'AG', 'AM']) expect(row).not.toHaveProperty(blank);
  });

  it('단가는 원화 판매가를 주문 시점 환율로 바꾼 USD 다', () => {
    expect(buildWaybill([order()], sender).rows[0]).toMatchObject({ AH: 'Alpha Jacket, Black, M', AK: 500, AL: 1 });
  });

  it('USD 150 까지는 목록통관, 넘으면 일반통관이다', () => {
    const at = (krw: number) => buildWaybill([order({ subtotalKrw: krw, items: [item({ unitPriceKrw: krw, hsCode: '6114.90' })] })], sender).rows[0];
    expect(at(210_000)).toMatchObject({ AE: 0, AN: '611490' });
    const over = at(210_100);
    expect(over.AE).toBe(1);
    expect(over).not.toHaveProperty('AN');
  });

  it('목록통관인데 HS코드가 없으면 알린다', () => {
    const w = buildWaybill([order({ subtotalKrw: 100_000, items: [item({ unitPriceKrw: 100_000 })] })], sender);
    expect(w.errors).toEqual([]);
    expect(w.warnings.join()).toContain('HS코드');
  });

  it('원산지는 캐나다일 때만 적는다', () => {
    expect(buildWaybill([order()], sender).rows[0]).not.toHaveProperty('AI');
    const ca = buildWaybill([order({ items: [item({ origin: 'CA' })] })], sender);
    expect(ca.rows[0].AI).toBe('CA');
    expect(ca.warnings.join()).toContain('실물 라벨');
  });

  it('두 번째 품목 행은 아이템 칸만 채우고 화물 번호는 주문마다 센다', () => {
    const { rows } = buildWaybill([order({ items: [item(), item({ size: 'L' })] }), order({ orderNo: 'R2', pccc: 'P000000000001' })], sender);
    expect(Object.keys(rows[1]).sort()).toEqual(['AH', 'AJ', 'AK', 'AL']);
    expect(rows[2].E).toBe('DY2');
  });

  it('같은 사람에게 두 상자면 합산과세를 알린다', () => {
    expect(buildWaybill([order(), order({ orderNo: 'R2' })], sender).warnings.join()).toContain('합산 과세');
  });

  it('보내면 안 되는 주문을 막고, 통관부호 원문을 문구에 남기지 않는다', () => {
    for (const bad of [order({ status: 'cancelled' }), order({ status: 'shipped' }), order({ livemode: false }), order({ postcode: '123' }), order({ usdKrwRate: null }), order({ items: [] })]) {
      expect(buildWaybill([bad], sender).errors).not.toEqual([]);
    }
    expect(buildWaybill([order({ pccc: 'P12345' })], sender).errors.join()).not.toContain('P12345');
  });

  it('우리끼리 쓰는 한글 꼬리는 빼고, 남은 한글 이름은 막는다', () => {
    expect(buildWaybill([order({ items: [item({ nameEn: 'Beta SL Jacket (아울렛)' })] })], sender).rows[0].AH).toBe('Beta SL Jacket, Black, M');
    expect(buildWaybill([order({ items: [item({ nameEn: '베타 자켓' })] })], sender).errors).toHaveLength(1);
  });
});
