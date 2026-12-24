import Link from 'next/link';
import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyState } from '@/components/ui/states';
import { requireAdminPage } from '@/lib/admin/guard';
import { buildCombined, type CombinedCell, type CombinedListing } from '@/lib/admin/combined-stock';
import { AVAILABILITY_KO, one } from '@/lib/admin/labels';
import { loadOpsSettings } from '@/lib/admin/settings';
import { formatAbDateTime, formatElapsed } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: '통합 재고 현황' };

/**
 * 통합 재고 현황 — PC·노트북 수집을 DB 기준으로 합쳐 본다 (운영자 요청 2026-12-22).
 *
 * 「재고 리포트」는 컴퓨터마다 따로 만든 일지라, 한 컴퓨터가 막힌 브랜드를 다른 컴퓨터가
 * 읽었어도 막힌 쪽 리포트에는 '수집 실패' 로 나온다. 이 화면은 리포트가 아니라 DB 를 읽어
 * 칸마다 **가장 최근에 성공한 확인**을 보여 준다 — 스토어·스마트스토어 엑셀이 보는 값과 같다.
 * 계산은 lib/admin/combined-stock.ts (단위 테스트 있음).
 */

type Row = {
  availability: string;
  last_checked_at: string | null;
  last_success_at: string | null;
  fail_count: number;
  brands: { name: string } | { name: string }[] | null;
  product_variants:
    | { color: string | null; size: string | null; products: ProductRef | ProductRef[] | null }
    | { color: string | null; size: string | null; products: ProductRef | ProductRef[] | null }[]
    | null;
};
type ProductRef = { slug: string; name: string; status: string };

/** §14 — 색이 아니라 기호와 위계로 */
const GLYPH: Record<string, string> = { in_stock: '●', low_stock: '◐', out_of_stock: '○', discontinued: '×', unknown: '?' };

