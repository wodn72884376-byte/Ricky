import Link from 'next/link';
import { ADMIN_BUTTON, ADMIN_CONTROL, AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyResult } from '@/components/ui/states';
import { requireAdminPage } from '@/lib/admin/guard';
import { PURCHASE_SOURCE_KO, one } from '@/lib/admin/labels';
import { calgaryDate, centsToCadInput, kstMonth, monthlyPurchaseSpend, purchaseTotalCents } from '@/lib/admin/ops';
import { loadOpsSettings } from '@/lib/admin/settings';
import { formatKoDate } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { formatCad } from '@/lib/money';
import { createClient } from '@/lib/supabase/server';
import type { PurchaseSource } from '@/lib/supabase/types';
import { PurchaseForm } from './purchase-form';
import { previousMonth, readPrefill } from './purchase-input';

export const dynamic = 'force-dynamic';
export const metadata = { title: '매입' };

/**
 * 현지 매입 기록 (docs/IA.md `/admin/purchases`).
 *
 * 원가(CAD)가 나오는 화면이다 — 관리자 전용(규칙 1). 고객 경로 어디에서도 이 표를 읽지 않는다.
 * 금액은 cent 정수로 저장하고 표시할 때만 `formatCad` 를 거친다.
 */

type PurchaseListRow = {
  id: string;
  qty: number;
  unit_cost_cad_cents: number;
  gst_cad_cents: number;
  handling_fee_cad_cents: number;
  source: PurchaseSource;
  purchased_at: string;
  note: string | null;
  orders: { order_no: string } | { order_no: string }[] | null;
  product_variants: {
    sku: string;
    size: string | null;
    color: string | null;
    products: { name: string; brands: { name: string } | { name: string }[] | null } | null;
  } | null;
};

export default async function AdminPurchasesPage({ searchParams }: PageProps<'/admin/purchases'>) {
  const sp = await searchParams;
  const month = typeof sp.month === 'string' && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : '';
  // 주문 상세의 `매입 기록` 링크로 들어왔으면 새 매입 폼을 채운다. `source` 는 거르기와 이름이 같아 그때는 거르지 않는다
  const prefill = readPrefill(sp);
  const source = !prefill && typeof sp.source === 'string' && sp.source in PURCHASE_SOURCE_KO ? (sp.source as PurchaseSource) : '';

  const header = <AdminHeader title="매입" lead="캘거리에서 산 기록. 원가는 여기에만 있습니다." />;
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="매입 기록" /></>;
  await requireAdminPage(prefill ? `/admin/purchases?${new URLSearchParams(prefill.values)}` : '/admin/purchases');

  const supabase = await createClient();
  const settings = await loadOpsSettings(supabase);

  const { data, error } = await supabase
    .from('purchases')
    .select('id, qty, unit_cost_cad_cents, gst_cad_cents, handling_fee_cad_cents, source, purchased_at, note, orders(order_no), product_variants(sku, size, color, products(name, brands(name)))')
    .order('purchased_at', { ascending: false })
    .limit(1000);
  const all = (data ?? []) as unknown as PurchaseListRow[];
  // 위 카드는 전체 기준이고 거르기는 표에만 건다
  const rows = all.filter((r) => (!month || kstMonth(r.purchased_at) === month) && (!source || r.source === source));
  const months = monthlyPurchaseSpend(all);
  // 매입은 캘거리에서 한다. 한국 날짜로 두면 저녁에 적을 때 내일 날짜가 들어간다
  const today = calgaryDate(new Date().toISOString());
  const thisMonth = months.find((m) => m.month === today.slice(0, 7));
  const lastMonth = months.find((m) => m.month === previousMonth(today.slice(0, 7)));
  const filtering = Boolean(month || source);

  return (
    <>
      {header}

      <section className="mt-10 border border-outline p-6">
        <h2 className="text-editorial font-bold text-ink">새 매입</h2>
        <PurchaseForm
          key={JSON.stringify(prefill)}
          today={today}
          prefill={prefill}
          defaultHandling={centsToCadInput(settings.handlingFeeCents)}
          gstPercent={String(Math.round(settings.gstRate * 1000) / 10)}
        />
      </section>

      {!error && all.length > 0 && (
        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          <StatCard label="이번 달 매입" value={thisMonth ? formatCad(thisMonth.totalCents) : formatCad(0)} note={`${thisMonth?.count ?? 0}건 · GST·수수료 포함`} />
          <StatCard label="지난 달" value={formatCad(lastMonth?.totalCents ?? 0)} note={`${lastMonth?.count ?? 0}건`} />
          <StatCard label="전체 기록" value={all.length.toLocaleString('ko-KR')} unit="건" note={all.length >= 1000 ? '최근 1,000건만 집계' : undefined} />
        </div>
      )}

      <form method="get" className="mt-10 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-2">
          <span className="text-meta font-bold text-ink">월</span>
          <select name="month" defaultValue={month} className={ADMIN_CONTROL}>
            <option value="">전체</option>
            {months.map((m) => <option key={m.month} value={m.month}>{m.month}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-meta font-bold text-ink">매입처</span>
          <select name="source" defaultValue={source} className={ADMIN_CONTROL}>
            <option value="">전체</option>
            {Object.entries(PURCHASE_SOURCE_KO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <button type="submit" className={ADMIN_BUTTON}>거르기</button>
        {filtering && (
          <Link href="/admin/purchases" className="flex h-11 items-center text-meta text-muted-text underline underline-offset-4">
            조건 지우기
          </Link>
        )}
      </form>

      {error && <LoadError what="매입 기록" />}
      {!error && rows.length === 0 && (
        <div className="mt-8">
          <EmptyResult message={filtering ? '조건에 맞는 매입이 없습니다' : '아직 기록한 매입이 없습니다'} />
        </div>
      )}

      {rows.length > 0 && (
        <AdminTable head={<><Th>매입일</Th><Th>상품 · 옵션</Th><Th numeric>수량</Th><Th numeric>단가</Th><Th numeric>GST</Th><Th numeric>수수료</Th><Th numeric>합계</Th><Th>매입처</Th><Th>주문</Th><Th>메모</Th></>}>
          {rows.map((r) => {
            const v = r.product_variants;
            const order = one(r.orders);
            return (
              <tr key={r.id} className="border-b border-outline">
                <Td className="whitespace-nowrap">{formatKoDate(r.purchased_at)}</Td>
                <Td>
                  <div className="text-meta text-muted-text">{one(v?.products?.brands)?.name}</div>
                  <div>{v?.products?.name}</div>
                  <div className="text-meta text-muted-text">{[v?.color, v?.size].filter(Boolean).join(' / ')} · {v?.sku}</div>
                </Td>
                <Td numeric>{r.qty}</Td>
                <Td numeric>{formatCad(r.unit_cost_cad_cents)}</Td>
                <Td numeric className="text-muted-text">{formatCad(r.gst_cad_cents)}</Td>
                <Td numeric className="text-muted-text">{formatCad(r.handling_fee_cad_cents)}</Td>
                <Td numeric className="font-bold">{formatCad(purchaseTotalCents(r))}</Td>
                <Td className="whitespace-nowrap">{PURCHASE_SOURCE_KO[r.source]}</Td>
                <Td className="whitespace-nowrap">{order ? <span className="font-mono text-meta">{order.order_no}</span> : <span className="text-meta text-muted-text">—</span>}</Td>
                <Td className="text-meta text-muted-text">{r.note}</Td>
              </tr>
            );
          })}
        </AdminTable>
      )}
    </>
  );
}
