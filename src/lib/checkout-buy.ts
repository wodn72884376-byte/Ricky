/**
 * 카드 결제(Stripe) 주문서 — 순수 함수 (2026-12-20 운영자 결정).
 *
 * 규칙:
 *   - **상품 하나씩** 결제한다. 수량은 1 이다. 장바구니 묶음 결제는 없다(배송비가 상품마다
 *     정해져 있어서 묶으면 상세에서 본 금액과 달라진다).
 *   - 가격은 스마트스토어와 **같은 통합 단일가**다. 청구 항목은 상품 한 줄 + 배송비 한 줄뿐이고,
 *     원가·수수료를 나누지 않는다 (CLAUDE.md 규칙 1, DESIGN.md §12-7).
 *   - KRW 는 zero-decimal — `unit_amount` 는 원 단위 정수 그대로다 (규칙 2).
 *   - 개인통관고유부호는 필수, `P` + 12자리 (규칙 4). 오류 메시지에 원문을 되풀이하지 않는다.
 */
import { isValidPccc, normalizePccc } from '@/lib/customs';

export type BuyFormInput = {
  receiverName: string;
  receiverPhone: string;
  postcode: string;
  address1: string;
  address2: string | null;
  pccc: string;
  contactEmail: string;
};

export type BuyField = keyof BuyFormInput | 'agree';

export type BuyFormResult =
  | { ok: true; data: BuyFormInput }
  | { ok: false; fieldErrors: Partial<Record<BuyField, string>> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 숫자만 남긴 한국 전화번호. 010-1234-5678 · 02-123-4567 모두 받는다 */
export function normalizePhone(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

export function parseBuyForm(get: (name: string) => string | null | undefined): BuyFormResult {
  const s = (name: string) => (get(name) ?? '').trim();
  const fieldErrors: Partial<Record<BuyField, string>> = {};

  const receiverName = s('receiverName');
  if (!receiverName) fieldErrors.receiverName = '받는 분 성함을 입력해 주시기 바랍니다.';
  else if (receiverName.length > 40) fieldErrors.receiverName = '성함은 40자 이내로 입력해 주시기 바랍니다.';

  const receiverPhone = normalizePhone(s('receiverPhone'));
  if (!/^0\d{8,10}$/.test(receiverPhone)) fieldErrors.receiverPhone = '연락 가능한 휴대전화 번호를 입력해 주시기 바랍니다.';

  const postcode = s('postcode').replace(/\s/g, '');
  if (!postcode) fieldErrors.postcode = '주소 검색으로 주소를 선택해 주시기 바랍니다.';
  else if (!/^\d{5}$/.test(postcode)) fieldErrors.postcode = '우편번호는 숫자 5자리입니다.';

  const address1 = s('address1');
  if (!address1) fieldErrors.address1 = '주소 검색으로 주소를 선택해 주시기 바랍니다.';
  else if (address1.length > 200) fieldErrors.address1 = '주소는 200자 이내로 입력해 주시기 바랍니다.';

  const address2Raw = s('address2');
  if (address2Raw.length > 100) fieldErrors.address2 = '상세 주소는 100자 이내로 입력해 주시기 바랍니다.';

  // 원문은 오류 문장에 넣지 않는다 (규칙 4)
  const pccc = normalizePccc(s('pccc'));
  if (!isValidPccc(pccc)) fieldErrors.pccc = '개인통관고유부호는 P로 시작하는 13자리입니다.';

  const contactEmail = s('contactEmail');
  if (!EMAIL.test(contactEmail) || contactEmail.length > 200) {
    fieldErrors.contactEmail = '주문 안내를 받으실 이메일 주소를 입력해 주시기 바랍니다.';
  }

  if (s('agree') !== 'on') fieldErrors.agree = '주문 내용과 관세·부가세 안내에 동의해 주시기 바랍니다.';

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return {
    ok: true,
    data: {
      receiverName,
      receiverPhone,
      postcode,
      address1,
      address2: address2Raw || null,
      pccc,
      contactEmail,
    },
  };
}

/** 주문 품목의 옵션 표기. 색상이 확정된 화면이라 색을 붙인다 (preferences #3) */
export function optionLabel(colorKo: string | null, size: string | null): string | null {
  const parts = [colorKo, size].filter((x): x is string => Boolean(x));
  return parts.length ? parts.join(' · ') : null;
}

export type StripeLine = {
  quantity: number;
  price_data: { currency: 'krw'; unit_amount: number; product_data: { name: string } };
};

/**
 * Stripe Checkout 청구 항목. 상품 한 줄 + 배송비 한 줄(0원이면 생략).
 * 금액은 원 단위 정수 — 정수가 아니거나 음수면 던진다. 조용히 반올림해서 청구하지 않는다.
 */
export function stripeLineItems(input: {
  productName: string;
  option: string | null;
  priceKrw: number;
  shippingKrw: number;
}): StripeLine[] {
  for (const [k, v] of [['priceKrw', input.priceKrw], ['shippingKrw', input.shippingKrw]] as const) {
    if (!Number.isInteger(v) || v < 0) throw new Error(`${k} 는 0 이상의 원 단위 정수여야 한다`);
  }
  if (input.priceKrw <= 0) throw new Error('priceKrw 는 0보다 커야 한다');

  const name = input.option ? `${input.productName} (${input.option})` : input.productName;
  const lines: StripeLine[] = [
    { quantity: 1, price_data: { currency: 'krw', unit_amount: input.priceKrw, product_data: { name } } },
  ];
  if (input.shippingKrw > 0) {
    lines.push({
      quantity: 1,
      price_data: { currency: 'krw', unit_amount: input.shippingKrw, product_data: { name: '국제 배송비' } },
    });
  }
  return lines;
}

/** 결제 화면으로 가는 주소. 상품 상세와 로그인 후 복귀가 같은 함수를 쓴다 */
export function buyPath(slug: string, colorIndex: number, size: string | null): string {
  const q = new URLSearchParams({ slug, color: String(colorIndex) });
  if (size) q.set('size', size);
  return `/checkout/buy?${q.toString()}`;
}
