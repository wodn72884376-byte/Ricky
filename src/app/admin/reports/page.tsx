import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyState } from '@/components/ui/states';
import { ButtonLink } from '@/components/ui/button';
import { requireAdminPage } from '@/lib/admin/guard';
import { monthlyPurchaseSpend, kstMonth, monthlyReport, netMarginRate, quarterOf, quarterlyTax, targetNetMarginRate, type ReportOrder } from '@/lib/admin/ops';
import { hasSupabaseEnv } from '@/lib/env';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { formatCad, formatKrw } from '@/lib/money';
import { STORE_PRICING } from '@/lib/pricing';
import { createAdminClient } from '@/lib/supabase/admin';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: '매출·마진' };

/**
 * 매출·순이익 (docs/IA.md `/admin/reports`).
 *
 * **순이익 기준이다** (2026-12-14): 매출에서 판매 수수료·원가·운임·환불과 분쟁 손실을 뺀다.
 * Stripe 정산값·연결된 매입·적은 운임이 있으면 그 값을, 없으면 추정을 쓴다
 * (운임은 LTC 요율, 나머지는 판매가 공식 `STORE_PRICING`). 목표는 판매가 공식의 하한 5% 다 — 모든 브랜드가 시세를 따라 이 바닥까지 내려간다.
 *
 * 테스트 결제(`stripe_livemode = false`)는 전부 뺀다.
 *
 * **환율은 주문에 저장된 값만 쓴다**(규칙 7) — 정산된 비율, 없으면 주문 시점 스냅샷. 계산은 전부 `lib/admin/ops.ts`(테스트 있음).
 *
 * `fx_cad_krw` · `cost_snapshot_cad_cents` · `shipping_cost_cad_cents` 는 `authenticated` 에
 * grant 되지 않은 컬럼이라 service_role 로 읽는다. 관리자 확인이 먼저다.
 *
 * 목표 미달 표시는 §14 그대로 — 그 수치만 `#e8005d`, 행을 칠하지 않는다.
 */

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type OrderRow = {
  id: string;
  placed_at: string;
  paid_at: string | null;
  stripe_payment_intent_id: string | null;
  stripe_livemode: boolean | null;
  settled_gross_cad_cents: number | null;
  stripe_fee_cad_cents: number | null;
  refunded_krw: number;
  refunded_at: string | null;
  refunded_cad_cents: number;
  dispute_loss_cad_cents: number;
  status: string;
  total_krw: number;
  shipping_krw: number;
  fx_cad_krw: number | string | null;
  fx_usd_krw_customs: number | string | null;
  shipments: { shipping_cost_cad_cents: number | null }[] | null;
  order_items:
    | {
        qty: number;
        unit_price_krw: number;
        cost_snapshot_cad_cents: number | null;
        product_variants: One<{ products: One<{ category: string | null; brands: One<{ slug: string }> }> }>;
      }[]
    | null;
};

type PurchaseRow = {
  id: string;
  order_id: string | null;
  purchased_at: string;
  unit_cost_cad_cents: number;
  qty: number;
  gst_cad_cents: number;
  handling_fee_cad_cents: number;
};

function toReportOrder(o: OrderRow, purchases: PurchaseRow[]): ReportOrder {
  const freights = (o.shipments ?? []).map((s) => s.shipping_cost_cad_cents).filter((c): c is number => c != null);
  return {
    placed_at: o.placed_at,
    status: o.status,
    total_krw: o.total_krw,
    shipping_krw: o.shipping_krw,
    // numeric 은 PostgREST 에서 문자열로 올 수 있다
    fx_cad_krw: o.fx_cad_krw == null ? null : Number(o.fx_cad_krw),
    fx_usd_krw_customs: o.fx_usd_krw_customs == null ? null : Number(o.fx_usd_krw_customs),
    freight_cad_cents: freights.length ? freights.reduce((a, b) => a + b, 0) : null,
    settled_gross_cad_cents: o.settled_gross_cad_cents,
    stripe_fee_cad_cents: o.stripe_fee_cad_cents,
    refunded_krw: o.refunded_krw,
    refunded_cad_cents: o.refunded_cad_cents,
    dispute_loss_cad_cents: o.dispute_loss_cad_cents,
    purchases,
    items: (o.order_items ?? []).map((it) => {
      const product = first(first(it.product_variants)?.products ?? null);
      return {
        qty: it.qty,
        unit_price_krw: it.unit_price_krw,
        cost_snapshot_cad_cents: it.cost_snapshot_cad_cents,
        brand_slug: first(product?.brands ?? null)?.slug ?? null,
        category: product?.category ?? null,
      };
    }),
  };
}

