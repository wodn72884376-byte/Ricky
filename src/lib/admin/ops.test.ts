import { describe, expect, it } from 'vitest';
import {
  applySettingInput,
  centsToCadInput,
  flattenSetting,
  groupManualUrls,
  isShipmentLate,
  kstMonth,
  listingFreshness,
  pipelineStalled,
  netMarginRate,
  targetNetMarginRate,
  monthlyPurchaseSpend,
  monthlyReport,
  parseCadToCents,
  purchaseGstCents,
  purchaseTotalCents,
  quarterlyTax,
  supplierSellability,
  summarizeByBrand,
  type ReportOrder,
} from '@/lib/admin/ops';

describe('CAD 입력 → cent', () => {
  it('부동소수 오차 없이 읽는다', () => {
    expect(parseCadToCents('19.99')).toBe(1999); // 19.99 * 100 = 1998.999…
    expect(parseCadToCents('459.99')).toBe(45999);
    expect(parseCadToCents('12.5')).toBe(1250);
    expect(parseCadToCents('1,299')).toBe(129900);
    expect(parseCadToCents('$80')).toBe(8000);
    expect(parseCadToCents('CA$0.05')).toBe(5);
  });
  it('형식이 틀리면 null', () => {
    for (const bad of ['', 'abc', '1.234', '-5', '1.2.3', '12,', '1,2']) expect(parseCadToCents(bad)).toBeNull();
  });
  it('되돌리기', () => {
    expect(centsToCadInput(45999)).toBe('459.99');
    expect(centsToCadInput(5)).toBe('0.05');
    expect(centsToCadInput(8000)).toBe('80.00');
  });
});

describe('매입 금액', () => {
  it('GST 5%는 단가×수량에 매기고 반올림한다', () => {
    expect(purchaseGstCents(45999, 1, 0.05)).toBe(2300); // 2299.95
    expect(purchaseGstCents(10000, 3, 0.05)).toBe(1500);
  });
  it('총액 = 단가×수량 + GST + 수수료', () => {
    expect(
      purchaseTotalCents({ unit_cost_cad_cents: 10000, qty: 3, gst_cad_cents: 1500, handling_fee_cad_cents: 600 }),
    ).toBe(32100);
  });
});

describe('공급처 신선도 (6h 게이트)', () => {
  const now = new Date('2026-10-06T12:00:00Z');
  const opts = { hours: 6, maxFail: 3, now };
  it('6시간에서 1초 모자라면 fresh, 정확히 6시간이면 stale — store_variants 뷰와 같은 경계', () => {
    expect(listingFreshness({ last_success_at: '2026-10-06T06:00:01Z', fail_count: 0 }, opts)).toBe('fresh');
    expect(listingFreshness({ last_success_at: '2026-10-06T06:00:00Z', fail_count: 0 }, opts)).toBe('stale');
  });
  it('성공 기록이 없으면 never', () => {
    expect(listingFreshness({ last_success_at: null, fail_count: 0 }, opts)).toBe('never');
  });
  it('연속 실패가 기준 이상이면 신선해도 failing — 마지막 성공값으로 팔지 않는다', () => {
    expect(listingFreshness({ last_success_at: '2026-10-06T11:59:00Z', fail_count: 3 }, opts)).toBe('failing');
    expect(listingFreshness({ last_success_at: '2026-10-06T11:59:00Z', fail_count: 2 }, opts)).toBe('fresh');
  });
  it('브랜드별로 모으고 문제가 많은 브랜드가 위', () => {
    const rows = [
      { brand: 'Coach', last_success_at: '2026-10-06T11:00:00Z', fail_count: 0 },
      { brand: "Arc'teryx", last_success_at: null, fail_count: 0 },
      { brand: "Arc'teryx", last_success_at: '2026-10-06T10:00:00Z', fail_count: 5 },
      { brand: "Arc'teryx", last_success_at: '2026-10-06T11:30:00Z', fail_count: 0 },
    ];
    const [first, second] = summarizeByBrand(rows, opts);
    expect(first).toMatchObject({ brand: "Arc'teryx", total: 3, fresh: 1, never: 1, failing: 1 });
    expect(first.lastSuccessAt).toBe('2026-10-06T11:30:00Z');
    expect(second).toMatchObject({ brand: 'Coach', total: 1, fresh: 1 });
  });
});

