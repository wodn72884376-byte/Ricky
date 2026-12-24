import { describe, expect, it } from 'vitest';
import { buyRequest, buyUrl, isBuyable, parseBuyReply, purchaseHref } from './buy-assist';

const item = { brand: 'arcteryx', slug: 's', url: 'https://arcteryx.com/x', colour: 'Black', size: 'M', sku: 'X-BLACK-M', qty: 1, expectedUnitCadCents: 38000 };
const reply = { source: 'ricky-ext', type: 'buy-status', v: 1, requestId: 'r1', status: 'in_cart', message: '담았습니다.', unitCadCents: 38000 };

describe('매입 보조 규격', () => {
  it('확장의 답만 읽는다', () => {
    expect(parseBuyReply(reply, 'r1')).toEqual({ status: 'in_cart', message: '담았습니다.', unitCadCents: 38000 });
    expect(parseBuyReply(buyRequest('r1', item), 'r1')).toBeNull(); // 우리가 보낸 요청도 같은 창에 돌아온다
    expect(parseBuyReply(reply, 'r2')).toBeNull();
    expect(parseBuyReply({ ...reply, status: 'paid' }, 'r1')).toBeNull();
    expect(parseBuyReply({ ...reply, v: 2 }, 'r1')).toBeNull();
    expect(parseBuyReply('x', 'r1')).toBeNull();
    expect(parseBuyReply({ ...reply, unitCadCents: 380.5 }, 'r1')?.unitCadCents).toBeNull();
  });

  it('요청에 주문번호나 고객 정보가 들어갈 자리가 없다', () => {
    expect(Object.keys(buyRequest('r1', item).item).sort()).toEqual(
      ['brand', 'colour', 'expectedUnitCadCents', 'qty', 'size', 'sku', 'slug', 'url'],
    );
  });

  it('매입할 차례인 주문만 연다', () => {
    expect((['paid', 'sourcing'] as const).every(isBuyable)).toBe(true);
    expect((['pending_payment', 'cancelled', 'refunded', 'at_forwarder', 'shipped', 'delivered'] as const).some(isBuyable)).toBe(false);
  });

  it('살아 있는 주소 중 최근 것을 쓰고, 없으면 상품 주소로 간다', () => {
    const l = (product_url: string, active: boolean, last_success_at: string | null) => ({ product_url, active, last_success_at });
    expect(buyUrl([l('https://a/old', true, '2026-12-01'), l('https://a/new', true, '2026-12-20'), l('https://a/off', false, '2026-12-23')], null)).toBe('https://a/new');
    expect(buyUrl([l('https://a/never', true, null)], 'https://a/p')).toBe('https://a/never');
    expect(buyUrl([], 'https://a/p')).toBe('https://a/p');
    expect(buyUrl([], 'javascript:alert(1)')).toBeNull();
    expect(buyUrl([], null)).toBeNull();
  });

  it('매입 기록 폼 주소를 만든다', () => {
    expect(purchaseHref({ sku: 'X-BLACK-M', qty: 1, orderNo: 'R1-A', unitCadCents: 45999 })).toBe('/admin/purchases?sku=X-BLACK-M&qty=1&order_no=R1-A&source=official_online&unit_cost=459.99');
    expect(purchaseHref({ sku: 'X', qty: 2, orderNo: 'R1', unitCadCents: null })).not.toContain('unit_cost');
  });
});