export default async function CombinedStockPage({ searchParams }: PageProps<'/admin/monitoring/combined'>) {
  const sp = await searchParams;
  const brandFilter = typeof sp.brand === 'string' ? sp.brand : null;
  const header = (
    <AdminHeader
      title="통합 재고 현황"
      lead="PC와 노트북이 수집한 결과를 DB 기준으로 합쳐 보여드립니다. 칸마다 가장 최근에 확인된 값이며, 스토어와 스마트스토어 엑셀이 쓰는 값과 같습니다."
    />
  );
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="재고 현황" /></>;
  await requireAdminPage('/admin/monitoring/combined');

  const supabase = await createClient();
  const settings = await loadOpsSettings(supabase);
  const { data, error } = await fetchAll((from, to) =>
    supabase
      .from('supplier_listings')
      .select('availability, last_checked_at, last_success_at, fail_count, brands(name), product_variants(color, size, products(slug, name, status))')
      .eq('active', true)
      .order('id')
      .range(from, to),
  );

  const listings: CombinedListing[] = [];
  for (const r of (data ?? []) as unknown as Row[]) {
    const v = one(r.product_variants);
    const p = one(v?.products);
    if (!v || !p || p.status === 'archived') continue;
    listings.push({
      brand: one(r.brands)?.name ?? '브랜드 없음',
      slug: p.slug,
      product: p.name,
      productStatus: p.status,
      color: v.color,
      size: v.size,
      availability: r.availability,
      last_checked_at: r.last_checked_at,
      last_success_at: r.last_success_at,
      fail_count: r.fail_count,
    });
  }

  const brands = buildCombined(listings, { hours: settings.freshnessHours, maxFail: settings.maxFail });
  const shown = brandFilter ? brands.filter((b) => b.brand === brandFilter) : brands;
  const total = brands.reduce(
    (t, b) => ({
      products: t.products + b.products.length,
      cells: t.cells + b.cells,
      fresh: t.fresh + b.fresh,
      inStock: t.inStock + b.counts.in_stock + b.counts.low_stock,
      out: t.out + b.counts.out_of_stock,
      unknown: t.unknown + b.counts.unknown,
    }),
    { products: 0, cells: 0, fresh: 0, inStock: 0, out: 0, unknown: 0 },
  );
  const newest = brands.map((b) => b.newest).filter(Boolean).sort().at(-1) ?? null;

  return (
    <>
      {header}
      {error && <LoadError what="재고 현황" />}

      {!error && brands.length === 0 ? (
        <div className="mt-8 border border-outline">
          <EmptyState className="items-center px-6 py-16 text-center" message="수집된 공식몰 재고가 없습니다." />
        </div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="마지막 확인" value={newest ? formatElapsed(newest) : '없음'} note={newest ? formatAbDateTime(newest) : undefined} />
            <StatCard label="상품" value={total.products.toLocaleString('ko-KR')} unit="개" note={`색상·사이즈 ${total.cells.toLocaleString('ko-KR')}칸`} />
            <StatCard
              label="재고 · 품절 · 모름"
              value={total.inStock.toLocaleString('ko-KR')}
              unit="칸"
              note={`품절 ${total.out.toLocaleString('ko-KR')} · 모름 ${total.unknown.toLocaleString('ko-KR')}`}
            />
            <StatCard
              label={`${settings.freshnessHours}시간 안에 확인됨`}
              value={total.cells ? String(Math.round((total.fresh / total.cells) * 100)) : '0'}
              unit="%"
              note={`${total.fresh.toLocaleString('ko-KR')}칸`}
              alert={total.cells > 0 && total.fresh < total.cells}
            />
          </div>

          <section className="mt-12">
            <h2 className="text-editorial font-bold text-ink">브랜드별</h2>
            <p className="mt-1 text-meta text-muted-text">
              가장 오래된 확인이 길수록 그 브랜드에 오래 못 읽은 상품이 있다는 뜻입니다. 시각은 알버타 시간입니다.
            </p>
            <AdminTable
              head={
                <>
                  <Th>브랜드</Th>
                  <Th numeric>상품</Th>
                  <Th numeric>칸</Th>
                  <Th numeric>재고</Th>
                  <Th numeric>임박</Th>
                  <Th numeric>품절</Th>
                  <Th numeric>단종</Th>
                  <Th numeric>모름</Th>
                  <Th numeric>{settings.freshnessHours}시간 안</Th>
                  <Th>최근 확인</Th>
                  <Th>가장 오래된 확인</Th>
                </>
              }
            >
              {brands.map((b) => (
                <tr key={b.brand} className={cn('border-b border-outline', brandFilter && brandFilter !== b.brand && 'opacity-40')}>
                  <Td className="font-bold">
                    <Link href={`/admin/monitoring/combined?brand=${encodeURIComponent(b.brand)}`} className="underline-offset-4 hover:underline">
                      {b.brand}
                    </Link>
                  </Td>
                  <Td numeric>{b.products.length}</Td>
                  <Td numeric>{b.cells}</Td>
                  <Td numeric>{b.counts.in_stock}</Td>
                  <Td numeric>{b.counts.low_stock}</Td>
                  <Td numeric>{b.counts.out_of_stock}</Td>
                  <Td numeric className="text-muted-text">{b.counts.discontinued}</Td>
                  <Td numeric className={cn(b.counts.unknown > 0 && 'font-bold text-sale')}>{b.counts.unknown}</Td>
                  <Td numeric className={cn(b.fresh < b.cells && 'font-bold text-sale')}>
                    {b.cells ? Math.round((b.fresh / b.cells) * 100) : 0}%
                  </Td>
                  <Td className="whitespace-nowrap text-muted-text">{b.newest ? formatElapsed(b.newest) : '없음'}</Td>
                  <Td className="whitespace-nowrap text-muted-text">{b.oldest ? formatElapsed(b.oldest) : '없음'}</Td>
                </tr>
              ))}
            </AdminTable>
            {brandFilter && (
              <Link href="/admin/monitoring/combined" className="mt-4 inline-block text-meta text-ink underline underline-offset-4">
                전체 브랜드 보기
              </Link>
            )}
          </section>

          <section className="mt-12">
            <h2 className="text-editorial font-bold text-ink">상품별 칸</h2>
            <p className="mt-1 text-meta text-muted-text">
              {Object.entries(GLYPH).map(([k, g]) => `${g} ${AVAILABILITY_KO[k]}`).join(' · ')}. 오래 못 읽은 상품이 위에 옵니다.
              상품을 누르면 색상·사이즈별 칸이 펼쳐지고, 칸에 마우스를 올리면 확인 시각이 보입니다.
            </p>
            {shown.map((b) => (
              <div key={b.brand} className="mt-8">
                <h3 className="border-b border-outline pb-2 text-body font-bold text-ink">
                  {b.brand} <span className="text-meta font-normal text-muted-text">{b.products.length}개</span>
                </h3>
                <ul>
                  {b.products.map((p) => (
                    <li key={p.slug} className="border-b border-outline">
                      <details>
                        <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                          <span className={cn('min-w-0 flex-1 text-body text-ink', p.status !== 'active' && 'text-muted-text')}>
                            {p.name}
                            <span className="ml-2 break-all text-meta text-muted-text">{p.slug}</span>
                          </span>
                          <span className="text-meta tabular-nums text-muted-text">
                            재고 {p.counts.in_stock + p.counts.low_stock} · 품절 {p.counts.out_of_stock}
                            {p.counts.unknown > 0 && <span className="font-bold text-sale"> · 모름 {p.counts.unknown}</span>}
                          </span>
                          <span className={cn('w-40 text-right text-meta', p.failing > 0 ? 'font-bold text-sale' : 'text-muted-text')}>
                            {p.failing > 0 ? `연속 실패 ${p.failing}칸` : p.oldest ? `가장 오래된 확인 ${formatElapsed(p.oldest)}` : '확인 전'}
                          </span>
                        </summary>
                        <div className="overflow-x-auto pb-4">
                          <table className="border-collapse text-meta">
                            <tbody>
                              {p.colours.map((c) => (
                                <tr key={c.color}>
                                  <th scope="row" className="whitespace-nowrap py-1 pr-4 text-left font-normal text-ink">{c.color}</th>
                                  {c.cells.map((cell) => (
                                    <CellView key={cell.size} cell={cell} />
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}

function CellView({ cell }: { cell: CombinedCell }) {
  const label = AVAILABILITY_KO[cell.availability] ?? cell.availability;
  const when = cell.successAt ? formatAbDateTime(cell.successAt) : '한 번도 확인하지 못했습니다';
  return (
    <td
      title={`${cell.size} · ${label} · ${when}`}
      className={cn(
        'whitespace-nowrap px-2 py-1 tabular-nums',
        cell.availability === 'out_of_stock' && 'text-muted-text',
        cell.availability === 'discontinued' && 'text-muted-text opacity-40',
        cell.availability === 'unknown' && 'font-bold text-sale',
      )}
    >
      {GLYPH[cell.availability] ?? '?'} {cell.size}
    </td>
  );
}