/** 정산 전 주문에 쓰는 수수료율 표시 */
const feePct = (STORE_PRICING.feeRate * 100).toFixed(2);
const pct = (r: number | null) => (r == null ? '—' : `${(r * 100).toFixed(1)}%`);
const below = (rate: number | null, target: number | null) => rate != null && target != null && rate < target;

export default async function AdminReportsPage() {
  const header = <AdminHeader title="매출·순이익" lead="주문에 저장된 환율 기준. 최근 12개월." />;
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="매출" /></>;
  await requireAdminPage('/admin/reports');

  const supabase = createAdminClient();
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 12);
  const sinceMonth = kstMonth(since.toISOString());
  // 분기 표의 첫 분기가 잘리지 않게 그 분기 첫날의 하루 전부터 읽는다. 월별 표는 12개월만 보여 준다
  const from = new Date(Date.UTC(since.getUTCFullYear(), Math.floor(since.getUTCMonth() / 3) * 3, 0)).toISOString();

  // 1,000행에서 잘리지 않게 나눠 받는다 (lib/supabase/fetch-all.ts)
  const [ordersRes, purchasesRes] = await Promise.all([
    fetchAll((lo, hi) =>
      supabase
        .from('orders')
        .select(
          'id, placed_at, paid_at, status, total_krw, shipping_krw, fx_cad_krw, fx_usd_krw_customs, stripe_payment_intent_id, stripe_livemode, settled_gross_cad_cents, stripe_fee_cad_cents, refunded_krw, refunded_at, refunded_cad_cents, dispute_loss_cad_cents, ' +
            'shipments(shipping_cost_cad_cents), order_items(qty, unit_price_krw, cost_snapshot_cad_cents, product_variants(products(category, brands(slug))))',
        )
        // 오래전 주문이라도 이 기간에 환불했으면 분기 표에 들어간다
        .or(`placed_at.gte.${from},refunded_at.gte.${from}`)
        .order('id')
        .range(lo, hi),
    ),
    fetchAll((lo, hi) =>
      supabase
        .from('purchases')
        .select('id, order_id, purchased_at, unit_cost_cad_cents, qty, gst_cad_cents, handling_fee_cad_cents')
        .gte('purchased_at', from)
        .order('id')
        .range(lo, hi),
    ),
  ]);

  const error = ordersRes.error || purchasesRes.error;
  const allOrders = ordersRes.data as unknown as OrderRow[];
  const orders = allOrders.filter((o) => o.stripe_livemode !== false);
  const testCount = allOrders.length - orders.length;
  const purchases = purchasesRes.data as PurchaseRow[];
  const byOrder = new Map<string, PurchaseRow[]>();
  for (const p of purchases) if (p.order_id) byOrder.set(p.order_id, [...(byOrder.get(p.order_id) ?? []), p]);

  const months = monthlyReport(orders.map((o) => toReportOrder(o, byOrder.get(o.id) ?? []))).filter((m) => m.month >= sinceMonth);
  const spend = new Map(monthlyPurchaseSpend(purchases).filter((m) => m.month >= sinceMonth).map((m) => [m.month, m.totalCents]));
  const quarters = quarterlyTax(
    orders.map((o) => ({ ...o, is_card: o.stripe_payment_intent_id !== null })),
    purchases,
  ).filter((q) => q.quarter >= quarterOf(since.toISOString().slice(0, 10)));

  // 매입만 있고 주문이 없는 달도 표에 나와야 한다
  const allMonths = [...new Set([...months.map((m) => m.month), ...spend.keys()])].sort().reverse();
  const byMonth = new Map(months.map((m) => [m.month, m]));

  const total = months.reduce(
    (acc, m) => ({
      revenueKrw: acc.revenueKrw + m.revenueKrw,
      orders: acc.orders + m.orders,
      refundedOrders: acc.refundedOrders + m.refundedOrders,
      costedRevenueKrw: acc.costedRevenueKrw + m.costedRevenueKrw,
      netKrw: acc.netKrw + m.netKrw,
      targetNetKrw: acc.targetNetKrw + m.targetNetKrw,
      uncostedOrders: acc.uncostedOrders + m.uncostedOrders,
      estimatedFreightOrders: acc.estimatedFreightOrders + m.estimatedFreightOrders,
      estimatedFxOrders: acc.estimatedFxOrders + m.estimatedFxOrders,
    }),
    { revenueKrw: 0, orders: 0, refundedOrders: 0, costedRevenueKrw: 0, netKrw: 0, targetNetKrw: 0, uncostedOrders: 0, estimatedFreightOrders: 0, estimatedFxOrders: 0 },
  );
  const totalRate = netMarginRate(total);
  const totalTarget = targetNetMarginRate(total);

  return (
    <>
      {header}
      {error && <LoadError what="매출" />}

      {!error && allMonths.length === 0 && (
        <div className="mt-8 border border-outline">
          <EmptyState
            className="items-center px-6 py-16 text-center"
            message="아직 집계할 주문·매입이 없습니다. 카드 결제 주문만 자동으로 들어옵니다. 스마트스토어 매출은 스마트스토어센터에서 확인해 주십시오."
            action={<ButtonLink href="/admin/purchases" chevron>매입 기록하기</ButtonLink>}
          />
        </div>
      )}

      {allMonths.length > 0 && (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="12개월 매출" value={formatKrw(total.revenueKrw)} note={`${total.orders}건 · 배송비 포함${total.refundedOrders ? ` · 전액 환불 ${total.refundedOrders}건` : ''}`} />
            <StatCard label="12개월 순이익" value={formatKrw(total.netKrw)} note="수수료·원가·운임·환불 손실 차감" />
            <StatCard
              label="12개월 순마진율"
              value={pct(totalRate)}
              note={`목표 ${pct(totalTarget)}`}
              alert={below(totalRate, totalTarget)}
            />
            <StatCard
              label="순이익 계산 제외"
              value={String(total.uncostedOrders)}
              unit="건"
              note={`원가·환율 스냅샷 없음 · 운임 추정 ${total.estimatedFreightOrders}건 · 환율 추정 ${total.estimatedFxOrders}건`}
              alert={total.uncostedOrders > 0}
            />
          </div>

          <AdminTable head={<><Th>월</Th><Th numeric>주문</Th><Th numeric>매출</Th><Th numeric>수수료</Th><Th numeric>원가</Th><Th numeric>운임</Th><Th numeric>배송비 차액</Th><Th numeric>환불·분쟁 손실</Th><Th numeric>순이익</Th><Th numeric>순마진율</Th><Th numeric>목표</Th><Th numeric>매입 (CAD)</Th></>}>
            {allMonths.map((month) => {
              const m = byMonth.get(month);
              const rate = m ? netMarginRate(m) : null;
              const target = m ? targetNetMarginRate(m) : null;
              return (
                <tr key={month} className="border-b border-outline">
                  <Td className="whitespace-nowrap font-bold">{month}</Td>
                  <Td numeric>
                    {m?.orders ?? 0}
                    {m && m.refundedOrders > 0 && <div className="text-meta text-muted-text">환불 {m.refundedOrders}</div>}
                  </Td>
                  <Td numeric>
                    {formatKrw(m?.revenueKrw ?? 0)}
                    {m && m.uncostedOrders > 0 && <div className="text-meta text-muted-text">{m.uncostedOrders}건 제외</div>}
                  </Td>
                  <Td numeric className="text-muted-text">{formatKrw(m?.feeKrw ?? 0)}</Td>
                  <Td numeric className="text-muted-text">{formatKrw(m?.costKrw ?? 0)}</Td>
                  <Td numeric className="text-muted-text">
                    {formatKrw(m?.freightKrw ?? 0)}
                    {m && m.estimatedFreightOrders > 0 && <div className="text-meta">{m.estimatedFreightOrders}건 추정</div>}
                  </Td>
                  <Td numeric className="text-muted-text">
                    {formatKrw((m?.shippingIncomeKrw ?? 0) - (m?.freightKrw ?? 0))}
                    <div className="text-meta">받은 배송비 {formatKrw(m?.shippingIncomeKrw ?? 0)}</div>
                  </Td>
                  <Td numeric className="text-muted-text">{formatKrw(m?.lossKrw ?? 0)}</Td>
                  <Td numeric>{m && m.orders + m.refundedOrders > m.uncostedOrders ? formatKrw(m.netKrw) : '—'}</Td>
                  <Td numeric className={cn(below(rate, target) && 'font-bold text-sale')}>{pct(rate)}</Td>
                  <Td numeric className="text-muted-text">{pct(target)}</Td>
                  <Td numeric>{formatCad(spend.get(month) ?? 0)}</Td>
                </tr>
              );
            })}
          </AdminTable>
          <p className="mt-4 max-w-[var(--measure-prose)] text-meta text-muted-text">
            순이익 = 매출 − 판매 수수료 − 원가 − 국제 운임 − 환불·분쟁 손실. 카드 결제 수수료는 Stripe 가 실제로
            뗀 금액이고, 정산 전이면 {feePct}%로 계산합니다. 원가는 주문에 연결한 매입 금액(GST 제외)이며, 연결한
            매입이 없으면 주문 때 저장한 원가입니다. 운임을 적지 않은 주문은 LTC 요율과
            품목별 예상 무게(상·하의 1.15kg, 아우터 1.5kg, 파카 3.5kg)로 계산하고, 가방·액세서리는 브랜드별 추정값을 씁니다.
            배송비 차액은 받은 배송비에서 운임을 뺀 것으로, 순이익에 이미 들어 있습니다.
            환율은 카드 결제가 정산된 비율이고, 정산 전이면 주문 때 저장한 값입니다. 시장환율 기록이 없던 주문은 960원으로 계산해 「환율 추정」으로 셉니다. 환불한 금액은 주문한 달의 매출에서 빼며, 전액 환불한 주문도 수수료와 이미
            쓴 돈은 손실로 남습니다. 목표는 판매가 공식의 최저 순마진 5%입니다. 매입 (CAD)는 그달 실제로 쓴
            돈이며 GST를 포함합니다.{testCount > 0 && ` 테스트 결제 ${testCount}건은 뺐습니다.`} 스마트스토어
            매출은 들어 있지 않습니다.
          </p>

          <section className="mt-12">
            <h2 className="text-editorial font-bold text-ink">분기별 세금 자료 (CAD)</h2>
            <AdminTable head={<><Th>분기</Th><Th numeric>카드 매출</Th><Th numeric>환불</Th><Th numeric>매입 (GST 제외)</Th><Th numeric>매입 GST</Th></>}>
              {quarters.map((q) => (
                <tr key={q.quarter} className="border-b border-outline">
                  <Td className="whitespace-nowrap font-bold">{q.quarter}</Td>
                  <Td numeric>
                    {formatCad(q.salesCadCents)}
                    <div className="text-meta text-muted-text">{q.salesCount}건</div>
                    {q.unsettledCount > 0 && <div className="text-meta font-bold text-sale">정산 전 {q.unsettledCount}건 빠짐</div>}
                  </Td>
                  <Td numeric>{formatCad(q.refundsCadCents)}</Td>
                  <Td numeric>{formatCad(q.purchasesCadCents)}</Td>
                  <Td numeric>{formatCad(q.purchaseGstCadCents)}</Td>
                </tr>
              ))}
            </AdminTable>
            <p className="mt-4 max-w-[var(--measure-prose)] text-meta text-muted-text">
              캘거리 날짜 기준 1~3월, 4~6월, 7~9월, 10~12월입니다. 카드 매출은 Stripe 가 CAD로 정산한 총액(수수료를
              빼기 전)이고, 매입은 매입 기록에 적은 날짜를 씁니다. 스마트스토어 매출은 CAD 환산 기준을 정하기
              전이라 들어 있지 않습니다. 여러 번 나눠 환불한 주문은 마지막 환불일의 분기에 모아 잡힙니다.
            </p>
          </section>
        </>
      )}
    </>
  );
}
