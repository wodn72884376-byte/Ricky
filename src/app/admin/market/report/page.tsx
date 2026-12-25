import Link from 'next/link';
import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { requireAdminPage } from '@/lib/admin/guard';
import {
  GAP_RATE,
  OUTLIER_RATE,
  PRICE_BASIS_KO,
  PRICE_GAP_KO,
  filterReport,
  priceReportRow,
  sortByGap,
  sortByVsRetail,
  type PriceBasis,
  type ReportFilter,
  type ReportListing,
} from '@/lib/admin/price-report';
import { STATUS_LABEL } from '@/app/admin/products/state';
import type { CompetitorPriceRow } from '@/lib/db/price-sync';
import { formatKoDate } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { formatKrw } from '@/lib/money';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: '가격 리포트' };

const BASES = Object.keys(PRICE_BASIS_KO) as PriceBasis[];

/**
 * 상품별 가격 리포트 — 정발가 · 경쟁가 · 판매가 · 순이익을 한 줄에 (회계 재무 요청 2026-12-16).
 * 계산은 src/lib/admin/price-report.ts. 원가·마진 화면이라 관리자 전용이다 (CLAUDE.md 규칙 1).
 * 필터는 주소(searchParams)로 — 거른 화면을 그대로 공유·새로고침할 수 있다.
 */
