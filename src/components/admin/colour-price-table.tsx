import { FinanceCells, type FinanceRow } from '@/components/admin/product-row-edit';
import { saleSummary, uniformOrRange, type AdminProductRow } from '@/lib/admin/product-row';

/**
 * 수정 화면의 **색상별 가격** 표 (운영자 요청 2026-11-16 — "색상별 금액을 확인하고 수정하기가 너무 번거롭다").
 *
 * 예전에는 원가·환율·마진 셋을 넣어 **전 옵션에 같은 값**을 적용하는 길뿐이었다. 룰루레몬처럼 색상마다
 * 공식몰가가 다르면(세일 색상 29 CAD · 정상 54 CAD) 고칠 방법이 없었다.
 *
 * 한 줄 = 한 색상(사이즈는 묶는다). 목록 화면과 같은 칸(FinanceCells)이라 고치는 방법이 같다 —
 * Enter 또는 칸을 벗어나면 저장, Esc 는 되돌림. 판매가를 비우면 그 색상만 공식으로 돌아간다.
 * 사이즈마다 값이 다르면 범위로만 보여 준다(드물다 — 공식몰이 사이즈별로 값을 달리할 때).
 */
export function ColourPriceTable({
  productId,
  category,
  brandSlug,
  shippingKrw,
  priceManual,
  variants,
}: {
  productId: string;
  category: string;
  brandSlug: string;
  shippingKrw: number | null;
  priceManual: boolean;
  variants: NonNullable<AdminProductRow['product_variants']>;
}) {
  const byColour = new Map<string, typeof variants>();
  for (const v of variants.filter((x) => x.active)) {
    const key = v.color ?? '';
    byColour.set(key, [...(byColour.get(key) ?? []), v]);
  }
  if (byColour.size === 0) return null;

  return (
    <section id="colour-prices" className="mt-16 scroll-mt-24 border-t border-outline pt-10">
      <h2 className="text-editorial font-bold text-ink">색상별 가격</h2>
      <p className="mt-2 max-w-[640px] text-body text-muted-text">
        색상마다 판매가와 원가를 바로 고칩니다. Enter를 누르거나 칸을 벗어나면 저장됩니다. 판매가를 비우면 그 색상은
        공식 판매가로 돌아갑니다. 원가는 공식몰 가격이 수집되면 그 값으로 바뀝니다.
      </p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse">
          <thead>
            <tr className="border-y border-outline">
              {['색상', '사이즈', '판매가', '원가', '배송비', '순마진'].map((h, i) => (
                <th
                  key={h}
                  scope="col"
                  className={`whitespace-nowrap px-4 py-3 text-label font-bold text-ink ${i >= 2 ? 'text-right' : 'text-left'}`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...byColour].map(([colour, vs]) => {
              const price = uniformOrRange(vs.map((v) => v.price_krw));
              const cost = uniformOrRange(vs.map((v) => v.cost_cad_cents));
              const row: FinanceRow = {
                id: productId,
                category,
                brandSlug,
                priceKrw: price.one,
                priceRange: price.range,
                costCadCents: cost.one,
                costRange: cost.range,
                shippingKrw,
                priceManual,
                sale: saleSummary(vs),
                colour,
              };
              return (
                <tr key={colour} className="border-b border-outline align-top">
                  <td className="px-4 py-4 text-product font-bold text-ink">{colour || '—'}</td>
                  <td data-numeric className="px-4 py-4 text-meta text-muted-text">
                    {vs.length}개
                  </td>
                  <FinanceCells row={row} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
