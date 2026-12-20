import { describe, expect, it } from 'vitest';
import { esc } from './layout';
import { invoiceEmail, maskPhone, welcomeEmail } from './templates';

const SITE = 'https://rickyca.com';

const invoice = () =>
  invoiceEmail({
    site: SITE,
    orderNo: 'R-7K2M9Q',
    paidAt: '2026-12-21T03:15:00Z',
    receiverName: '홍<b>길동</b>',
    receiverPhone: '01012345678',
    postcode: '06236',
    address1: '서울특별시 강남구 테헤란로 1',
    address2: '101호',
    pccc: 'P123456789012',
    items: [{ name: "Arc'teryx Atom 후디", option: '블랙 · M', qty: 1, unitPriceKrw: 389000, imagePath: '/images/products/a.webp' }],
    subtotalKrw: 389000,
    shippingKrw: 19000,
    totalKrw: 408000,
    estimatedTaxKrw: 81000,
    dutyFree: false,
  });

describe('invoiceEmail', () => {
  it('주문번호·금액을 싣는다', () => {
    const m = invoice();
    expect(m.subject).toContain('R-7K2M9Q');
    expect(m.html).toContain('₩408,000');
    expect(m.html).toContain('₩19,000');
    expect(m.text).toContain('결제 금액 (KRW)  ₩408,000');
    expect(m.html).toContain('대한민국');
    expect(m.html).toContain('zero-rated export');
  });

  it('개인통관고유부호·전화번호는 가려서만 싣는다', () => {
    const m = invoice();
    for (const body of [m.html, m.text]) {
      expect(body).not.toContain('P123456789012');
      expect(body).not.toContain('01012345678');
    }
  });

  it('고객 입력은 이스케이프한다', () => {
    expect(invoice().html).not.toContain('<b>길동</b>');
    expect(invoice().html).toContain('홍&lt;b&gt;길동&lt;/b&gt;');
  });

  it('관세는 예상으로 적고, 결제 금액에 포함되지 않음을 밝힌다', () => {
    const m = invoice();
    expect(m.html).toContain('약 ₩81,000 예상');
    expect(m.html).toContain('포함되지 않았으며');
  });

  it('이미지는 jpg 변환 주소다 (webp 를 못 그리는 메일 클라이언트)', () => {
    expect(invoice().html).toContain('fm=jpg');
  });

  it('원가·환율·수수료 단어가 없다 (규칙 1)', () => {
    const m = invoice();
    for (const w of ['원가', '환율', '수수료', '마진', '대행']) expect(m.html).not.toContain(w);
  });
});

describe('welcomeEmail', () => {
  it('금지어 없이 ~합니다 목소리', () => {
    const m = welcomeEmail({ site: SITE });
    for (const w of ['최저가', '구매대행', '대행', '매장', '!']) expect(m.text).not.toContain(w);
    expect(m.html).toContain(`${SITE}/shop`);
  });
});

describe('helpers', () => {
  it('maskPhone', () => expect(maskPhone('01012345678')).toBe('010-****-5678'));
  it('esc', () => expect(esc(`"a'&<`)).toBe('&quot;a&#39;&amp;&lt;'));
});