export default async function PriceReportPage({ searchParams }: PageProps<'/admin/market/report'>) {
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
  const brand = str('brand');
  const basisParam = str('basis');
  const basis = basisParam === 'manual' || BASES.includes(basisParam as PriceBasis) ? (basisParam as ReportFilter['basis']) : undefined;
  const noMarket = str('nomarket') === '1';
  const low = str('low') === '1';
  const gap = str('gap') === '1';
  const asc = str('sort') === 'asc';

  const header = (
    <AdminHeader
      title="가격 리포트"
      lead="상품마다 정발가 · 경쟁가 · 판매가 · 순이익과, 판매가를 무엇이 정했는지 봅니다. 순이익은 지금 사는 값(세일 중이면 세일가) 기준입니다."
      actions={
        <Link href="/admin/market" className="text-body text-ink underline underline-offset-4">
          시세 반영으로
        </Link>
      }
    />
  );
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="가격 리포트" /></>;
  await requireAdminPage('/admin/market/report');

  const supabase = await createClient();
  type Row = {
    id: string;
    slug: string;
    name: string;
    status: string;
    category: string | null;
    kr_retail_krw: number | null;
    shipping_krw: number | null;
    price_manual: boolean;
    brands: { slug: string; name: string };
    product_variants: {
      id: string;
      price_krw: number | null;
      cost_cad_cents: number | null;
      active: boolean;
      supplier_listings: ReportListing[];
    }[];
  };
  const [products, competitors] = await Promise.all([
    fetchAll<Row>((from, to) =>
      supabase
        .from('products')
        .select(
          'id, slug, name, status, category, kr_retail_krw, shipping_krw, price_manual, brands!inner(slug, name), ' +
            'product_variants(id, price_krw, cost_cad_cents, active, supplier_listings(variant_id, active, availability, current_price_cad_cents, on_sale, list_price_cad_cents, last_checked_at))',
        )
        .neq('status', 'archived')
        .order('id')
        .range(from, to) as never,
    ),
    fetchAll<CompetitorPriceRow & { id: string; product_id: string; mall: string; url: string }>((from, to) =>
      supabase
        .from('competitor_prices')
        .select('id, product_id, mall, url, price_krw, shipping_krw, tax_included, confirmed, checked_at')
        .order('id')
        .range(from, to) as never,
    ),
  ]);

  const compByProduct = new Map<string, typeof competitors.data>();
  for (const c of competitors.data) compByProduct.set(c.product_id, [...(compByProduct.get(c.product_id) ?? []), c]);

  const now = new Date();
  const all = products.data.map((p) =>
    priceReportRow(
      {
        id: p.id,
        slug: p.slug,
        name: p.name,
        status: p.status,
        category: p.category,
        brandSlug: p.brands.slug,
        brandName: p.brands.name,
        krRetailKrw: p.kr_retail_krw,
        shippingKrw: p.shipping_krw,
        priceManual: p.price_manual,
        variants: p.product_variants.map((v) => ({ id: v.id, active: v.active, priceKrw: v.price_krw, costCadCents: v.cost_cad_cents })),
        listings: p.product_variants.flatMap((v) => v.supplier_listings),
        competitors: compByProduct.get(p.id) ?? [],
      },
      now,
    ),
  );
  const shown = filterReport(all, { brand: brand || undefined, basis, noMarket, belowTarget: low, gap });
  // 가격 차이를 볼 때는 차이가 큰 것부터
  const rows = gap ? sortByGap(shown) : sortByVsRetail(shown, asc ? 'asc' : 'desc');

  const brands = [...new Map(all.map((r) => [r.brandSlug, r.brandName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const count = (f: ReportFilter) => filterReport(all, f).length;

  /** 지금 조건에서 하나만 바꾼 주소 */
  const href = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(
      Object.entries({ brand, basis: basisParam, nomarket: noMarket ? '1' : '', low: low ? '1' : '', gap: gap ? '1' : '', sort: asc ? 'asc' : '', ...patch })
        .filter((e): e is [string, string] => !!e[1]),
    ).toString();
    return `/admin/market/report${q ? `?${q}` : ''}`;
  };

  const pct = (x: number | null) => (x == null ? '—' : `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`);

  return (
    <>
      {header}
      {(products.error || competitors.error) && <LoadError what="가격 리포트" />}

      <div className="mt-6 flex flex-col gap-3 text-body">
        <FilterRow label="브랜드">
          <Chip href={href({ brand: null })} on={!brand}>전체</Chip>
          {brands.map(([slug, name]) => (
            <Chip key={slug} href={href({ brand: slug })} on={brand === slug}>{name}</Chip>
          ))}
        </FilterRow>
        <FilterRow label="가격 기준">
          <Chip href={href({ basis: null })} on={!basis}>전체</Chip>
          {BASES.map((b) => (
            <Chip key={b} href={href({ basis: b })} on={basis === b}>
              {PRICE_BASIS_KO[b]} <span className="text-muted-text">{count({ basis: b })}</span>
            </Chip>
          ))}
          <Chip href={href({ basis: 'manual' })} on={basis === 'manual'}>
            직접 정함 <span className="text-muted-text">{count({ basis: 'manual' })}</span>
          </Chip>
        </FilterRow>
        <FilterRow label="확인할 것">
          <Chip href={href({ gap: gap ? null : '1' })} on={gap}>
            가격 차이 큼 <span className="text-muted-text">{count({ gap: true })}</span>
          </Chip>
          <Chip href={href({ nomarket: noMarket ? null : '1' })} on={noMarket}>
            시세 없음 <span className="text-muted-text">{count({ noMarket: true })}</span>
          </Chip>
          <Chip href={href({ low: low ? null : '1' })} on={low}>
            순마진 목표 미달 <span className="text-muted-text">{count({ belowTarget: true })}</span>
          </Chip>
        </FilterRow>
      </div>

      <p className="mt-4 text-meta text-muted-text">
        {rows.length}개 상품 ·{' '}
        {gap ? (
          '가격 차이가 큰 순'
        ) : (
          <>
            정발가 대비 % {asc ? '낮은' : '높은'} 순 ·{' '}
            <Link href={href({ sort: asc ? null : 'asc' })} className="text-ink underline underline-offset-4">
              {asc ? '높은 순으로' : '낮은 순으로'}
            </Link>
          </>
        )}
        {' '}· 경쟁가는 확인된 · 30일 이내 · 관부가세 별도 줄의 최저 합계입니다. 판매처 이름을 누르면 그 상품 페이지가 열립니다.
      </p>
      <p className="mt-1 text-meta text-muted-text">
        가격 차이 큼: 우리 합계가 최저가와 {GAP_RATE * 100}% 이상 다르거나, 최저가 한 곳만 나머지 판매처 중간값보다{' '}
        {OUTLIER_RATE * 100}% 이상 싼 상품입니다. 다른 상품이 섞였는지 판매처 페이지에서 확인해 주십시오.
      </p>

      <AdminTable
        className="mt-3"
        head={
          <>
            <Th>브랜드</Th>
            <Th>상품</Th>
            <Th>상태</Th>
            <Th numeric>정발가</Th>
            <Th numeric>경쟁가 최저</Th>
            <Th numeric>경쟁가 줄</Th>
            <Th numeric>판매가</Th>
            <Th numeric>배송비</Th>
            <Th numeric>합계</Th>
            <Th numeric>정발가 대비</Th>
            <Th numeric>경쟁가 대비</Th>
            <Th numeric>순이익</Th>
            <Th numeric>순마진</Th>
            <Th>가격 기준</Th>
          </>
        }
      >
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-outline">
            <Td className="whitespace-nowrap text-muted-text">{r.brandName}</Td>
            <Td className="min-w-[200px]">
              <Link href={`/admin/products/${r.id}/edit`} className="text-ink hover:underline">
                {r.name}
              </Link>
            </Td>
            <Td className="whitespace-nowrap">{STATUS_LABEL[r.status] ?? r.status}</Td>
            <Td numeric>{r.krRetailKrw ? formatKrw(r.krRetailKrw) : '—'}</Td>
            <Td numeric>
              {r.competitorTotalKrw ? formatKrw(r.competitorTotalKrw) : '—'}
              {r.competitorLow && (
                <span className="block whitespace-nowrap text-meta text-muted-text">
                  {r.competitorLow.url ? (
                    <a
                      href={r.competitorLow.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`${formatKoDate(r.competitorLow.checkedAt)} 확인 · 새 창`}
                      className="inline-block py-1 text-ink underline underline-offset-4 visited:text-muted-text"
                    >
                      {r.competitorLow.mall}
                    </a>
                  ) : (
                    `${r.competitorLow.mall} · 주소 없음`
                  )}
                </span>
              )}
            </Td>
            <Td numeric>{r.competitorAll ? `${r.competitorConfirmed}/${r.competitorAll}` : '—'}</Td>
            <Td numeric>{r.priceKrw != null ? formatKrw(r.priceKrw) : '—'}</Td>
            <Td numeric>{r.shippingKrw != null ? formatKrw(r.shippingKrw) : '—'}</Td>
            <Td numeric className="font-bold">{r.totalKrw != null ? formatKrw(r.totalKrw) : '—'}</Td>
            <Td numeric>{pct(r.vsRetail)}</Td>
            <Td numeric className={cn(r.gap && 'font-bold')}>
              {pct(r.vsCompetitor)}
              {r.gap && (
                <span
                  className={cn(
                    'mt-1 ml-auto block w-fit whitespace-nowrap rounded-inverted border border-ink px-2 py-0.5 text-meta font-bold',
                    r.gap === 'high' ? 'text-ink' : 'bg-ink text-paper',
                  )}
                >
                  {PRICE_GAP_KO[r.gap]}
                </span>
              )}
            </Td>
            <Td numeric className={cn(r.belowTarget && 'font-bold text-sale')}>
              {r.netKrw != null ? formatKrw(r.netKrw) : '—'}
            </Td>
            <Td numeric className={cn(r.belowTarget && 'font-bold text-sale')}>
              {r.marginRate != null ? `${(r.marginRate * 100).toFixed(1)}%` : '—'}
            </Td>
            <Td className="whitespace-nowrap">
              {r.priceManual ? '직접 정함' : r.basis ? PRICE_BASIS_KO[r.basis] : '원가 없음'}
              {r.noLiveListing && r.priceKrw != null && (
                <span className="block text-meta text-muted-text">공식몰 주소 없음</span>
              )}
              {r.formulaTotalKrw != null && r.totalKrw != null && r.formulaTotalKrw !== r.totalKrw && (
                <span className="block text-meta text-muted-text">공식 합계 {formatKrw(r.formulaTotalKrw)}</span>
              )}
            </Td>
          </tr>
        ))}
      </AdminTable>
      {rows.length === 0 && <p className="mt-6 text-body text-muted-text">조건에 맞는 상품이 없습니다.</p>}
    </>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-24 shrink-0 text-meta font-bold text-ink">{label}</span>
      {children}
    </div>
  );
}

/** 켜진 필터는 반전 칩, 꺼진 것은 고스트 (DESIGN.md §14 대시보드) */
function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={on || undefined}
      className={cn(
        'inline-flex h-9 items-center gap-1 rounded-ghost border px-3 text-meta',
        on ? 'border-ink bg-ink font-bold text-paper [&_span]:text-paper' : 'border-outline text-ink hover:border-ink',
      )}
    >
      {children}
    </Link>
  );
}
