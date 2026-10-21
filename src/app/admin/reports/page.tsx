import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyState } from '@/components/ui/states';
import { ButtonLink } from '@/components/ui/button';
import { requireAdminPage } from '@/lib/admin/guard';
import { kstMonth, marginRate, monthlyPurchaseSpend, monthlyReport, type ReportOrder } from '@/lib/admin/ops';
import { hasSupabaseEnv } from '@/lib/env';
import { formatCad, formatKrw } from '@/lib/money';
import { createAdminClient } from '@/lib/supabase/admin';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: '매출·마진' };

/**
 * 매출·마진 (docs/IA.md `/admin/reports`).
 *
 * **환율은 주문에 저장된 스냅샷만 쓴다**(규칙 7) — 오늘 환율로 지난달을 다시 계산하면
 * 숫자가 매일 바뀐다. 원가 스냅샷이나 환율이 빠진 품목은 매출에는 넣고 마진에서는 빼며,
 * 몇 개가 빠졌는지 밝힌다. 계산은 전부 `lib/admin/ops.ts`(테스트 있음).
 *
 * `fx_cad_krw` · `cost_snapshot_cad_cents` · `shipping_cost_cad_cents` 는 `authenticated` 에
 * grant 되지 않은 컬럼이라 service_role 로 읽는다. 관리자 확인이 먼저다.
 *
 * 마진 미달 표시는 §14 그대로 — 그 수치만 `#e8005d`, 행을 칠하지 않는다.
 */

type OrderWithItems = Omit<ReportOrder, 'items' | 'fx_cad_krw'> & {
  fx_cad_krw: number | string | null;
  order_items: ReportOrder['items'] | null;
};

const pct = (r: number | null) => (r == null ? '—' : `${(r * 100).toFixed(1)}%`);

export default async function AdminReportsPage() {
  const header = <AdminHeader title="매출·마진" lead="주문 시점 환율 기준. 최근 12개월." />;
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="매출" /></>;
  await requireAdminPage('/admin/reports');

  const supabase = createAdminClient();
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 12);
  const sinceIso = since.toISOString();

  const [ordersRes, purchasesRes, shipmentsRes, settingsRes] = await Promise.all([
    supabase
      .from('orders')
      .select('placed_at, status, total_krw, shipping_krw, fx_cad_krw, order_items(qty, unit_price_krw, cost_snapshot_cad_cents)')
      .gte('placed_at', sinceIso)
      .limit(10000),
    supabase
      .from('purchases')
      .select('purchased_at, unit_cost_cad_cents, qty, gst_cad_cents, handling_fee_cad_cents')
      .gte('purchased_at', sinceIso)
      .limit(10000),
    supabase.from('shipments').select('shipped_at, created_at, shipping_cost_cad_cents').gte('created_at', sinceIso).limit(10000),
    supabase.from('settings').select('value').eq('key', 'pricing').maybeSingle(),
  ]);

  const error = ordersRes.error || purchasesRes.error || shipmentsRes.error;
  const orders: ReportOrder[] = ((ordersRes.data ?? []) as unknown as OrderWithItems[]).map((o) => ({
    ...o,
    // numeric 은 PostgREST 에서 문자열로 올 수 있다
    fx_cad_krw: o.fx_cad_krw == null ? null : Number(o.fx_cad_krw),
    items: o.order_items ?? [],
  }));
  const months = monthlyReport(orders);
  const spend = new Map(monthlyPurchaseSpend(purchasesRes.data ?? []).map((m) => [m.month, m.totalCents]));
  const freight = new Map<string, number>();
  for (const s of shipmentsRes.data ?? []) {
    if (s.shipping_cost_cad_cents == null) continue;
    const m = kstMonth(s.shipped_at ?? s.created_at);
    freight.set(m, (freight.get(m) ?? 0) + s.shipping_cost_cad_cents);
  }

  const pricing = (settingsRes.data?.value ?? {}) as Record<string, unknown>;
  const minMargin = typeof pricing.min_margin_rate === 'number' ? pricing.min_margin_rate : 0.12;

  // 매입·운임만 있고 주문이 없는 달도 표에 나와야 한다
  const allMonths = [...new Set([...months.map((m) => m.month), ...spend.keys(), ...freight.keys()])].sort().reverse();
  const byMonth = new Map(months.map((m) => [m.month, m]));

  const total = months.reduce(
    (acc, m) => ({
      revenue: acc.revenue + m.revenueKrw,
      orders: acc.orders + m.orders,
      cost: acc.cost + m.costKrw,
      costed: acc.costed + m.costedGoodsKrw,
      uncosted: acc.uncosted + m.uncostedItems,
    }),
    { revenue: 0, orders: 0, cost: 0, costed: 0, uncosted: 0 },
  );
  const totalRate = marginRate({ costKrw: total.cost, costedGoodsKrw: total.costed });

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
            <StatCard label="12개월 매출" value={formatKrw(total.revenue)} note={`${total.orders}건 · 배송비 포함`} />
            <StatCard label="12개월 마진율" value={pct(totalRate)} note={`최저 기준 ${pct(minMargin)}`} alert={totalRate != null && totalRate < minMargin} />
            <StatCard label="12개월 매입" value={formatCad([...spend.values()].reduce((a, b) => a + b, 0))} note="GST·수수료 포함" />
            <StatCard label="마진 계산 제외 품목" value={String(total.uncosted)} unit="개" note="원가·환율 스냅샷 없음" alert={total.uncosted > 0} />
          </div>

          <AdminTable head={<><Th>월</Th><Th numeric>주문</Th><Th numeric>매출</Th><Th numeric>상품 매출</Th><Th numeric>원가 (원화)</Th><Th numeric>마진</Th><Th numeric>마진율</Th><Th numeric>매입 (CAD)</Th><Th numeric>운임 (CAD)</Th></>}>
            {allMonths.map((month) => {
              const m = byMonth.get(month);
              const rate = m ? marginRate(m) : null;
              return (
                <tr key={month} className="border-b border-outline">
                  <Td className="whitespace-nowrap font-bold">{month}</Td>
                  <Td numeric>{m?.orders ?? 0}</Td>
                  <Td numeric>{formatKrw(m?.revenueKrw ?? 0)}</Td>
                  <Td numeric className="text-muted-text">{formatKrw(m?.goodsKrw ?? 0)}</Td>
                  <Td numeric className="text-muted-text">
                    {formatKrw(m?.costKrw ?? 0)}
                    {m && m.uncostedItems > 0 && <div className="text-meta">{m.uncostedItems}개 제외</div>}
                  </Td>
                  <Td numeric>{m ? formatKrw(m.costedGoodsKrw - m.costKrw) : '—'}</Td>
                  <Td numeric className={cn(rate != null && rate < minMargin && 'font-bold text-sale')}>{pct(rate)}</Td>
                  <Td numeric>{formatCad(spend.get(month) ?? 0)}</Td>
                  <Td numeric>{formatCad(freight.get(month) ?? 0)}</Td>
                </tr>
              );
            })}
          </AdminTable>
          <p className="mt-4 text-meta text-muted-text">
            마진 = 상품 매출 − 원가. 결제 수수료·운임·관세 대납분은 빼지 않은 값입니다. 결제 전·취소·환불 주문은 매출에서 제외합니다.
          </p>
        </>
      )}
    </>
  );
}
