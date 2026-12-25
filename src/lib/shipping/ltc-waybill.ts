/**
 * LTC럭키운송 사업자 운송장 엑셀의 행 (순수 함수).
 *
 * 칸 규칙은 「LTC구매대행 사업자 운송장 엑셀파일 작성방법」(2025-08)을 따른다.
 * 우리는 구매대행이 아니라 해외판매자다 — 유형코드는 A, 해외판매자명에 상호를 적는다 (PROJECT.md §3.1).
 *
 * 단가는 고객이 낸 원화 판매가를 주문 시점 고시환율로 바꾼 USD 다. 매입가(CAD)로 적지 않는다.
 * 결과에는 개인통관고유부호 원문이 들어 있다 — 로그에 찍지 않는다 (CLAUDE.md 규칙 4).
 */
import { DEFAULT_CUSTOMS_CONFIG, isValidPccc, normalizePccc } from '@/lib/customs';
import { krwToUsd } from '@/lib/money';
import type { OrderStatus } from '@/lib/supabase/types';

export type WaybillItem = {
  nameEn: string;
  brand: string;
  color: string | null;
  size: string | null;
  qty: number;
  unitPriceKrw: number;
  /** 주문 시점 원산지 (ISO 2자리). 모르면 null */
  origin: string | null;
  hsCode: string | null;
};

export type WaybillOrder = {
  orderNo: string;
  status: OrderStatus;
  /** 테스트 결제면 false */
  livemode: boolean | null;
  /** 처리하지 않은 고객 취소 요청이 있다 */
  cancelOpen: boolean;
  receiverName: string;
  receiverPhone: string;
  postcode: string;
  address1: string;
  address2: string | null;
  pccc: string;
  discountKrw: number;
  subtotalKrw: number;
  usdKrwRate: number | null;
  items: WaybillItem[];
};

export type WaybillSender = { code: string; name: string; phone: string; address: string; homepage: string };

/** 양식의 열 → 값. 빈 칸은 넣지 않는다 */
export type WaybillRow = Record<string, string | number>;

export type Waybill = {
  rows: WaybillRow[];
  parcels: { ref: string; orderNo: string; declaredUsd: number; formalClearance: boolean }[];
  /** 하나라도 있으면 파일을 만들지 않는다 */
  errors: string[];
  /** 접수 전에 사람이 봐야 하는 것 */
  warnings: string[];
};

/** 물건을 들고 있을 수 있는 단계. 결제 전·취소·환불·이미 출고한 주문은 접수하지 않는다 */
export const WAYBILL_STATUSES: readonly OrderStatus[] = ['paid', 'sourcing', 'at_forwarder'];

const HANGUL = /[ㄱ-ㅎㅏ-ㅣ가-힣]/;

/** 상품명 칸: 영문 이름, 색상, 사이즈. `(아울렛)` 처럼 우리끼리 쓰는 한글 꼬리는 뺀다 */
function itemName(it: WaybillItem): string {
  const name = it.nameEn.replace(/\s*\([^)]*[가-힣][^)]*\)/g, '').trim();
  return [name, it.color, it.size].filter(Boolean).join(', ');
}

/** orders 의 순서가 곧 화물 번호다 (DY1, DY2 …). 상자에 적은 번호와 같아야 한다 */
export function buildWaybill(orders: WaybillOrder[], sender: WaybillSender): Waybill {
  const out: Waybill = { rows: [], parcels: [], errors: [], warnings: [] };
  const byPccc = new Map<string, string>();

  orders.forEach((o, i) => {
    const ref = `${sender.code}${i + 1}`;
    const at = `${ref} ${o.orderNo}`;
    const errors: string[] = [];
    if (!WAYBILL_STATUSES.includes(o.status)) errors.push('출고할 수 있는 상태가 아닙니다(결제 전, 취소, 환불 또는 이미 출고).');
    if (o.cancelOpen) errors.push('고객의 취소 요청이 있습니다. 관리자 화면에서 먼저 처리해 주십시오.');
    if (o.livemode === false) errors.push('테스트 결제 주문입니다.');
    if (!isValidPccc(o.pccc)) errors.push('개인통관고유부호 형식이 맞지 않습니다.');
    if (!/^\d{5}$/.test(o.postcode.trim())) errors.push('우편번호가 5자리가 아닙니다.');
    if (!o.receiverName.trim() || !o.receiverPhone.trim() || !o.address1.trim()) errors.push('받는 분 이름, 휴대폰, 주소 중 빈 것이 있습니다.');
    if (o.items.length === 0) errors.push('품목이 없습니다.');
    if (!o.usdKrwRate) errors.push('주문에 저장된 USD 환율이 없어 단가를 계산할 수 없습니다.');
    for (const it of o.items) {
      if (HANGUL.test(itemName(it))) errors.push(`상품명이 영문이 아닙니다: ${itemName(it)}`);
    }
    if (errors.length > 0 || !o.usdKrwRate) {
      out.errors.push(...errors.map((e) => `${at}: ${e}`));
      return;
    }
    const rate = o.usdKrwRate;

    const pccc = normalizePccc(o.pccc);
    const same = byPccc.get(pccc);
    if (same) out.warnings.push(`${at}: ${same} 과 받는 분이 같습니다. 같은 날 도착하면 합산 과세될 수 있습니다.`);
    byPccc.set(pccc, same ?? ref);
    if (o.discountKrw > 0) out.warnings.push(`${at}: 할인이 있는 주문입니다. 단가는 할인 전 금액이니 확인해 주십시오.`);

    // 면세 판정은 주문할 때와 같은 식이다 — 물품가 합계만, 배송비는 뺀다
    const declaredUsd = krwToUsd(o.subtotalKrw, rate);
    const formalClearance = declaredUsd > DEFAULT_CUSTOMS_CONFIG.dutyFreeThresholdUsd;
    out.parcels.push({ ref, orderNo: o.orderNo, declaredUsd, formalClearance });

    o.items.forEach((it, n) => {
      const row: WaybillRow = {
        AH: itemName(it),
        AJ: it.brand,
        AK: krwToUsd(it.unitPriceKrw, rate),
        AL: it.qty,
      };
      if (it.origin === 'CA') {
        row.AI = 'CA';
        out.warnings.push(`${at}: 원산지를 CA 로 적었습니다. 실물 라벨이 Made in Canada 인지 확인해 주십시오: ${itemName(it)}`);
      }
      // HS코드는 목록통관만 적는다. 일반통관은 비운다
      if (!formalClearance) {
        const hs = (it.hsCode ?? '').replace(/\D/g, '').slice(0, 6);
        if (hs.length === 6) row.AN = hs;
        else out.warnings.push(`${at}: 목록통관은 HS코드 6자리가 필수입니다. AN 칸을 채워 주십시오: ${itemName(it)}`);
      }
      // 두 번째 품목부터는 아이템 칸만 채운다
      if (n === 0) {
        Object.assign(row, {
          B: sender.name,
          C: sender.phone,
          D: sender.address,
          E: ref,
          F: o.receiverName.trim(),
          H: o.receiverPhone.trim(),
          I: o.postcode.trim(),
          J: o.address1.trim(),
          L: pccc,
          N: 1, // 개인
          O: 1, // 전자상거래
          P: sender.homepage,
          Q: 'A', // 해외판매자
          S: sender.name,
          AC: 1, // kg
          AD: 1, // 상자 수
          AE: formalClearance ? 1 : 0,
        });
        if (o.address2?.trim()) row.K = o.address2.trim();
      }
      out.rows.push(row);
    });
  });
  return out;
}
