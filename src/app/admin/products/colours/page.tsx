import Link from 'next/link';
import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { colourIntakeUrl, listPriceMatches } from '@/lib/admin/colour-url';
import { BRAND_LABEL, type IntakeBrand } from '@/lib/admin/intake';
import { requireAdminPage } from '@/lib/admin/guard';
import { formatElapsed } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { formatCad } from '@/lib/money';
import { createClient } from '@/lib/supabase/server';
import { ignoreColour, requestColour, restoreColour } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: '새 색상 후보' };

/** 이보다 오래 안 보인 후보는 보이지 않는다 — 공식몰이 이미 내렸을 수 있다 */
const SEEN_DAYS = 7;

type Candidate = {
  id: string;
  product_id: string;
  colour: string;
  url: string;
  sizes: string[];
  in_stock: number;
  list_cad_cents: number | null;
  cad_cents: number | null;
  on_sale: boolean;
  status: string;
  last_seen_at: string;
  updated_at: string;
};
type Product = { id: string; slug: string; name: string; gender: string; brands: { slug: string } | null };

type EnrichedCandidate = {
  c: Candidate;
  brand: string;
  product: Product | undefined;
  same: boolean;
  ours: number[];
  url: string | null;
  canAdd: boolean;
};

/**
 * 재고 수집이 공식몰에서 본, 카탈로그에 없는 색상 (20261222000034).
 *
 * 자동으로 넣지 않는다 — 후보 대부분은 상품을 등록할 때 고르지 않은 색상이다. 여기서 고른 것만
 * 등록 대기열에 들어가고, 그 뒤는 공식몰 URL 등록과 같다(사진 → 카탈로그 → DB 임시저장 옵션).
 * 정가가 기존 색상과 다르면 같은 상품에 넣지 않는다 — 별도 카탈로그로 등록한다.
 */
