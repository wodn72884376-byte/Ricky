import Link from 'next/link';
import { ADMIN_BUTTON, ADMIN_CONTROL, AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyResult } from '@/components/ui/states';
import { requireAdminPage } from '@/lib/admin/guard';
import { AVAILABILITY_KO, one } from '@/lib/admin/labels';
import { supplierSellability, type Sellability } from '@/lib/admin/ops';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { loadOpsSettings } from '@/lib/admin/settings';
import { formatElapsed } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { BRAND_COLUMNS } from '@/lib/nav';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: '재고' };

/**
 * 재고 (docs/IA.md `/admin/inventory`).
 *
 * **RICKY 는 창고 재고를 두지 않는다** (운영자 확인 2026-10-09). 모든 옵션이 주문매입이고,
 * 판매 여부는 캐나다 공식몰 재고를 실시간으로 수집한 결과가 정한다(규칙 6).
 * 그래서 이 화면에는 수정할 수량이 없다 — 옵션마다 "지금 팔 수 있는가"와 그 근거를 보여준다.
 *
 * 판정은 `supplierSellability` 이고 store_variants 뷰의 `purchasable` 과 같은 기준이다.
 * 이 화면이 '판매 가능'이라고 하는데 스토어가 결제를 막는 일이 없어야 한다.
 */

type VariantRow = {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  products: { name: string; brands: { name: string; slug: string } | { name: string; slug: string }[] | null } | null;
  supplier_listings: { availability: string; last_success_at: string | null; fail_count: number; active: boolean; product_url: string }[] | null;
};

const STATUS_KO: Record<Sellability, string> = {
  sellable: '판매 가능',
  sold_out: '공식몰 품절',
  unknown: '재고 표기 없음',
  stale: '확인 만료',
  never: '확인 전',
  unlisted: '공식몰 미등록',
};

const BLOCKED: Sellability[] = ['stale', 'never', 'unlisted', 'unknown'];

const VIEWS = [
  { value: '', label: '전체' },
  { value: 'sellable', label: '판매 가능' },
  { value: 'sold_out', label: '공식몰 품절' },
  { value: 'blocked', label: '확인 안 됨' },
];

