'use server';

import { redirect } from 'next/navigation';
import { buyPath, optionLabel, parseBuyForm, stripeLineItems, type BuyField } from '@/lib/checkout-buy';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import { estimateCustoms } from '@/lib/customs';
import { hasStripeEnv, publicEnv } from '@/lib/env';
import { STORE_PRICING } from '@/lib/pricing';
import { getStripe } from '@/lib/stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSessionUser } from '@/lib/supabase/auth';
import { loadBuyTarget } from './load';

export type BuyState =
  | { status: 'idle' }
  | {
      status: 'error';
      message?: string;
      fieldErrors?: Partial<Record<BuyField, string>>;
      /** React 19 는 액션 뒤 폼을 비운다. 다시 채워 넣을 입력값 (같은 사람의 브라우저로만 간다) */
      values?: Record<string, string>;
    };

const FIELDS = ['receiverName', 'receiverPhone', 'postcode', 'address1', 'address2', 'pccc', 'contactEmail'] as const;

/** 결제창이 열려 있는 시간. Stripe 하한이 30분이다 */
const SESSION_TTL_S = 30 * 60;

/**
 * 주문서 제출 → 주문(결제 대기) 생성 → Stripe Checkout 으로 보낸다.
 *
 * 순서가 중요하다:
 *   1. 세션·입력·옵션을 **서버에서 다시** 확인한다. 가격은 폼에 없다.
 *   2. 주문을 `pending_payment` 로 먼저 만든다 — 결제가 끝나면 웹훅이 이 행을 `paid` 로 올린다.
 *      주문 없이 결제부터 받으면 돈은 들어왔는데 무엇을 샀는지 모르는 결제가 생긴다.
 *   3. Stripe 세션을 만들고 그 id 를 주문에 적는다. 웹훅은 id 가 맞을 때만 반영한다.
 *
 * 주문 쓰기는 service_role 이다 — 고객 롤에는 orders insert 정책이 없고, 원가·환율 스냅샷
 * (관리자 전용 칸)을 같이 적어야 한다. 신뢰된 서버 경로라 허용된다 (CLAUDE.md).
 * 개인통관고유부호는 로그에 남기지 않는다 — 실패 로그에 주문 입력을 통째로 찍지 않는다.
 */
