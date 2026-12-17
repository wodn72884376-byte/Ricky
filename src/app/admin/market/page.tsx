import Link from 'next/link';
import { AdminHeader, LoadError, NoDatabase } from '@/components/admin/admin-ui';
import { requireAdminPage } from '@/lib/admin/guard';
import { formatKoDate } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import type { CatalogProduct } from '@/lib/market/match';
import { searchGroups } from '@/lib/market/search-links';
import { createClient } from '@/lib/supabase/server';
import { MarketClient } from './market-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: '시세' };

/**
 * 시세 — 한 달에 한두 번 쓰는 정발가 · 경쟁가 수집 (운영자 요청 2026-12-15).
 *
 * 1) 검색 목록: 우리 카탈로그에서 매번 만든다. 상품을 등록·삭제하면 저절로 바뀐다.
 * 2) 확장 「RICKY 시세수집」이 사장님이 본 네이버 쇼핑 화면을 모은다(스크래핑/price-extension).
 * 3) 이 화면이 확장에서 바로 불러온다(파일로 저장한 것을 끌어다 놓아도 된다).
 *    해석·매칭은 브라우저에서 한다 — 캡처는 수 MB 라 서버로 보내지 않는다.
 * 4) 체크한 줄만 반영 → 그 상품들의 판매가를 다시 낸다 (actions.ts). 모든 브랜드가 시세를 넘지 않게 내린다.
 *
 * 원가·마진과 같이 관리자 전용이다 (CLAUDE.md 규칙 1).
 */
export default async function AdminMarketPage() {
  const header = (
    <AdminHeader
      title="시세"
      lead="네이버 쇼핑에서 본 정발가·경쟁가를 불러와 반영합니다. 판매가가 정발가 −3%·경쟁가 −1% 보다 비싸면 그 값까지 내립니다(순마진 5% 하한)."
      actions={
        <Link href="/admin/market/report" className="text-body text-ink underline underline-offset-4">
          가격 리포트
        </Link>
      }
    />
  );
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="시세" /></>;
  await requireAdminPage('/admin/market');

  const supabase = await createClient();
  const [{ data, error }, { data: last }] = await Promise.all([
    supabase
      .from('products')
      .select('id, slug, name, gender, kr_retail_krw, shipping_krw, status, brands!inner(slug), product_variants(sku, price_krw, active)')
      .neq('status', 'archived')
      .order('slug'),
    supabase.from('competitor_prices').select('checked_at').order('checked_at', { ascending: false }).limit(1),
  ]);

  type Row = {
    id: string;
    slug: string;
    name: string;
    gender: string | null;
    kr_retail_krw: number | null;
    shipping_krw: number | null;
    brands: { slug: string };
    product_variants: { sku: string | null; price_krw: number | null; active: boolean }[];
  };
  const rows = (data ?? []) as unknown as Row[];

  // 매칭에는 SKU 앞부분(스타일 코드)만 있으면 된다 — 옵션 수천 개를 통째로 넘기지 않는다.
  const catalog: (CatalogProduct & { ourTotalKrw: number | null })[] = rows.map((r) => {
    const prices = r.product_variants.filter((v) => v.active && v.price_krw).map((v) => v.price_krw!);
    return {
      id: r.id,
      slug: r.slug,
      brand: r.brands.slug,
      name: r.name,
      gender: r.gender,
      krRetailKrw: r.kr_retail_krw,
      skus: [...new Set(r.product_variants.map((v) => v.sku?.split('-')[0]).filter((s): s is string => !!s))],
      ourTotalKrw: prices.length ? Math.min(...prices) + (r.shipping_krw ?? 0) : null,
    };
  });
  const groups = searchGroups(catalog.map((p) => ({ slug: p.slug, name: p.name, brand: p.brand })));

  return (
    <>
      {header}
      {error && <LoadError what="상품" />}
      <p className="mt-3 text-meta text-muted-text">
        {last?.[0] ? `마지막 경쟁가 반영 ${formatKoDate(last[0].checked_at)}` : '반영한 경쟁가가 아직 없습니다.'}
      </p>
      <MarketClient groups={groups} catalog={catalog} />
    </>
  );
}