export default async function ColourCandidatesPage({
  searchParams,
}: PageProps<'/admin/products/colours'>) {
  const sp = await searchParams;
  const view = sp.view === 'all' ? 'all' : 'addable';

  const header = (
    <AdminHeader
      title="새 색상 후보"
      lead="공식몰 페이지에 있는데 카탈로그에 없는 색상입니다. 추가를 누르면 다음 확장 수집 때 사진을 받아 기존 상품에 색상으로 더합니다."
      actions={<Link href="/admin/products/intake" className="text-util font-bold text-ink underline underline-offset-4">등록 대기열 보기</Link>}
    />
  );
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="새 색상 후보" /></>;
  await requireAdminPage('/admin/products/colours');

  const supabase = await createClient();
  const since = seenSince();
  const all: Candidate[] = [];
  let error = false;
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await supabase
      .from('colour_candidates')
      .select('id, product_id, colour, url, sizes, in_stock, list_cad_cents, cad_cents, on_sale, status, last_seen_at, updated_at')
      .or(`status.neq.new,last_seen_at.gte.${since}`)
      .order('last_seen_at', { ascending: false })
      .range(from, from + 999);
    if (e) { error = true; break; }
    all.push(...(data as Candidate[]));
    if (data.length < 1000) break;
  }
  if (error) return <>{header}<LoadError what="새 색상 후보 (마이그레이션 20261222000034 적용 여부를 확인해 주십시오)" /></>;

  const productIds = [...new Set(all.map((c) => c.product_id))];
  const products = new Map<string, Product>();
  const variantsOf = new Map<string, { active: boolean; cost_cad_cents: number | null }[]>();
  for (let i = 0; i < productIds.length; i += 200) {
    const ids = productIds.slice(i, i + 200);
    const [{ data: ps }, { data: vs }] = await Promise.all([
      supabase.from('products').select('id, slug, name, gender, brands(slug)').in('id', ids),
      supabase.from('product_variants').select('product_id, active, cost_cad_cents').in('product_id', ids),
    ]);
    for (const p of (ps ?? []) as unknown as Product[]) products.set(p.id, p);
    for (const v of vs ?? []) variantsOf.set(v.product_id, [...(variantsOf.get(v.product_id) ?? []), v]);
  }

  const open = all.filter((c) => c.status === 'new');
  const done = all.filter((c) => c.status !== 'new').sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 40);

  const enriched: EnrichedCandidate[] = open.map((c) => {
    const product = products.get(c.product_id);
    const brand = product?.brands?.slug ?? '?';
    const { same, basis: ours } = listPriceMatches(variantsOf.get(c.product_id) ?? [], c.list_cad_cents);
    const url = product?.brands ? colourIntakeUrl(product.brands.slug, c.url, c.colour) : null;
    return { c, brand, product, same, ours, url, canAdd: Boolean(url && same) };
  });

  const addableCount = enriched.filter((e) => e.canAdd).length;
  const visible = view === 'addable' ? enriched.filter((e) => e.canAdd) : enriched;

  // 브랜드 → 상품 → 후보 (추가 가능한 브랜드·상품·색상을 위로 올린다)
  const byBrand = new Map<string, Map<string, EnrichedCandidate[]>>();
  for (const item of visible) {
    const m = byBrand.get(item.brand) ?? byBrand.set(item.brand, new Map()).get(item.brand)!;
    m.set(item.c.product_id, [...(m.get(item.c.product_id) ?? []), item]);
  }
  const brands = [...byBrand.entries()]
    .map(([brand, byProduct]) => {
      const sortedProducts = [...byProduct.entries()]
        .map(([pid, list]) => [pid, [...list].sort((a, b) => Number(b.canAdd) - Number(a.canAdd))] as const)
        .sort((a, b) => addableOf(b[1]) - addableOf(a[1]));
      const total = sortedProducts.reduce((n, [, l]) => n + l.length, 0);
      const addable = sortedProducts.reduce((n, [, l]) => n + addableOf(l), 0);
      return { brand, products: sortedProducts, total, addable };
    })
    .sort((a, b) => b.addable - a.addable || b.total - a.total);

  return (
    <>
      {header}
      <p className="mt-6 max-w-[var(--measure-prose)] text-body text-muted-text">
        최근 {SEEN_DAYS}일 안에 본 색상만 보입니다. 지금 자동으로 받을 수 있는 브랜드는 폴로뿐입니다 — 다른 브랜드는
        공식몰 페이지를 열어 색상 폴더로 더해 주십시오. 무시한 색상은 다시 보여도 후보로 올라오지 않습니다.
      </p>

      {/* 기본으로 바로 추가 가능한 색상만 보여 준다 — 전체 후보를 보고 싶을 때만 전환 */}
      <nav aria-label="후보 보기 필터" className="mt-6 flex flex-wrap items-center gap-2">
        <Link
          href="/admin/products/colours"
          aria-current={view === 'addable' ? 'page' : undefined}
          className={
            view === 'addable'
              ? 'inline-flex h-11 items-center rounded-ghost bg-ink px-4 text-meta font-bold text-paper'
              : 'inline-flex h-11 items-center rounded-ghost border border-outline bg-paper px-4 text-meta font-bold text-ink hover:border-ink'
          }
        >
          추가 가능 ({addableCount})
        </Link>
        <Link
          href="/admin/products/colours?view=all"
          aria-current={view === 'all' ? 'page' : undefined}
          className={
            view === 'all'
              ? 'inline-flex h-11 items-center rounded-ghost bg-ink px-4 text-meta font-bold text-paper'
              : 'inline-flex h-11 items-center rounded-ghost border border-outline bg-paper px-4 text-meta font-bold text-ink hover:border-ink'
          }
        >
          전체 ({enriched.length})
        </Link>
      </nav>

      {enriched.length === 0 ? (
        <p className="mt-8 text-body text-ink">새 색상 후보가 없습니다.</p>
      ) : visible.length === 0 ? (
        <p className="mt-8 text-body text-muted-text">
          지금 바로 추가할 수 있는 색상이 없습니다.{' '}
          <Link href="/admin/products/colours?view=all" className="font-bold text-ink underline underline-offset-4">
            전체 후보 {enriched.length}개 보기
          </Link>
        </p>
      ) : null}

      {brands.map(({ brand, products: brandProducts, total, addable }) => (
        <details key={brand} className="mt-8 border-t border-outline pt-4" open={view === 'addable' || addable > 0}>
          <summary className="cursor-pointer text-editorial font-bold text-ink">
            {BRAND_LABEL[brand as IntakeBrand] ?? brand}{' '}
            <span className="text-body font-normal text-muted-text">
              · 상품 {brandProducts.length}개 ·{' '}
              {view === 'addable'
                ? `추가 가능 ${addable}개`
                : `색상 ${total}개${addable > 0 ? ` · 추가 가능 ${addable}개` : ''}`}
            </span>
          </summary>
          <AdminTable head={<><Th>상품</Th><Th>색상</Th><Th>사이즈 · 재고</Th><Th numeric>공식몰 정가</Th><Th numeric>우리 원가 기준</Th><Th>마지막으로 봄</Th><Th /></>}>
            {brandProducts.flatMap(([, list]) =>
              list.map(({ c, product: p, same, ours, canAdd }, i) => (
                <tr key={c.id} className="border-b border-outline align-top">
                  <Td className="max-w-[280px]">
                    {i === 0 && p ? <Link href={`/admin/products/${p.id}/edit`} className="font-bold text-ink underline underline-offset-4">{p.name}</Link> : null}
                  </Td>
                  <Td className="font-bold">
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-ink underline underline-offset-4">{c.colour}</a>
                  </Td>
                  <Td className="text-meta">{c.sizes.join(' · ')}<div className="text-muted-text">재고 있음 {c.in_stock}개</div></Td>
                  <Td numeric>
                    {c.list_cad_cents != null ? formatCad(c.list_cad_cents) : '—'}
                    {c.on_sale && c.cad_cents != null && <div className="text-meta font-normal text-muted-text">세일 {formatCad(c.cad_cents)}</div>}
                  </Td>
                  <Td numeric className={same ? '' : 'text-sale'}>{ours.length ? ours.map((x) => formatCad(x)).join(' / ') : '—'}</Td>
                  <Td className="whitespace-nowrap text-muted-text">{formatElapsed(c.last_seen_at)}</Td>
                  <Td className="whitespace-nowrap">
                    <div className="flex gap-2">
                      {canAdd ? (
                        <form action={requestColour}>
                          <input type="hidden" name="id" value={c.id} />
                          <button type="submit" className="h-9 rounded-ghost border border-ink px-3 text-meta font-bold text-ink hover:bg-ink hover:text-paper">추가</button>
                        </form>
                      ) : (
                        <span className="self-center text-meta text-muted-text">{!same ? (ours.length ? '정가가 달라 별도 상품' : '비교할 정가 없음') : '폴더로 추가'}</span>
                      )}
                      <form action={ignoreColour}>
                        <input type="hidden" name="id" value={c.id} />
                        <button type="submit" className="h-9 rounded-ghost border border-outline px-3 text-meta text-muted-text hover:border-ink hover:text-ink">무시</button>
                      </form>
                    </div>
                  </Td>
                </tr>
              )),
            )}
          </AdminTable>
        </details>
      ))}

      {done.length > 0 && (
        <section className="mt-12">
          <h2 className="text-editorial font-bold text-ink">처리한 후보</h2>
          <AdminTable head={<><Th>상태</Th><Th>상품</Th><Th>색상</Th><Th>바뀐 때</Th><Th /></>}>
            {done.map((c) => (
              <tr key={c.id} className="border-b border-outline">
                <Td className="whitespace-nowrap font-bold">{STATUS_KO[c.status] ?? c.status}</Td>
                <Td>{products.get(c.product_id)?.name ?? '—'}</Td>
                <Td>{c.colour}</Td>
                <Td className="whitespace-nowrap text-muted-text">{formatElapsed(c.updated_at)}</Td>
                <Td>
                  {c.status === 'ignored' && (
                    <form action={restoreColour}>
                      <input type="hidden" name="id" value={c.id} />
                      <button type="submit" className="h-9 rounded-ghost border border-outline px-3 text-meta text-ink hover:border-ink">되돌리기</button>
                    </form>
                  )}
                </Td>
              </tr>
            ))}
          </AdminTable>
        </section>
      )}
    </>
  );
}

/** 요청 시점 기준이다 — 렌더 밖에 둔다 */
function seenSince(): string {
  return new Date(Date.now() - SEEN_DAYS * 86_400_000).toISOString();
}

const STATUS_KO: Record<string, string> = { requested: '대기열에 넣음', ignored: '무시함', added: '카탈로그에 생김' };

function addableOf(list: readonly EnrichedCandidate[]): number {
  let n = 0;
  for (const item of list) if (item.canAdd) n++;
  return n;
}
