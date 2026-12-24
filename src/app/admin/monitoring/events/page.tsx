import Link from 'next/link';
import { ADMIN_BUTTON, ADMIN_CONTROL, AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { EmptyResult } from '@/components/ui/states';
import { requireAdminPage } from '@/lib/admin/guard';
import { EVENT_KO, one } from '@/lib/admin/labels';
import { formatAbDateTime } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { formatCad, formatKrw } from '@/lib/money';
import { createClient } from '@/lib/supabase/server';
import type { Json, ListingEventType } from '@/lib/supabase/types';
import { resolveEvent } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: '변동 이벤트' };

/**
 * 공식몰 변동 기록 — 품절·재입고·가격·세일·원산지·판매중단.
 *
 * `needs_review` 는 수집기가 자동으로 처리하지 못하고 운영자 판단을 기다리는 건이다
 * (가격이 바뀌어 판매가를 다시 정해야 하는 경우 등). 기본 정렬은 최신순.
 */

type EventRow = {
  id: number;
  type: string;
  before: Json | null;
  after: Json | null;
  occurred_at: string;
  action_taken: string | null;
  needs_review: boolean;
  resolved_at: string | null;
  supplier_listings: {
    product_url: string;
    brands: { name: string } | { name: string }[] | null;
    product_variants: { sku: string; products: { name: string } | { name: string }[] | null } | null;
  } | null;
};

const TYPES = Object.keys(EVENT_KO) as ListingEventType[];

/** before/after 를 한 줄로. 가격 필드는 CAD 로 읽기 좋게 */
function describe(v: Json | null): string {
  if (v == null) return '—';
  if (typeof v !== 'object' || Array.isArray(v)) return String(v);
  return Object.entries(v)
    .map(([k, val]) =>
      typeof val === 'number' && k.endsWith('_cents') ? `${k === 'cost_cad_cents' ? '원가' : k.replace(/_cad_cents|_cents/, '')} ${formatCad(val)}`
      : typeof val === 'number' && k.endsWith('_krw') ? `판매가 ${formatKrw(val)}`
      : `${k} ${String(val)}`,
    )
    .join(' · ');
}

export default async function AdminEventsPage({ searchParams }: PageProps<'/admin/monitoring/events'>) {
  const sp = await searchParams;
  const type = typeof sp.type === 'string' && (TYPES as string[]).includes(sp.type) ? (sp.type as ListingEventType) : '';
  const review = sp.review === '1';

  const header = (
    <AdminHeader
      title="변동 이벤트"
      lead="공식몰에서 바뀐 것들. 확인 대기는 판단이 필요한 건입니다."
      actions={<Link href="/admin/monitoring" className="text-util font-bold text-ink underline underline-offset-4">모니터링으로</Link>}
    />
  );
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="이벤트" /></>;
  await requireAdminPage('/admin/monitoring/events');

  const supabase = await createClient();
  let query = supabase
    .from('listing_events')
    .select('id, type, before, after, occurred_at, action_taken, needs_review, resolved_at, supplier_listings(product_url, brands(name), product_variants(sku, products(name)))')
    .order('occurred_at', { ascending: false })
    .limit(300);
  if (type) query = query.eq('type', type);
  if (review) query = query.eq('needs_review', true).is('resolved_at', null);

  const { data, error } = await query;
  const rows = (data ?? []) as unknown as EventRow[];
  const filtering = Boolean(type || review);

  return (
    <>
      {header}

      <form method="get" className="mt-8 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-2">
          <span className="text-meta font-bold text-ink">종류</span>
          <select name="type" defaultValue={type} className={ADMIN_CONTROL}>
            <option value="">전체</option>
            {TYPES.map((t) => <option key={t} value={t}>{EVENT_KO[t]}</option>)}
          </select>
        </label>
        <label className="flex h-11 items-center gap-2 text-body text-ink">
          <input type="checkbox" name="review" value="1" defaultChecked={review} className="size-4 accent-ink" />
          확인 대기만
        </label>
        <button type="submit" className={ADMIN_BUTTON}>거르기</button>
        {filtering && (
          <Link href="/admin/monitoring/events" className="flex h-11 items-center text-meta text-muted-text underline underline-offset-4">
            조건 지우기
          </Link>
        )}
      </form>

      {error && <LoadError what="이벤트" />}
      {!error && rows.length === 0 && (
        <div className="mt-8">
          <EmptyResult message={filtering ? '조건에 맞는 이벤트가 없습니다' : '아직 기록된 변동이 없습니다'} />
        </div>
      )}

      {rows.length > 0 && (
        <AdminTable className="[&>table]:min-w-[1080px]" head={<><Th>시각</Th><Th>종류</Th><Th>상품 · SKU</Th><Th>전</Th><Th>후</Th><Th>자동 처리</Th><Th>확인</Th></>}>
          {rows.map((r) => {
            const listing = r.supplier_listings;
            const variant = listing?.product_variants;
            const pending = r.needs_review && !r.resolved_at;
            return (
              <tr key={r.id} className="border-b border-outline">
                <Td className="whitespace-nowrap text-muted-text">{formatAbDateTime(r.occurred_at)}</Td>
                <Td className={pending ? 'whitespace-nowrap font-bold text-sale' : 'whitespace-nowrap'}>{EVENT_KO[r.type] ?? r.type}</Td>
                <Td>
                  <div className="text-meta text-muted-text">{one(listing?.brands)?.name}</div>
                  <div>{one(variant?.products)?.name}</div>
                  <div className="text-meta text-muted-text">{variant?.sku}</div>
                </Td>
                <Td className="text-meta">{describe(r.before)}</Td>
                <Td className="text-meta">{describe(r.after)}</Td>
                <Td className="text-meta text-muted-text">{r.action_taken ?? '—'}</Td>
                <Td className="whitespace-nowrap">
                  {pending ? (
                    <form action={resolveEvent}>
                      <input type="hidden" name="id" value={r.id} />
                      <button type="submit" className="h-9 rounded-ghost border border-outline px-3 text-meta font-bold text-ink hover:border-ink">
                        확인함
                      </button>
                    </form>
                  ) : r.resolved_at ? (
                    <span className="text-meta text-muted-text">{formatAbDateTime(r.resolved_at)}</span>
                  ) : (
                    <span className="text-meta text-muted-text">—</span>
                  )}
                </Td>
              </tr>
            );
          })}
        </AdminTable>
      )}
    </>
  );
}
