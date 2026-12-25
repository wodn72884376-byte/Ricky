'use server';

import { revalidatePath } from 'next/cache';
import { refreshStore } from '@/lib/admin/refresh-store';
import { requireAdmin } from '@/lib/admin/guard';
import { repriceProducts } from '@/lib/admin/reprice';
import { createClient } from '@/lib/supabase/server';

/**
 * 시세 반영 — 관리자 「시세」 화면에서 체크한 줄만 쓴다.
 *
 *   정발가 → products.kr_retail_krw
 *   경쟁가 → competitor_prices (사람이 확인함 = confirmed)
 *   그다음 그 상품들의 판매가·배송비를 공식으로 다시 낸다 — 모든 브랜드가 시세를 넘지 않게 내린다(2026-12-16).
 *   직접 정한 판매가(price_manual)는 건드리지 않는다.
 *
 * 값은 브라우저가 해석해 보낸 것이다 — 여기서 다시 검사한다.
 */

export type RetailInput = { productId: string; krRetailKrw: number };
export type CompetitorInput = {
  productId: string;
  mall: string;
  title: string;
  url: string;
  priceKrw: number;
  shippingKrw: number;
  taxIncluded: boolean;
  checkedAt: string;
};
export type ApplyResult =
  | { ok: true; retail: number; competitors: number; repriced: number; changedVariants: number; failed: number; manual: string[] }
  | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const won = (n: unknown, min = 1) => Number.isInteger(n) && (n as number) >= min && (n as number) < 100_000_000;
const text = (s: unknown, max: number) => typeof s === 'string' && s.length <= max;

export async function applyMarket(retail: RetailInput[], competitors: CompetitorInput[]): Promise<ApplyResult> {
  if (!(await requireAdmin())) return { ok: false, message: '권한이 없습니다.' };
  if (!Array.isArray(retail) || !Array.isArray(competitors) || retail.length + competitors.length > 3000) {
    return { ok: false, message: '반영할 줄이 너무 많습니다.' };
  }
  for (const r of retail) {
    if (!UUID.test(r.productId) || !won(r.krRetailKrw, 1000)) return { ok: false, message: `정발가 값이 올바르지 않습니다 (${String(r.krRetailKrw)}).` };
  }
  for (const c of competitors) {
    if (
      !UUID.test(c.productId) ||
      !text(c.mall, 100) ||
      !c.mall.trim() ||
      !text(c.title, 300) ||
      !text(c.url, 500) ||
      !won(c.priceKrw, 1000) ||
      !won(c.shippingKrw, 0) ||
      typeof c.taxIncluded !== 'boolean' ||
      Number.isNaN(Date.parse(c.checkedAt))
    ) {
      return { ok: false, message: `경쟁가 값이 올바르지 않습니다 (${String(c.mall).slice(0, 30)}).` };
    }
  }

  const supabase = await createClient();

  for (const r of retail) {
    const { error } = await supabase.from('products').update({ kr_retail_krw: r.krRetailKrw }).eq('id', r.productId);
    if (error) return { ok: false, message: '정발가를 저장하지 못했습니다.' };
  }

  // 같은 판매처·주소가 두 번 오면 upsert 가 거절한다 — 싼 쪽을 남긴다.
  const uniq = new Map<string, CompetitorInput>();
  for (const c of competitors) {
    const k = `${c.productId}|${c.mall}|${c.url}`;
    const prev = uniq.get(k);
    if (!prev || c.priceKrw + c.shippingKrw < prev.priceKrw + prev.shippingKrw) uniq.set(k, c);
  }
  if (uniq.size) {
    const { error } = await supabase.from('competitor_prices').upsert(
      [...uniq.values()].map((c) => ({
        product_id: c.productId,
        mall: c.mall.trim(),
        title: c.title,
        url: c.url,
        price_krw: c.priceKrw,
        shipping_krw: c.shippingKrw,
        tax_included: c.taxIncluded,
        confirmed: true,
        source: 'naver_capture',
        checked_at: new Date(c.checkedAt).toISOString(),
      })),
      { onConflict: 'product_id,mall,url' },
    );
    if (error) {
      return {
        ok: false,
        message: /competitor_prices/.test(error.message)
          ? `정발가 ${retail.length}개는 저장했습니다. 경쟁가 표(competitor_prices)가 없습니다 — 마이그레이션 20261215000027 을 먼저 적용해 주십시오.`
          : `정발가 ${retail.length}개는 저장했습니다. 경쟁가를 저장하지 못했습니다.`,
      };
    }
  }

  // 판매가 다시 내기 — 시세가 바뀐 상품만
  const ids = [...new Set([...retail.map((r) => r.productId), ...competitors.map((c) => c.productId)])];
  let repriced = 0;
  let changedVariants = 0;
  let failed = 0;
  const manual: string[] = [];
  const results = await repriceProducts(supabase, ids);
  results.forEach((r, i) => {
    if (!r.ok) failed++;
    else if (r.skipped === 'manual') manual.push(ids[i]!);
    else {
      repriced++;
      changedVariants += r.changed;
    }
  });

  revalidatePath('/admin/market');
  revalidatePath('/admin/products');
  refreshStore();
  return { ok: true, retail: retail.length, competitors: uniq.size, repriced, changedVariants, failed, manual };
}