describe('월별 매출·마진', () => {
  it('KST 기준으로 달을 자른다', () => {
    expect(kstMonth('2026-09-30T15:30:00Z')).toBe('2026-10'); // KST 10/1 00:30
    expect(kstMonth('2026-09-30T14:59:00Z')).toBe('2026-09');
  });

  // 폴로 상의: CA$100 → 원가 100 × 1,000 = 100,000 (배대지 없음) · 목표는 (판매가 + 배송비)의 하한 5%
  const item = (over: Partial<ReportOrder['items'][number]> = {}): ReportOrder['items'][number] => ({
    qty: 1, unit_price_krw: 200_000, cost_snapshot_cad_cents: 10_000, brand_slug: 'polo', ...over,
  });
  const order = (over: Partial<ReportOrder> = {}): ReportOrder => ({
    placed_at: '2026-09-10T00:00:00Z', status: 'paid', total_krw: 220_000, shipping_krw: 20_000,
    fx_cad_krw: 1000, freight_cad_cents: 1_500, settled_gross_cad_cents: null, stripe_fee_cad_cents: null,
    refunded_krw: 0, refunded_cad_cents: 0, dispute_loss_cad_cents: 0, purchases: [], items: [item()], ...over,
  });

  it('운임을 안 적었으면 LTC 요율로 추정한다 — 배송비는 매출에 한 번만 들어간다', () => {
    // 상의 1.15kg → 9.99 + 3.75 × 2 = 17.49, 상품가 200,000원 ≤ 150 × 1,380 = 207,000원이라 통관비 없음
    const [small] = monthlyReport([order({ freight_cad_cents: null, fx_usd_krw_customs: 1380, items: [item({ category: 'top' })] })]);
    // 220,000 − 14,586 − 100,000 − 17,490 = 87,924
    expect(small).toMatchObject({ freightKrw: 17_490, shippingIncomeKrw: 20_000, netKrw: 87_924, estimatedFreightOrders: 1 });

    // 두 점이면 상자도 둘, 합계가 USD 150 을 넘어 상자마다 통관비 $3
    const [two] = monthlyReport([
      order({ total_krw: 420_000, freight_cad_cents: null, fx_usd_krw_customs: 1380, items: [item({ category: 'top', qty: 2 })] }),
    ]);
    expect(two!.freightKrw).toBe(2 * 20_490);

    // 파카 3.5kg → 9.99 + 3.75 × 6 + 3 = 35.49. 가방은 LTC 자료가 없어 판매가 공식의 추정값
    const est = (brand_slug: string, category: string) =>
      monthlyReport([order({ total_krw: 1_020_000, freight_cad_cents: null, items: [item({ unit_price_krw: 1_000_000, brand_slug, category })] })])[0]!.freightKrw;
    expect(est('canada-goose', 'outerwear')).toBe(35_490);
    expect(est('coach', 'bag')).toBe(14_000);
  });

  it('반을 환불하면 받은 배송비도 반으로 센다', () => {
    const [m] = monthlyReport([order({ refunded_krw: 110_000 })]);
    expect(m!.shippingIncomeKrw).toBe(10_000);
  });

  it('순이익 = 매출 − 수수료 6.63% − 원가 − 운임', () => {
    const [m] = monthlyReport([order()]);
    // 220,000 − 14,586 − 100,000 − 15,000 = 90,414
    expect(m).toMatchObject({
      orders: 1, refundedOrders: 0, revenueKrw: 220_000, costedRevenueKrw: 220_000,
      feeKrw: 14_586, costKrw: 100_000, freightKrw: 15_000, lossKrw: 0, netKrw: 90_414,
      targetNetKrw: 11_000, uncostedOrders: 0, estimatedFreightOrders: 0, estimatedFxOrders: 0,
    });
    expect(netMarginRate(m)).toBeCloseTo(90_414 / 220_000);
    expect(targetNetMarginRate(m)).toBeCloseTo(0.05);
  });

  it('결제 전·취소·환불(Stripe 환불 기록 없음)은 매출에서 뺀다', () => {
    const r = monthlyReport([
      order(),
      order({ status: 'cancelled' }),
      order({ status: 'pending_payment' }),
      order({ status: 'refunded' }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]!.orders).toBe(1);
  });

  it('원가나 환율이 하나라도 없으면 주문째 순이익에서 뺀다 — 매출에는 넣는다', () => {
    const [m] = monthlyReport([
      order({ fx_cad_krw: null }),
      order({ items: [item(), item({ cost_snapshot_cad_cents: null })] }),
    ]);
    expect(m).toMatchObject({ orders: 2, revenueKrw: 440_000, costedRevenueKrw: 0, netKrw: 0, uncostedOrders: 2 });
    expect(netMarginRate(m)).toBeNull();
  });

  it('운임이 아직 없으면 브랜드별 추정값을 쓰고 몇 건인지 센다', () => {
    const [m] = monthlyReport([order({ freight_cad_cents: null, items: [item({ qty: 2 })] })]);
    expect(m).toMatchObject({ freightKrw: 19_000, estimatedFreightOrders: 1 }); // 폴로 9,500 × 2
  });

  // 220,000원이 C$220.00 으로 정산됐다 → 1센트 = 10원
  const settled = { settled_gross_cad_cents: 22_000, stripe_fee_cad_cents: 1_267 };

  it('정산값이 있으면 Stripe 가 실제로 뗀 수수료를 쓴다', () => {
    const [m] = monthlyReport([order(settled)]);
    expect(m!.feeKrw).toBe(12_670);
  });

  it('정산된 주문은 실제 정산 환율로 계산한다 — 순이익이 CAD 순액 − 원가와 맞는다', () => {
    // 2026-12-21 테스트 결제: 449,500원 → C$484.79, 수수료 C$27.94, 원가 C$380 → C$76.85
    const [m] = monthlyReport([
      order({ total_krw: 449_500, fx_cad_krw: 960, settled_gross_cad_cents: 48_479, stripe_fee_cad_cents: 2_794, freight_cad_cents: 0, items: [item({ cost_snapshot_cad_cents: 38_000 })] }),
    ]);
    expect(m!.netKrw / (449_500 / 484.79)).toBeCloseTo(76.85, 1);
    expect(m!.estimatedFxOrders).toBe(0);
  });

  it('정산 전이고 환율이 대체값(960)이면 추정으로 센다', () => {
    expect(monthlyReport([order({ fx_cad_krw: 960 })])[0]!.estimatedFxOrders).toBe(1);
  });

  it('연결된 매입이 수량을 채우면 그 금액(GST 제외)이 원가다. 덜 샀으면 주문 때 원가', () => {
    const bought = { qty: 1, unit_cost_cad_cents: 9_000, handling_fee_cad_cents: 200 };
    expect(monthlyReport([order({ purchases: [bought] })])[0]!.costKrw).toBe(92_000);
    expect(monthlyReport([order({ purchases: [bought], items: [item({ qty: 2 })] })])[0]!.costKrw).toBe(200_000);
    // 원가 스냅샷이 없어도 매입이 있으면 계산한다
    expect(monthlyReport([order({ purchases: [bought], items: [item({ cost_snapshot_cad_cents: null })] })])[0]!.uncostedOrders).toBe(0);
  });

  it('부분 환불은 매출에서 빼고, 환율 차이는 손실로 센다', () => {
    // 110,000원 환불에 C$112.00 이 나갔다 → 112,000 − 110,000 = 2,000원 손실
    const [m] = monthlyReport([order({ ...settled, refunded_krw: 110_000, refunded_cad_cents: 11_200 })]);
    expect(m).toMatchObject({ orders: 1, revenueKrw: 110_000, lossKrw: 2_000, targetNetKrw: 5_500 });
    expect(m!.netKrw).toBe(110_000 - 12_670 - 100_000 - 15_000 - 2_000);
  });

  it('전액 환불은 매출 0 이고 수수료·산 상품값·적은 운임이 손실로 남는다', () => {
    const refunded = { ...settled, status: 'refunded', refunded_krw: 220_000, refunded_cad_cents: 22_000, freight_cad_cents: null };
    const [m] = monthlyReport([order(refunded)]);
    expect(m).toMatchObject({ orders: 0, refundedOrders: 1, revenueKrw: 0, costKrw: 0, freightKrw: 0, netKrw: -12_670, estimatedFreightOrders: 0 });
    const [b] = monthlyReport([order({ ...refunded, purchases: [{ qty: 1, unit_cost_cad_cents: 9_000, handling_fee_cad_cents: 0 }] })]);
    expect(b!.netKrw).toBe(-12_670 - 90_000);
  });

  it('분쟁으로 빠진 돈을 손실로 센다', () => {
    const [m] = monthlyReport([order({ ...settled, dispute_loss_cad_cents: 23_500 })]);
    expect(m!.lossKrw).toBe(235_000);
  });

  it('모든 브랜드가 시세를 따르므로 목표는 (판매가 + 배송비)의 하한 5% 다 (2026-12-16)', () => {
    for (const brand_slug of ['polo', 'arcteryx', 'canada-goose', 'coach']) {
      const [m] = monthlyReport([order({ items: [item({ brand_slug })] })]);
      expect(m.targetNetKrw).toBe(11_000); // 220,000 × 5%
    }
  });

  it('배송비는 상품 금액 비율로 나눠 붙인다', () => {
    const [m] = monthlyReport([
      order({
        total_krw: 320_000,
        items: [item({ brand_slug: 'coach' }), item({ unit_price_krw: 100_000 })],
      }),
    ]);
    // 코치 (200,000 + 배송비 2/3 13,333.3) × 5% = 10,666.7 · 폴로 (100,000 + 6,666.7) × 5% = 5,333.3
    expect(m.targetNetKrw).toBe(16_000);
  });

  it('수량을 먼저 곱하고 한 번만 환산한다', () => {
    const [m] = monthlyReport([order({ fx_cad_krw: 1001.5, items: [item({ qty: 3, cost_snapshot_cad_cents: 333 })] })]);
    // 3.33 × 3 = 9.99 CAD (배대지 없음)
    expect(m.costKrw).toBe(Math.round(9.99 * 1001.5));
  });

  it('매입 지출을 달별로 모은다', () => {
    const r = monthlyPurchaseSpend([
      { purchased_at: '2026-09-01T00:00:00Z', unit_cost_cad_cents: 10000, qty: 2, gst_cad_cents: 1000, handling_fee_cad_cents: 600 },
      { purchased_at: '2026-09-20T00:00:00Z', unit_cost_cad_cents: 5000, qty: 1, gst_cad_cents: 250, handling_fee_cad_cents: 0 },
      { purchased_at: '2026-10-02T00:00:00Z', unit_cost_cad_cents: 100, qty: 1, gst_cad_cents: 5, handling_fee_cad_cents: 0 },
    ]);
    expect(r).toEqual([
      { month: '2026-10', count: 1, totalCents: 105 },
      { month: '2026-09', count: 2, totalCents: 26850 },
    ]);
  });
});

describe('분기 세금 집계', () => {
  const o = { paid_at: '2026-10-15T00:00:00Z', is_card: true, settled_gross_cad_cents: 48_479, refunded_at: null, refunded_cad_cents: 0 };

  it('매출은 캘거리 날짜로 분기를 자른다', () => {
    // UTC 1/1 05:00 = 캘거리 12/31 22:00
    const r = quarterlyTax([{ ...o, paid_at: '2027-01-01T05:00:00Z' }], []);
    expect(r).toMatchObject([{ quarter: '2026 Q4', salesCadCents: 48_479, salesCount: 1 }]);
  });

  it('매입일은 적은 날짜 그대로 — 캘거리로 바꾸면 전날이 된다', () => {
    const r = quarterlyTax([], [{ purchased_at: '2027-01-01T12:00:00+09:00', unit_cost_cad_cents: 10_000, qty: 2, gst_cad_cents: 1_000 }]);
    expect(r).toMatchObject([{ quarter: '2027 Q1', purchasesCadCents: 20_000, purchaseGstCadCents: 1_000 }]);
  });

  it('환불은 환불한 분기에, 정산 전 카드 주문은 건수만, 카드가 아닌 주문은 넣지 않는다', () => {
    const r = quarterlyTax(
      [
        { ...o, refunded_at: '2027-02-01T00:00:00Z', refunded_cad_cents: 5_000 },
        { ...o, settled_gross_cad_cents: null },
        { ...o, is_card: false },
      ],
      [],
    );
    expect(r).toMatchObject([
      { quarter: '2027 Q1', refundsCadCents: 5_000, salesCount: 0 },
      { quarter: '2026 Q4', salesCount: 1, unsettledCount: 1 },
    ]);
  });
});

describe('설정 폼', () => {
  const pricing = { default_margin_rate: 0.28, round_to_krw: 100, lead: { min: 7, max: 14 }, note: 'x' };
  it('잎을 경로로 편다', () => {
    expect(flattenSetting(pricing).map((f) => f.path)).toEqual(['default_margin_rate', 'round_to_krw', 'lead.min', 'lead.max', 'note']);
  });
  it('숫자 칸은 숫자로 되돌리고 원본은 건드리지 않는다', () => {
    const r = applySettingInput(pricing, { default_margin_rate: '0.3', 'lead.max': '15', note: ' y ' });
    expect(r).toEqual({ ok: true, value: { default_margin_rate: 0.3, round_to_krw: 100, lead: { min: 7, max: 15 }, note: 'y' } });
    expect(pricing.default_margin_rate).toBe(0.28);
  });
  it('숫자 칸에 숫자가 아니면 그 경로를 알려 거절한다', () => {
    expect(applySettingInput(pricing, { 'lead.min': '칠' })).toEqual({ ok: false, path: 'lead.min' });
    expect(applySettingInput(pricing, { round_to_krw: '' })).toEqual({ ok: false, path: 'round_to_krw' });
  });
  it('원본에 없는 키는 심을 수 없다', () => {
    const r = applySettingInput(pricing, { injected: '1' });
    expect(r.ok && (r.value as Record<string, unknown>).injected).toBeFalsy();
  });
});

describe('배송 지연', () => {
  const now = new Date('2026-10-20T00:00:00Z');
  it('출고 후 기준일을 넘기고 도착 전이면 지연', () => {
    expect(isShipmentLate({ shipped_at: '2026-10-01T00:00:00Z', delivered_at: null }, 18, now)).toBe(true);
    expect(isShipmentLate({ shipped_at: '2026-10-02T00:00:00Z', delivered_at: null }, 18, now)).toBe(false);
  });
  it('출고 전이거나 도착했으면 지연이 아니다', () => {
    expect(isShipmentLate({ shipped_at: null, delivered_at: null }, 18, now)).toBe(false);
    expect(isShipmentLate({ shipped_at: '2026-09-01T00:00:00Z', delivered_at: '2026-09-30T00:00:00Z' }, 18, now)).toBe(false);
  });
});

describe('pipelineStalled — 수집이 통째로 멈췄나', () => {
  const now = new Date('2026-10-09T12:00:00Z');
  it('임계보다 오래되면 멈춘 것이다 — 실측: 사흘 동안 적재가 없었다', () => {
    expect(pipelineStalled('2026-10-06T04:18:35Z', { hours: 6, now })).toBe(true);
  });
  it('정확히 임계 시각이면 아직 아니다 — listingFreshness 와 같은 경계', () => {
    expect(pipelineStalled('2026-10-09T06:00:00Z', { hours: 6, now })).toBe(false);
  });
  it('기록이 없거나 읽을 수 없으면 멈춘 것으로 본다', () => {
    expect(pipelineStalled(null, { hours: 6, now })).toBe(true);
    expect(pipelineStalled('어제', { hours: 6, now })).toBe(true);
  });
});

describe('주문매입 판매 가능 판정 (store_variants 와 같은 기준)', () => {
  const now = new Date('2026-10-06T12:00:00Z');
  const opts = { sellWindowHours: 48, now };
  const recent = '2026-10-06T11:00:00Z';
  it('신선하고 재고 있음·적음이면 판매 가능', () => {
    expect(supplierSellability({ availability: 'in_stock', last_success_at: recent }, opts)).toBe('sellable');
    expect(supplierSellability({ availability: 'low_stock', last_success_at: recent }, opts)).toBe('sellable');
  });
  it('신선해도 품절·단종이면 sold_out, 모름이면 unknown', () => {
    expect(supplierSellability({ availability: 'out_of_stock', last_success_at: recent }, opts)).toBe('sold_out');
    expect(supplierSellability({ availability: 'discontinued', last_success_at: recent }, opts)).toBe('sold_out');
    expect(supplierSellability({ availability: 'unknown', last_success_at: recent }, opts)).toBe('unknown');
  });
  it('판매 유효 기간(48시간) 안이면 판매 가능, 넘기면 stale (2026-12-22)', () => {
    expect(supplierSellability({ availability: 'in_stock', last_success_at: '2026-10-06T05:00:00Z' }, opts)).toBe('sellable');
    expect(supplierSellability({ availability: 'in_stock', last_success_at: '2026-10-04T12:30:00Z' }, opts)).toBe('sellable');
    expect(supplierSellability({ availability: 'in_stock', last_success_at: '2026-10-04T12:00:00Z' }, opts)).toBe('stale');
    expect(supplierSellability({ availability: 'low_stock', last_success_at: '2026-09-01T00:00:00Z' }, opts)).toBe('stale');
    expect(supplierSellability({ availability: 'out_of_stock', last_success_at: '2026-09-01T00:00:00Z' }, opts)).toBe('sold_out');
    expect(supplierSellability({ availability: 'in_stock', last_success_at: null }, opts)).toBe('never');
    expect(supplierSellability(null, opts)).toBe('unlisted');
  });
});

describe('groupManualUrls — 패시브 수집용 상품 URL 단위 묶기', () => {
  it('같은 상품 URL 의 여러 옵션을 1줄로 묶고 fresh 는 제외한다', () => {
    const out = groupManualUrls([
      { brand: '룰루레몬', product: 'Define Jacket', productStatus: 'draft', product_url: 'https://shop.lululemon.com/en-ca/p/define/p1?color=1', last_success_at: '2026-12-14T01:00:00Z', fail_count: 1, freshness: 'stale' },
      { brand: '룰루레몬', product: 'Define Jacket', productStatus: 'draft', product_url: 'https://shop.lululemon.com/en-ca/p/define/p1?color=2', last_success_at: '2026-12-14T02:00:00Z', fail_count: 3, freshness: 'failing' },
      { brand: '아크테릭스', product: 'Atom Hoody', productStatus: 'active', product_url: 'https://arcteryx.com/ca/en/shop/atom', last_success_at: '2026-12-14T11:50:00Z', fail_count: 0, freshness: 'fresh' },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      brand: '룰루레몬',
      product: 'Define Jacket',
      variantCount: 2,
      worstFreshness: 'failing',
      maxFail: 3,
      lastSuccessAt: '2026-12-14T02:00:00Z',
    });
  });

  it('판매 중(active) 상품을 비공개(draft)보다 위로 올리고 activeOnly 필터를 지원한다', () => {
    const rows = [
      { brand: '룰루레몬', product: 'Draft Item', productStatus: 'draft', product_url: 'https://shop.lululemon.com/en-ca/p/draft/p1', last_success_at: null, fail_count: 5, freshness: 'failing' as const },
      { brand: '폴로', product: 'Active Item', productStatus: 'active', product_url: 'https://www.ralphlauren.ca/p/active/100.html', last_success_at: '2026-12-14T01:00:00Z', fail_count: 0, freshness: 'stale' as const },
    ];
    expect(groupManualUrls(rows).map((r) => r.product)).toEqual(['Active Item', 'Draft Item']);
    expect(groupManualUrls(rows, { activeOnly: true }).map((r) => r.product)).toEqual(['Active Item']);
  });
});
