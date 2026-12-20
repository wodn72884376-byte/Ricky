import { describe, expect, it } from 'vitest';
import { buyPath, optionLabel, parseBuyForm, stripeLineItems } from './checkout-buy';

const valid: Record<string, string> = {
  receiverName: '홍길동',
  receiverPhone: '010-1234-5678',
  postcode: '06236',
  address1: '서울특별시 강남구 테헤란로 1',
  address2: '101호',
  pccc: 'p123456789012',
  contactEmail: 'buyer@example.com',
  agree: 'on',
};
const form = (over: Record<string, string> = {}) => {
  const m = { ...valid, ...over };
  return (k: string) => m[k];
};

describe('parseBuyForm', () => {
  it('정상 입력을 정규화한다', () => {
    const r = parseBuyForm(form());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.receiverPhone).toBe('01012345678');
    expect(r.data.pccc).toBe('P123456789012');
    expect(r.data.address2).toBe('101호');
  });

  it('상세 주소는 비워도 된다', () => {
    const r = parseBuyForm(form({ address2: '  ' }));
    expect(r.ok && r.data.address2).toBe(null);
  });

  it('개인통관고유부호 형식 오류 — 원문을 메시지에 넣지 않는다', () => {
    const r = parseBuyForm(form({ pccc: 'P12345' }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.fieldErrors.pccc).toBeDefined();
    expect(r.fieldErrors.pccc).not.toContain('P12345');
  });

  it('우편번호·전화·이메일·동의를 검사한다', () => {
    const r = parseBuyForm(form({ postcode: '1234', receiverPhone: '123', contactEmail: 'x', agree: '' }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.fieldErrors).sort()).toEqual(['agree', 'contactEmail', 'postcode', 'receiverPhone']);
  });
});

describe('stripeLineItems', () => {
  it('KRW 는 원 단위 정수 그대로 — ×100 하지 않는다', () => {
    const lines = stripeLineItems({ productName: "Arc'teryx Atom Hoody", option: '블랙 · M', priceKrw: 389000, shippingKrw: 19000 });
    expect(lines).toHaveLength(2);
    expect(lines[0]!.price_data.unit_amount).toBe(389000);
    expect(lines[0]!.price_data.currency).toBe('krw');
    expect(lines[0]!.price_data.product_data.name).toBe("Arc'teryx Atom Hoody (블랙 · M)");
    expect(lines[1]!.price_data.unit_amount).toBe(19000);
  });

  it('배송비 0원이면 한 줄만', () => {
    expect(stripeLineItems({ productName: 'x', option: null, priceKrw: 1000, shippingKrw: 0 })).toHaveLength(1);
  });

  it('정수가 아닌 금액은 거부한다', () => {
    expect(() => stripeLineItems({ productName: 'x', option: null, priceKrw: 1000.5, shippingKrw: 0 })).toThrow();
    expect(() => stripeLineItems({ productName: 'x', option: null, priceKrw: 0, shippingKrw: 0 })).toThrow();
  });
});

describe('optionLabel · buyPath', () => {
  it('색상과 사이즈를 잇는다', () => {
    expect(optionLabel('블랙', 'M')).toBe('블랙 · M');
    expect(optionLabel(null, null)).toBe(null);
  });
  it('결제 주소', () => {
    expect(buyPath('a-b', 2, 'XS (6)')).toBe('/checkout/buy?slug=a-b&color=2&size=XS+%286%29');
  });
});
