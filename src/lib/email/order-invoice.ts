import 'server-only';

import { findProduct } from '@/lib/catalog';
import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { estimateCustoms } from '@/lib/customs';
import { publicEnv } from '@/lib/env';
import type { createAdminClient } from '@/lib/supabase/admin';
import { sendEmail } from './send';
import { invoiceEmail } from './templates';

type Admin = ReturnType<typeof createAdminClient>;

/**
 * 결제 완료 인보이스 메일 (2026-12-20). 실패해도 결제 반영은 되돌리지 않는다 — 로그만 남긴다.
 * 받는 곳은 주문서에서 받은 `contact_email` 이다(계정 이메일이 없을 수 있다, 20260829000008 B).
 */
export async function sendInvoice(admin: Admin, orderId: string, paidAt: string) {
  try {
    const { data: o } = await admin
      .from('orders')
      .select('order_no, contact_email, receiver_name, receiver_phone, postcode, address1, address2, pccc, subtotal_krw, shipping_krw, total_krw, duty_free_expected, fx_usd_krw_customs')
      .eq('id', orderId)
      .maybeSingle();
    if (!o?.contact_email) return;

    const { data: items } = await admin
      .from('order_items')
      .select('variant_id, product_name_snapshot, option_snapshot, qty, unit_price_krw')
      .eq('order_id', orderId);
    const variantIds = (items ?? []).map((x) => x.variant_id);
    const { data: variants } = variantIds.length
      ? await admin.from('product_variants').select('id, color, products(slug, category, origin_country)').in('id', variantIds)
      : { data: [] };
    type V = { id: string; color: string | null; products: { slug: string; category: string; origin_country: string | null } | null };
    const byId = new Map(((variants ?? []) as unknown as V[]).map((v) => [v.id, v]));

    const first = byId.get(items?.[0]?.variant_id ?? '');
    const customs = estimateCustoms({
      goodsValueKrw: o.subtotal_krw,
      internationalShippingKrw: o.shipping_krw,
      // 주문 때 안내한 세액과 같아야 한다 — 주문의 환율 스냅샷을 쓴다 (규칙 7)
      usdKrwRate: o.fx_usd_krw_customs ?? CUSTOMS_USD_KRW,
      category: first?.products?.category,
      ckftaEligible: first?.products?.origin_country === 'CA',
    });

    const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
    const mail = invoiceEmail({
      site,
      orderNo: o.order_no,
      paidAt,
      receiverName: o.receiver_name,
      receiverPhone: o.receiver_phone,
      postcode: o.postcode,
      address1: o.address1,
      address2: o.address2,
      pccc: o.pccc,
      items: (items ?? []).map((it) => {
        const v = byId.get(it.variant_id);
        const p = v?.products ? findProduct(v.products.slug) : undefined;
        const image = p?.variants.find((x) => x.color === v?.color)?.cardImage ?? p?.variants[0]?.cardImage ?? null;
        return { name: it.product_name_snapshot, option: it.option_snapshot, qty: it.qty, unitPriceKrw: it.unit_price_krw, imagePath: image };
      }),
      subtotalKrw: o.subtotal_krw,
      shippingKrw: o.shipping_krw,
      totalKrw: o.total_krw,
      estimatedTaxKrw: customs.totalTaxKrw,
      dutyFree: o.duty_free_expected ?? customs.dutyFree,
    });
    await sendEmail(o.contact_email, mail, 'invoice');
  } catch (e) {
    console.error('[stripe] 인보이스 메일 실패', e instanceof Error ? e.name : 'unknown');
  }
}
