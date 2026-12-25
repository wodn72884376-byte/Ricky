import Link from 'next/link';
import { shortUrl } from '@/lib/admin/official-url';
import { FinanceCells, NameCell, type FinanceRow } from '@/components/admin/product-row-edit';
import { InvertedChip } from '@/components/ui/states';
import { STATUS_LABEL } from '@/app/admin/products/state';
import { BULK_FORM_ID } from '@/app/admin/products/bulk-state';
import { cn } from '@/lib/utils/cn';
import { liveVariants, publishBlockers, rangeCause, saleSummary, uniformOrRange, type AdminProductRow, type BrandRef } from '@/lib/admin/product-row';

/**
 * 관리자 상품 표 (DESIGN.md §9 "대시보드 상품 테이블").
 *
 * 흰 배경, 행 사이 `1px solid #c4c4c4`, 숫자 열은 `tabular-nums` 우측 정렬.
 * 그림자도, 헤더 배경 틴트도 없다.
 *
 * 상품명·판매가·원가·배송비는 표에서 바로 고친다(2026-11-16 운영자 요청 — product-row-edit.tsx).
 * 순마진은 그 숫자로 바로 다시 계산한다. 원가·마진은 관리자 전용이다 (CLAUDE.md 규칙 1).
 * 분류·옵션 수·구매 경로 열은 같은 요청으로 뺐다.
 *
 * **게시 조건** 열은 그대로다. 고시 항목이나 스마트스토어 주소가 비면
 * DB 제약(`products_disclosure_complete`)이 `active`를 막으므로,
 * 저장에서 거절당하기 전에 여기서 먼저 이유를 보여준다.
 *
 * 색을 새로 만들지 않는다 (§14 대시보드) — 판매 중은 반전 칩, 못 파는 이유는
 * `#e8005d` 한 줄, 보관은 opacity 0.4다.
 */

export { publishBlockers, type AdminProductRow } from '@/lib/admin/product-row';

const brandOf = (b: AdminProductRow['brands']): BrandRef | null =>
  (Array.isArray(b) ? b[0] : b) ?? null;

/**
 * 공식몰 링크. **상품 페이지가 있으면 그쪽을 우선한다.**
 *
 * 브랜드 홈으로 떨어지는 경우를 그냥 링크로 두면 운영자가 눌러 보고서야
 * "이 상품이 아니네"를 안다. 어느 쪽인지 라벨로 갈라 둔다.
 */
function officialLink(row: AdminProductRow, brand: BrandRef | null) {
  if (row.official_url) return { href: row.official_url, label: shortUrl(row.official_url), exact: true };
  if (brand?.official_site_url) {
    return { href: brand.official_site_url, label: shortUrl(brand.official_site_url), exact: false };
  }
  return null;
}


function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        'whitespace-nowrap px-4 py-3 text-label font-bold text-ink',
        right ? 'text-right' : 'text-left',
      )}
    >
      {children}
    </th>
  );
}

export function ProductTable({ rows }: { rows: AdminProductRow[] }) {
  return (
    // 열을 숨기지 않는다 — 운영자는 전체 숫자를 봐야 한다 (DESIGN.md §8)
    // relative — 표 안의 sr-only(absolute)가 스크롤 칸 밖으로 나가 화면 전체를 넓히지 않게 한다
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[1280px] border-collapse">
        <thead>
          <tr className="border-y border-outline">
            <th scope="col" className="w-10 px-4 py-3"><span className="sr-only">선택</span></th>
            <Th>상품</Th>
            <Th>브랜드</Th>
            <Th right>판매가</Th>
            <Th right>원가</Th>
            <Th right>배송비</Th>
            <Th right>순마진</Th>
            <Th>상태</Th>
            <Th>게시 조건</Th>
            <Th>공식몰</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const variants = liveVariants((row.product_variants ?? []).filter((v) => v.active));
            const missing = publishBlockers(row);
            const brand = brandOf(row.brands);
            const official = officialLink(row, brand);
            const price = uniformOrRange(variants.map((v) => v.price_krw));
            const cost = uniformOrRange(variants.map((v) => v.cost_cad_cents));
            const finance: FinanceRow = {
              id: row.id,
              category: row.category,
              brandSlug: brand?.slug ?? '',
              priceKrw: price.one,
              priceRange: price.range,
              priceRangeBy: rangeCause(variants, (v) => v.price_krw),
              costCadCents: cost.one,
              costRange: cost.range,
              costRangeBy: rangeCause(variants, (v) => v.cost_cad_cents),
              shippingKrw: row.shipping_krw,
              priceManual: row.price_manual === true,
              sale: saleSummary(variants),
            };

            return (
              <tr
                key={row.id}
                className={cn('border-b border-outline align-top', row.status === 'archived' && 'opacity-40')}
              >
                <td className="px-4 py-4">
                  {/* 표 밖의 일괄 변경 폼에 붙는다 (BulkStatusBar) */}
                  <input
                    type="checkbox"
                    form={BULK_FORM_ID}
                    name="ids"
                    value={row.id}
                    aria-label={`${row.name} 선택`}
                    className="mt-1 size-4 accent-ink"
                  />
                </td>
                <td className="px-4 py-4">
                  <NameCell id={row.id} name={row.name} />
                  <p className="mt-1 text-meta text-muted-text">
                    {/*
                      상세페이지는 카탈로그 파일로 그려져 임시저장 상품도 열린다 — 게시 전에 화면을 확인하는 길이다.
                      수정 화면을 떠나지 않게 새 탭으로 연다.
                    */}
                    <a
                      href={`/products/${row.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="상세페이지를 새 탭으로 엽니다"
                      className="underline underline-offset-4 hover:text-ink"
                    >
                      /products/{row.slug}
                      <span className="sr-only"> 상세페이지 (새 탭)</span>
                    </a>
                    {row.featured_rank !== null && ` · BEST ${row.featured_rank}`}
                    {' · '}
                    <Link href={`/admin/products/${row.id}/edit`} className="underline underline-offset-4 hover:text-ink">
                      수정 화면
                    </Link>
                  </p>
                </td>
                <td className="px-4 py-4 text-meta text-ink">{brand?.name ?? '—'}</td>
                <FinanceCells row={finance} />
                <td className="whitespace-nowrap px-4 py-4">
                  {row.status === 'active' ? (
                    <InvertedChip>판매 중</InvertedChip>
                  ) : (
                    <span className="text-meta text-muted-text">
                      {STATUS_LABEL[row.status] ?? row.status}
                    </span>
                  )}
                </td>
                <td className="px-4 py-4">
                  {missing.length === 0 ? (
                    <span className="text-meta text-muted-text">갖춰졌습니다</span>
                  ) : (
                    <span className="text-meta font-bold text-sale">{missing.join(' · ')} 없음</span>
                  )}
                </td>
                <td className="px-4 py-4">
                  {official ? (
                    <>
                      <a
                        href={official.href}
                        target="_blank"
                        // 새 탭으로 여는 외부 링크에는 반드시 붙인다 — 없으면 열린 쪽이
                        // window.opener 로 이 탭을 조작할 수 있다.
                        rel="noopener noreferrer"
                        title={official.href}
                        className="text-meta text-ink underline underline-offset-4"
                      >
                        {official.label}
                      </a>
                      {!official.exact && (
                        <p className="mt-1 text-meta text-muted-text">브랜드 홈 — 상품 주소 없음</p>
                      )}
                    </>
                  ) : (
                    <span className="text-meta text-muted-text">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