export default async function AdminInventoryPage({ searchParams }: PageProps<'/admin/inventory'>) {
  const sp = await searchParams;
  const q = typeof sp.q === 'string' ? sp.q.trim() : '';
  const view = typeof sp.view === 'string' ? sp.view : '';
  const brand = typeof sp.brand === 'string' ? sp.brand : '';

  const header = <AdminHeader title="재고" lead="공식몰 재고를 실시간으로 확인한 결과입니다. 확인이 끊긴 옵션은 결제가 막힙니다." />;
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="재고" /></>;
  await requireAdminPage('/admin/inventory');

  const supabase = await createClient();
  const settings = await loadOpsSettings(supabase);

  // 1,000행 상한을 넘는다 — 나눠 받는다 (lib/supabase/fetch-all.ts)
  const { data, error } = await fetchAll((from, to) =>
    supabase
      .from('product_variants')
      .select('id, sku, size, color, products(name, brands(name, slug)), supplier_listings(availability, last_success_at, fail_count, active, product_url)')
      .eq('active', true)
      .order('sku')
      .order('id')
      .range(from, to),
  );

  const all = ((data ?? []) as unknown as VariantRow[]).map((v) => {
    const b = one(v.products?.brands);
    const listing = (v.supplier_listings ?? []).find((l) => l.active) ?? null;
    return {
      ...v,
      product: v.products?.name ?? '',
      brandName: b?.name ?? '',
      brandSlug: b?.slug ?? '',
      listing,
      status: supplierSellability(listing, { hours: settings.freshnessHours }),
    };
  });

  const count = (s: Sellability[]) => all.filter((r) => s.includes(r.status)).length;
  const sellable = count(['sellable']);
  const soldOut = count(['sold_out']);
  const blocked = count(BLOCKED);

  const filtered = all.filter((r) => {
    if (view === 'sellable' && r.status !== 'sellable') return false;
    if (view === 'sold_out' && r.status !== 'sold_out') return false;
    if (view === 'blocked' && !BLOCKED.includes(r.status)) return false;
    if (brand && r.brandSlug !== brand) return false;
    if (q && !`${r.product} ${r.sku}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });
  const visible = filtered.slice(0, 300);
  const filtering = Boolean(q || view || brand);

  return (
    <>
      {header}

      {!error && (
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="판매 중인 옵션" value={all.length.toLocaleString('ko-KR')} unit="개" />
          <StatCard label="지금 판매 가능" value={sellable.toLocaleString('ko-KR')} unit="개" note={`${settings.freshnessHours}시간 안에 재고 확인`} />
          <StatCard label="공식몰 품절" value={soldOut.toLocaleString('ko-KR')} unit="개" />
          <StatCard label="확인 안 됨 — 결제 막힘" value={blocked.toLocaleString('ko-KR')} unit="개" alert={blocked > 0} href="/admin/monitoring" />
        </div>
      )}

      <form method="get" className="mt-8 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-2">
          <span className="text-meta font-bold text-ink">상품명·SKU</span>
          <input type="search" name="q" defaultValue={q} className={`${ADMIN_CONTROL} w-56`} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-meta font-bold text-ink">브랜드</span>
          <select name="brand" defaultValue={brand} className={ADMIN_CONTROL}>
            <option value="">전체</option>
            {BRAND_COLUMNS.map((b) => <option key={b.slug} value={b.slug}>{b.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-meta font-bold text-ink">상태</span>
          <select name="view" defaultValue={view} className={ADMIN_CONTROL}>
            {VIEWS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </label>
        <button type="submit" className={ADMIN_BUTTON}>거르기</button>
        {filtering && (
          <Link href="/admin/inventory" className="flex h-11 items-center text-meta text-muted-text underline underline-offset-4">
            조건 지우기
          </Link>
        )}
      </form>

      {error && <LoadError what="재고" />}
      {!error && visible.length === 0 && (
        <div className="mt-8">
          <EmptyResult message={filtering ? '조건에 맞는 옵션이 없습니다' : '등록된 상품 옵션이 없습니다'} />
        </div>
      )}

      {visible.length > 0 && (
        <>
          <p className="mt-6 text-meta text-muted-text">
            {filtered.length.toLocaleString('ko-KR')}개{filtered.length > visible.length && ` 중 ${visible.length}개 표시 — 조건을 좁혀 주십시오`}
          </p>
          <AdminTable className="mt-2" head={<><Th>상태</Th><Th>상품 · 옵션</Th><Th>공식몰 표기</Th><Th>마지막 확인</Th><Th numeric>연속 실패</Th><Th>공식몰</Th></>}>
            {visible.map((r) => {
              const failing = (r.listing?.fail_count ?? 0) >= settings.maxFail;
              return (
                <tr key={r.id} className="border-b border-outline">
                  <Td
                    className={cn(
                      'whitespace-nowrap font-bold',
                      r.status === 'sellable' ? 'text-ink' : BLOCKED.includes(r.status) && r.status !== 'never' && r.status !== 'unlisted' ? 'text-sale' : 'text-muted-text',
                    )}
                  >
                    {STATUS_KO[r.status]}
                  </Td>
                  <Td>
                    <div className="text-meta text-muted-text">{r.brandName}</div>
                    <div>{r.product}</div>
                    <div className="text-meta text-muted-text">{[r.color, r.size].filter(Boolean).join(' / ')} · {r.sku}</div>
                  </Td>
                  <Td className="whitespace-nowrap text-muted-text">{r.listing ? AVAILABILITY_KO[r.listing.availability] ?? r.listing.availability : '—'}</Td>
                  <Td className="whitespace-nowrap text-muted-text">{r.listing?.last_success_at ? formatElapsed(r.listing.last_success_at) : '없음'}</Td>
                  <Td numeric className={cn(failing && 'font-bold text-sale')}>{r.listing?.fail_count ?? '—'}</Td>
                  <Td>
                    {r.listing ? (
                      <a href={r.listing.product_url} target="_blank" rel="noopener noreferrer" className="text-meta text-ink underline underline-offset-4">열기</a>
                    ) : '—'}
                  </Td>
                </tr>
              );
            })}
          </AdminTable>
        </>
      )}
    </>
  );
}
