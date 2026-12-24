/**
 * 장바구니 합계 계산.
 *
 * 규칙 (PROJECT.md §3):
 *   - 고객에게 노출되는 금액은 **통합 단일가 + 배송비** 뿐이다. 원가·수수료를 분해하지 않는다.
 *   - 관세·부가세는 판매가에 포함하지 않는다(DDU). 다만 결제 전에 **반드시 계산해 보여준다**.
 *   - USD 150 면세 판정에 국제배송비는 포함하지 않는다.
 *   - 합산과세: 같은 날 같은 수취인 도착분은 합산된다 → 장바구니 전체로 한 번 판정한다.
 */
import { estimateCustoms, type CustomsEstimate } from '@/lib/customs';

/**
 * 관세 안내용 고시환율의 **대체값**. 실제 값은 `fx_rates` 에서 읽는다(`customs-rate.server.ts` loadCustomsRate).
 * 기록이 없을 때만 쓰고, 그때는 관리자 대시보드가 알린다.
 */
export const CUSTOMS_USD_KRW = 1380;

export type CheckoutLine = {
  id: string;
  slug: string;
  brand: string;
  name: string;
  imageUrl: string;
  imageAlt: string;
  size: string | null;
  /** variant의 영문 색상명. 같은 상품이라도 색상마다 값이 다를 수 있다 */
  color: string | null;
  /** 카탈로그 색상 번호 — 카드 결제 주소(`buyPath`)가 쓴다 */
  colorIndex: number;
  qty: number;
  unitPriceKrw: number;
  category: string;
  originCountry: string;
  weightG: number;
  /** 이 상품 한 점의 배송비(원). 운영자가 상품마다 정한다 */
  shippingKrw: number;
  /** 결제로 가는 유일한 경로. 없으면 아직 살 수 없다 */
  smartstoreUrl: string | null;
  purchasable: boolean;
};

export type CheckoutTotals = {
  subtotalKrw: number;
  shippingKrw: number;
  totalKrw: number;
  /** 장바구니 전체 기준 — 합산과세를 반영한다 */
  customs: CustomsEstimate;
  /** 면세 한도까지 남은 금액(원). 이미 넘었으면 0 */
  headroomKrw: number;
  hasBlocked: boolean;
};

export function computeTotals(lines: CheckoutLine[], usdKrwRate: number): CheckoutTotals {
  const subtotalKrw = lines.reduce((s, l) => s + l.unitPriceKrw * l.qty, 0);
  /*
    배송비는 **상품마다 정해진 금액의 합**이다 (2026-08-28 운영자 결정).
    합산 무게로 한 번에 계산하던 방식을 버렸다 — 상품 상세에서 본 금액과
    결제 금액이 달라지면 그건 계산이 아니라 오차로 읽힌다.
  */
  const shippingKrw = lines.reduce((s, l) => s + l.shippingKrw * l.qty, 0);

  // 원산지가 섞이면 캐나다산만 CKFTA를 받는다. 장바구니 단위 안내에서는
  // **전부 캐나다산일 때만** 관세 면제로 안내한다 — 유리하게 반올림하지 않는다.
  const allCanadian = lines.length > 0 && lines.every((l) => l.originCountry === 'CA');

  const customs = estimateCustoms({
    goodsValueKrw: subtotalKrw,
    internationalShippingKrw: shippingKrw,
    usdKrwRate,
    category: lines[0]?.category,
    ckftaEligible: allCanadian,
  });

  const thresholdKrw = 150 * usdKrwRate;
  return {
    subtotalKrw,
    shippingKrw,
    totalKrw: subtotalKrw + shippingKrw,
    customs,
    headroomKrw: Math.max(0, thresholdKrw - subtotalKrw),
    hasBlocked: lines.some((l) => !l.purchasable),
  };
}

