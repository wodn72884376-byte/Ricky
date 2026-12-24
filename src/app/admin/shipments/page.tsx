import Link from 'next/link';
import { ADMIN_BUTTON, ADMIN_CONTROL, AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyResult, EmptyState } from '@/components/ui/states';
import { ButtonLink } from '@/components/ui/button';
import { requireAdminPage } from '@/lib/admin/guard';
import { CUSTOMS_KO, one } from '@/lib/admin/labels';
import { isShipmentLate } from '@/lib/admin/ops';
import { formatElapsed, formatKoDate } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { formatCad } from '@/lib/money';
import { ORDER_STATUS_KO } from '@/lib/orders';
import { createAdminClient } from '@/lib/supabase/admin';
import type { CustomsStatus, OrderStatus } from '@/lib/supabase/types';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: '배송' };

/**
 * 배송 (docs/IA.md `/admin/shipments`).
 *
 * **service_role 로 읽는다.** `shipments.shipping_cost_cad_cents`(실제 지불 운임)는
 * 20260830000011 에서 `authenticated` 롤에 grant 되지 않았다 — 관리자도 같은 롤이라
 * 일반 클라이언트로는 읽을 수 없다. 그래서 `requireAdminPage` 를 먼저 통과한 뒤에만
 * `createAdminClient()` 를 만든다(RLS 우회이므로 순서가 중요하다).
 *
 * 운송장·통관 상태 수정은 주문 상세(`/admin/orders/[id]`)가 이미 한다. 여기는 목록과 현황이다.
 */

type ShipmentListRow = {
  id: string;
  carrier: string | null;
  tracking_no: string | null;
  chargeable_weight_g: number | null;
  oversize: boolean;
  shipping_cost_cad_cents: number | null;
  customs_state: CustomsStatus;
  shipped_at: string | null;
  delivered_at: string | null;
  created_at: string;
  orders: { id: string; order_no: string; receiver_name: string; status: OrderStatus } | { id: string; order_no: string; receiver_name: string; status: OrderStatus }[] | null;
};

const VIEWS = [
  { value: '', label: '진행 중' },
  { value: 'held', label: '통관 보류' },
  { value: 'delivered', label: '배송 완료' },
  { value: 'all', label: '전체' },
];

/** 출고 후 이 일수가 지나도 도착하지 않으면 눈에 띄게 — 안내 기간(영업일 7~14일)의 끝 */
const LATE_DAYS = 18;

export default async function AdminShipmentsPage({ searchParams }: PageProps<'/admin/shipments'>) {
  const sp = await searchParams;
  const view = typeof sp.view === 'string' ? sp.view : '';

  const header = <AdminHeader title="배송" lead="출고부터 도착까지. 운송장, 날짜, 통관 상태, 운임은 주문 상세에서 적습니다." />;
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="배송" /></>;
  await requireAdminPage('/admin/shipments');

  const supabase = createAdminClient();
  let query = supabase
    .from('shipments')
    .select('id, carrier, tracking_no, chargeable_weight_g, oversize, shipping_cost_cad_cents, customs_state, shipped_at, delivered_at, created_at, orders(id, order_no, receiver_name, status)')
    .order('created_at', { ascending: false })
    .limit(500);
  if (view === '') query = query.is('delivered_at', null);
  if (view === 'held') query = query.eq('customs_state', 'held');
  if (view === 'delivered') query = query.not('delivered_at', 'is', null);

  const { data, error } = await query;
  const rows = (data ?? []) as unknown as ShipmentListRow[];
  const isLate = (r: ShipmentListRow) => isShipmentLate(r, LATE_DAYS);

  const inTransit = rows.filter((r) => r.shipped_at && !r.delivered_at).length;
  const held = rows.filter((r) => r.customs_state === 'held').length;
  const late = rows.filter(isLate).length;
  const costTotal = rows.reduce((s, r) => s + (r.shipping_cost_cad_cents ?? 0), 0);

  return (
    <>
      {header}

      <form method="get" className="mt-8 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-2">
          <span className="text-meta font-bold text-ink">보기</span>
          <select name="view" defaultValue={view} className={ADMIN_CONTROL}>
            {VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
          </select>
        </label>
        <button type="submit" className={ADMIN_BUTTON}>거르기</button>
      </form>

      {error && <LoadError what="배송" />}

      {!error && rows.length === 0 && (
        view === '' ? (
          <div className="mt-8 border border-outline">
            <EmptyState
              className="items-center px-6 py-16 text-center"
              /* 스마트스토어 주문은 이 DB로 들어오지 않는다. 등록하는 기능도 없다.
                 "배송이 없다"와 "여기로는 안 들어온다"를 구분해 밝힌다. */
              message="진행 중인 배송이 없습니다. 카드 결제 주문에 송장이나 출고일을 적으면 여기 쌓입니다. 스마트스토어 배송은 스마트스토어센터에서 확인해 주십시오."
              action={<ButtonLink href="/admin/orders" chevron>주문 보기</ButtonLink>}
            />
          </div>
        ) : (
          <div className="mt-8"><EmptyResult message="조건에 맞는 배송이 없습니다" /></div>
        )
      )}

      {rows.length > 0 && (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="이동 중" value={String(inTransit)} unit="건" />
            <StatCard label="통관 보류" value={String(held)} unit="건" alert={held > 0} />
            <StatCard label={`출고 ${LATE_DAYS}일 넘음`} value={String(late)} unit="건" alert={late > 0} />
            <StatCard label="운임 합계" value={formatCad(costTotal)} note="이 목록 기준" />
          </div>

          <AdminTable head={<><Th>주문</Th><Th>주문 상태</Th><Th>운송사 · 운송장</Th><Th numeric>과금 무게</Th><Th numeric>운임</Th><Th>통관</Th><Th>출고</Th><Th>도착</Th></>}>
            {rows.map((r) => {
              const order = one(r.orders);
              return (
                <tr key={r.id} className="border-b border-outline">
                  <Td>
                    {order ? (
                      <Link href={`/admin/orders/${order.id}`} className="font-mono text-meta text-ink underline underline-offset-4">{order.order_no}</Link>
                    ) : '—'}
                    <div className="text-meta text-muted-text">{order?.receiver_name}</div>
                  </Td>
                  <Td className="whitespace-nowrap">{order ? ORDER_STATUS_KO[order.status] : '—'}</Td>
                  <Td>
                    <div>{r.carrier ?? <span className="text-muted-text">미정</span>}</div>
                    <div className="font-mono text-meta text-muted-text">{r.tracking_no}</div>
                  </Td>
                  <Td numeric>
                    {r.chargeable_weight_g != null ? `${(r.chargeable_weight_g / 1000).toFixed(2)}kg` : '—'}
                    {r.oversize && <div className="text-meta font-bold text-ink">대형</div>}
                  </Td>
                  <Td numeric>{r.shipping_cost_cad_cents != null ? formatCad(r.shipping_cost_cad_cents) : '—'}</Td>
                  <Td className={cn('whitespace-nowrap', r.customs_state === 'held' && 'font-bold text-sale')}>{CUSTOMS_KO[r.customs_state]}</Td>
                  <Td className={cn('whitespace-nowrap', isLate(r) && 'font-bold text-sale')}>
                    {r.shipped_at ? formatElapsed(r.shipped_at) : <span className="text-muted-text">출고 전</span>}
                  </Td>
                  <Td className="whitespace-nowrap text-muted-text">{r.delivered_at ? formatKoDate(r.delivered_at) : '—'}</Td>
                </tr>
              );
            })}
          </AdminTable>
        </>
      )}
    </>
  );
}
