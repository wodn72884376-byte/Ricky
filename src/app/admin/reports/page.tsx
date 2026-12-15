import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyState } from '@/components/ui/states';
import { ButtonLink } from '@/components/ui/button';
import { requireAdminPage } from '@/lib/admin/guard';
import { monthlyPurchaseSpend, monthlyReport, netMarginRate, targetNetMarginRate, type ReportOrder } from '@/lib/admin/ops';
import { hasSupabaseEnv } from '@/lib/env';
import { formatCad, formatKrw } from '@/lib/money';
import { createAdminClient } from '@/lib/supabase/admin';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: '매출·마진' };

/**
 * 매출·순이익 (docs/IA.md `/admin/reports`).
 *
 * **순이익 기준이다** (2026-12-14): 매출에서 판매 수수료·원가·배대지·운임을 뺀다. 수수료율과
 * 배대지는 판매가 공식(`STORE_PRICING`)과 같은 값이라, 판매가를 정한 기준으로 실적을 잰다.
 * 목표는 그 주문을 공식대로 팔았을 때의 순마진율이다 — 브랜드·카테고리마다 다르므로
 * (아우터 10% · 그 외 15% · 캐나다구스·코치 5%) 한 숫자로 된 최저 기준을 쓰지 않는다.
 *
 * **환율은 주문에 저장된 스냅샷만 쓴다**(규칙 7). 계산은 전부 `lib/admin/ops.ts`(테스트 있음).
 *
 * `fx_cad_krw` · `cost_snapshot_cad_cents` · `shipping_cost_cad_cents` 는 `authenticated` 에
 * grant 되지 않은 컬럼이라 service_role 로 읽는다. 관리자 확인이 먼저다.
 *
 * 목표 미달 표시는 §14 그대로 — 그 수치만 `#e8005d`, 행을 칠하지 않는다.
 */

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type OrderRow = {
  placed_at: string;
  status: string;
  total_krw: number;
  shipping_krw: number;
  fx_cad_krw: number | string | null;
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

function toReportOrder(o: OrderRow): ReportOrder {
  const freights = (o.shipments ?? []).map((s) => s.shipping_cost_cad_cents).filter((c): c is number => c != null);
  return {
    placed_at: o.placed_at,
    status: o.status,
    total_krw: o.total_krw,
    shipping_krw: o.shipping_krw,
    // numeric 은 PostgREST 에서 문자열로 올 수 있다
    fx_cad_krw: o.fx_cad_krw == null ? null : Number(o.fx_cad_krw),
    freight_cad_cents: freights.length ? freights.reduce((a, b) => a + b, 0) : null,
    items: (o.order_items ?? []).map((it) => {
      const product = first(first(it.product_variants)?.products ?? null);
      return {
        qty: it.qty,
        unit_price_krw: it.unit_price_krw,
        cost_snapshot_cad_cents: it.cost_snapshot_cad_cents,
        category: product?.category ?? null,
        brand_slug: first(product?.brands ?? null)?.slug ?? null,
      };
    }),
  };
}

const pct = (r: number | null) => (r == null ? '—' : `${(r * 100).toFixed(1)}%`);
const below = (rate: number | null, target: number | null) => rate != null && target != null && rate < target;

export default async function AdminReportsPage() {
  const header = <AdminHeader title="매출·순이익" lead="주문 시점 환율 기준. 최근 12개월." />;
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="매출" /></>;
  await requireAdminPage('/admin/reports');

  const supabase = createAdminClient();
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 12);
  const sinceIso = since.toISOString();

  const [ordersRes, purchasesRes] = await Promise.all([
    supabase
      .from('orders')
      .select(
        'placed_at, status, total_krw, shipping_krw, fx_cad_krw, shipments(shipping_cost_cad_cents), ' +
          'order_items(qty, unit_price_krw, cost_snapshot_cad_cents, product_variants(products(category, brands(slug))))',
      )
      .gte('placed_at', sinceIso)
      .limit(10000),
    supabase
      .from('purchases')
      .select('purchased_at, unit_cost_cad_cents, qty, gst_cad_cents, handling_fee_cad_cents')
      .gte('purchased_at', sinceIso)
      .limit(10000),
  ]);

  const error = ordersRes.error || purchasesRes.error;
  const months = monthlyReport(((ordersRes.data ?? []) as unknown as OrderRow[]).map(toReportOrder));
  const spend = new Map(monthlyPurchaseSpend(purchasesRes.data ?? []).map((m) => [m.month, m.totalCents]));

  // 매입만 있고 주문이 없는 달도 표에 나와야 한다
  const allMonths = [...new Set([...months.map((m) => m.month), ...spend.keys()])].sort().reverse();
  const byMonth = new Map(months.map((m) => [m.month, m]));

  const total = months.reduce(
    (acc, m) => ({
      revenueKrw: acc.revenueKrw + m.revenueKrw,
      orders: acc.orders + m.orders,
      costedRevenueKrw: acc.costedRevenueKrw + m.costedRevenueKrw,
      netKrw: acc.netKrw + m.netKrw,
      targetNetKrw: acc.targetNetKrw + m.targetNetKrw,
      uncostedOrders: acc.uncostedOrders + m.uncostedOrders,
      unfreightedOrders: acc.unfreightedOrders + m.unfreightedOrders,
    }),
    { revenueKrw: 0, orders: 0, costedRevenueKrw: 0, netKrw: 0, targetNetKrw: 0, uncostedOrders: 0, unfreightedOrders: 0 },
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
            message="아직 집계할 주문·매입이 없습니다. 결제가 스마트스토어에서 일어나는 동안에는 주문을 여기 등록해야 매출이 잡힙니다."
            action={<ButtonLink href="/admin/purchases" chevron>매입 기록하기</ButtonLink>}
          />
        </div>
      )}

      {allMonths.length > 0 && (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="12개월 매출" value={formatKrw(total.revenueKrw)} note={`${total.orders}건 · 배송비 포함`} />
            <StatCard label="12개월 순이익" value={formatKrw(total.netKrw)} note="수수료·원가·배대지·운임 차감" />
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
              note={`원가·환율 스냅샷 없음 · 운임 미기록 ${total.unfreightedOrders}건`}
              alert={total.uncostedOrders > 0}
            />
          </div>

          <AdminTable head={<><Th>월</Th><Th numeric>주문</Th><Th numeric>매출</Th><Th numeric>수수료</Th><Th numeric>원가·배대지</Th><Th numeric>운임</Th><Th numeric>순이익</Th><Th numeric>순마진율</Th><Th numeric>목표</Th><Th numeric>매입 (CAD)</Th></>}>
            {allMonths.map((month) => {
              const m = byMonth.get(month);
              const rate = m ? netMarginRate(m) : null;
              const target = m ? targetNetMarginRate(m) : null;
              return (
                <tr key={month} className="border-b border-outline">
                  <Td className="whitespace-nowrap font-bold">{month}</Td>
                  <Td numeric>{m?.orders ?? 0}</Td>
                  <Td numeric>
                    {formatKrw(m?.revenueKrw ?? 0)}
                    {m && m.uncostedOrders > 0 && <div className="text-meta text-muted-text">{m.uncostedOrders}건 제외</div>}
                  </Td>
                  <Td numeric className="text-muted-text">{formatKrw(m?.feeKrw ?? 0)}</Td>
                  <Td numeric className="text-muted-text">{formatKrw(m?.costKrw ?? 0)}</Td>
                  <Td numeric className="text-muted-text">
                    {formatKrw(m?.freightKrw ?? 0)}
                    {m && m.unfreightedOrders > 0 && <div className="text-meta">{m.unfreightedOrders}건 미기록</div>}
                  </Td>
                  <Td numeric>{m && m.costedRevenueKrw > 0 ? formatKrw(m.netKrw) : '—'}</Td>
                  <Td numeric className={cn(below(rate, target) && 'font-bold text-sale')}>{pct(rate)}</Td>
                  <Td numeric className="text-muted-text">{pct(target)}</Td>
                  <Td numeric>{formatCad(spend.get(month) ?? 0)}</Td>
                </tr>
              );
            })}
          </AdminTable>
          <p className="mt-4 text-meta text-muted-text">
            순이익 = 매출 − 판매 수수료 6% − (원가 + 배대지 CA$6) − 국제 운임. 환율은 주문 시점 값입니다.
            순마진율은 원가를 아는 주문의 매출로 나눕니다. 목표는 같은 주문을 판매가 공식대로 팔았을 때의
            순마진율입니다. 운임이 아직 기록되지 않은 주문은 운임 0으로 계산하므로 순이익이 그만큼 크게
            잡힙니다. 결제 전·취소·환불 주문은 매출에서 제외합니다. 매입 (CAD)는 그달 실제로 쓴 돈이며
            GST를 포함합니다.
          </p>
        </>
      )}
    </>
  );
}