export async function startCheckout(_prev: BuyState, formData: FormData): Promise<BuyState> {
  if (!hasStripeEnv()) return { status: 'error', message: '카드 결제는 현재 준비 중입니다. 네이버페이를 이용해 주시기 바랍니다.' };

  const slug = String(formData.get('slug') ?? '');
  const color = String(formData.get('color') ?? '');
  const size = formData.get('size') ? String(formData.get('size')) : undefined;

  const user = await getSessionUser();
  if (!user) {
    const back = buyPath(slug, Number.parseInt(color, 10) || 0, size ?? null);
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }

  const values = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? '')]));
  const form = parseBuyForm((k) => {
    const v = formData.get(k);
    return typeof v === 'string' ? v : null;
  });
  if (!form.ok) return { status: 'error', fieldErrors: form.fieldErrors, values };

  const load = await loadBuyTarget(slug, color, size);
  if (!load.ok) {
    return {
      status: 'error',
      values,
      message:
        load.reason === 'pick_size'
          ? '사이즈를 다시 선택해 주시기 바랍니다.'
          : '현재 이 옵션은 결제하실 수 없습니다. 공식 스토어 재고 상태가 변동되었을 수 있습니다.',
    };
  }
  const t = load.target;
  const productName = `${t.product.brand} ${t.product.name}`;
  const option = optionLabel(t.variant.colorKo, t.size);

  const admin = createAdminClient();

  // 주문 시점 스냅샷 (규칙 7). 원가 환산용 시장환율과 관세 안내용 고시환율을 따로 적는다.
  const [{ data: fx }, { data: cost }] = await Promise.all([
    admin
      .from('fx_rates')
      .select('rate')
      .eq('pair', 'CAD/KRW')
      .eq('source', 'market')
      .order('effective_date', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin.from('product_variants').select('cost_cad_cents').eq('id', t.variantId).maybeSingle(),
  ]);
  // 화면에 안내한 세액과 같은 환율로 적는다 (규칙 7 — 관세 안내용은 원가용과 따로)
  const { rate: usdKrwRate } = await loadCustomsRate();
  const customs = estimateCustoms({
    goodsValueKrw: t.priceKrw,
    internationalShippingKrw: t.shippingKrw,
    usdKrwRate,
    category: t.product.category,
    ckftaEligible: t.product.originCountry === 'CA',
  });

  // 가입 트리거가 만들지만, 그 전 가입자를 위해 한 번 더 보장한다 (20260829000008 A)
  await admin.from('customers').upsert({ id: user.id, email: user.email ?? null } as never, { onConflict: 'id', ignoreDuplicates: true });

  const { data: order, error: orderErr } = await admin
    .from('orders')
    .insert({
      customer_id: user.id,
      status: 'pending_payment',
      contact_email: form.data.contactEmail,
      receiver_name: form.data.receiverName,
      receiver_phone: form.data.receiverPhone,
      postcode: form.data.postcode,
      address1: form.data.address1,
      address2: form.data.address2,
      pccc: form.data.pccc,
      subtotal_krw: t.priceKrw,
      shipping_krw: t.shippingKrw,
      discount_krw: 0,
      total_krw: t.priceKrw + t.shippingKrw,
      // fx_rates 에 시장환율이 없으면 판매가 계산에 실제로 쓴 환율을 적는다 — 마진 계산의 기준이 판매가와 같아야 한다
      fx_cad_krw: fx?.rate ?? STORE_PRICING.cadKrwRate,
      fx_usd_krw_customs: usdKrwRate,
      declared_value_usd_cents: Math.round(customs.declaredValueUsd * 100),
      duty_free_expected: customs.dutyFree,
    })
    .select('id, order_no')
    .single();
  if (orderErr || !order) {
    console.error('[checkout] 주문 생성 실패', orderErr?.code, orderErr?.message);
    return { status: 'error', message: '주문을 생성하지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.', values };
  }

  const { error: itemErr } = await admin.from('order_items').insert({
    order_id: order.id,
    variant_id: t.variantId,
    qty: 1,
    unit_price_krw: t.priceKrw,
    cost_snapshot_cad_cents: cost?.cost_cad_cents ?? null,
    product_name_snapshot: productName,
    option_snapshot: option,
    origin_snapshot: t.product.originCountry,
  });
  if (itemErr) {
    console.error('[checkout] 주문 품목 생성 실패', order.order_no, itemErr.code);
    await admin.from('orders').update({ status: 'cancelled' }).eq('id', order.id);
    return { status: 'error', message: '주문을 생성하지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.', values };
  }

  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  let url: string | null = null;
  try {
    const session = await getStripe().checkout.sessions.create(
      {
        mode: 'payment',
        currency: 'krw',
        locale: 'ko',
        // 카드만. 지정하지 않으면 Link(캐나다 전화번호로 정보 저장)가 붙어 한국 고객이 헷갈린다.
        // Apple Pay·Google Pay 는 card 안의 지갑이라 그대로 뜬다.
        payment_method_types: ['card'],
        customer_email: form.data.contactEmail,
        client_reference_id: order.id,
        metadata: { order_id: order.id, order_no: order.order_no },
        payment_intent_data: { metadata: { order_id: order.id, order_no: order.order_no } },
        line_items: stripeLineItems({ productName, option, priceKrw: t.priceKrw, shippingKrw: t.shippingKrw }),
        success_url: `${site}/checkout/complete/${order.order_no}`,
        cancel_url: `${site}/products/${t.product.slug}?color=${t.colorIndex}`,
        expires_at: Math.floor(Date.now() / 1000) + SESSION_TTL_S,
      },
      { idempotencyKey: `order-${order.id}` },
    );
    const { error: linkErr } = await admin.from('orders').update({ stripe_checkout_session_id: session.id }).eq('id', order.id);
    if (linkErr) {
      // 세션을 주문에 적지 못하면 웹훅이 결제를 반영하지 못한다 — 결제창을 닫고 보내지 않는다
      await getStripe().checkout.sessions.expire(session.id);
      throw new Error(`세션 저장 ${linkErr.code}`);
    }
    url = session.url;
  } catch (e) {
    console.error('[checkout] 결제창 준비 실패', order.order_no, e instanceof Error ? e.message : e);
    await admin.from('orders').update({ status: 'cancelled' }).eq('id', order.id);
  }
  if (!url) return { status: 'error', message: '결제창을 열지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.', values };

  redirect(url);
}
