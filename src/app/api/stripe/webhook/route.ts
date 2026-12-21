import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { findProduct } from '@/lib/catalog';
import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { estimateCustoms } from '@/lib/customs';
import { sendEmail } from '@/lib/email/send';
import { invoiceEmail } from '@/lib/email/templates';
import { hasStripeEnv, publicEnv, stripeEnv } from '@/lib/env';
import { getStripe } from '@/lib/stripe';
import { REFUNDABLE_STATUSES, refundedCadCents, refundPatch, settlementPatch } from '@/lib/stripe-settlement';
import { createAdminClient } from '@/lib/supabase/admin';
import type { OrderRow } from '@/lib/supabase/types';

export const dynamic = 'force-dynamic';

/**
 * Stripe 웹훅 — 결제 확정의 **유일한** 경로.
 *
 * 결제 완료 화면(success_url)으로 돌아왔다는 사실은 결제의 증거가 아니다. 주소는 누구나 열 수 있다.
 * 주문을 `paid` 로 올리는 것은 서명이 검증된 이 이벤트뿐이다.
 *
 * 반영 조건 (셋 다 맞아야 한다):
 *   - 주문이 아직 `pending_payment`
 *   - 주문에 적힌 세션 id 가 이벤트의 세션과 같다
 *   - 결제 금액(KRW, 원 단위)이 주문 총액과 같다 — 다르면 반영하지 않고 로그만 남긴다
 *
 * 같은 이벤트가 두 번 와도 상태 조건 때문에 두 번째는 아무것도 바꾸지 않는다.
 * 서비스 롤은 신뢰된 서버 경로라 허용된다 (CLAUDE.md). 응답·로그에 고객 정보를 싣지 않는다.
 */
export async function POST(req: Request) {
  if (!hasStripeEnv()) return NextResponse.json({ error: 'stripe not configured' }, { status: 503 });

  const sig = req.headers.get('stripe-signature');
  if (!sig) return NextResponse.json({ error: 'missing signature' }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await req.text(), sig, stripeEnv().STRIPE_WEBHOOK_SECRET);
  } catch {
    return NextResponse.json({ error: 'bad signature' }, { status: 400 });
  }

  const admin = createAdminClient();

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const s = event.data.object;
      if (s.payment_status !== 'paid') break; // 지연 결제수단은 async_payment_succeeded 에서 온다
      const orderId = s.metadata?.order_id;
      if (!orderId) break;

      const { data: order } = await admin
        .from('orders')
        .select('id, order_no, status, total_krw, stripe_checkout_session_id')
        .eq('id', orderId)
        .maybeSingle();
      if (!order || order.status !== 'pending_payment') break;
      if (order.stripe_checkout_session_id !== s.id) {
        console.error('[stripe] 세션 불일치', order.order_no);
        break;
      }
      if (s.currency !== 'krw' || s.amount_total !== order.total_krw) {
        console.error('[stripe] 금액 불일치 — 반영하지 않음', order.order_no, s.currency, s.amount_total, order.total_krw);
        break;
      }

      const pi = typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent?.id ?? null);
      const paidAt = new Date().toISOString();
      const { data: moved, error } = await admin
        .from('orders')
        .update({ status: 'paid', paid_at: paidAt, stripe_payment_intent_id: pi })
        .eq('id', order.id)
        .eq('status', 'pending_payment')
        .select('id');
      // 쓰기 실패면 5xx 로 돌려 Stripe 가 다시 보내게 한다
      if (error) return NextResponse.json({ error: 'db' }, { status: 500 });
      // 이 이벤트가 상태를 옮긴 경우에만 인보이스를 보낸다 — 재전송된 이벤트로 두 번 가지 않는다
      if (moved?.length) {
        await recordSettlementFromIntent(admin, order.id, pi);
        await sendInvoice(admin, order.id, paidAt);
      }
      break;
    }

    // 결제 직후에는 balance transaction 이 아직 없을 수 있다 — 붙는 순간 charge.updated 가 온다.
    case 'charge.updated':
    case 'charge.succeeded': {
      const c = event.data.object;
      const pi = typeof c.payment_intent === 'string' ? c.payment_intent : (c.payment_intent?.id ?? null);
      const btId = typeof c.balance_transaction === 'string' ? c.balance_transaction : (c.balance_transaction?.id ?? null);
      if (!pi || !btId) break;
      const order = await orderByIntent(admin, pi);
      if (!order || order.stripe_balance_txn_id) break;
      const ok = await recordSettlement(admin, order.id, btId);
      if (!ok) return NextResponse.json({ error: 'db' }, { status: 500 });
      break;
    }

    // 대시보드 환불. 전액이면 refunded, 부분이면 누적액만.
    case 'charge.refunded': {
      const c = event.data.object;
      const pi = typeof c.payment_intent === 'string' ? c.payment_intent : (c.payment_intent?.id ?? null);
      if (!pi) break;
      const order = await orderByIntent(admin, pi);
      const patch = refundPatch(c, new Date().toISOString());
      if (!order || !patch) break;
      const update: Partial<OrderRow> = { refunded_krw: patch.refunded_krw, refunded_at: patch.refunded_at };
      if (patch.full && (REFUNDABLE_STATUSES as readonly string[]).includes(order.status)) update.status = 'refunded';
      // 환불의 CAD 금액은 환불 자신의 balance transaction 에서 — 전체를 다시 세어 덮으므로 재전송에도 안전하다
      try {
        const refunds = await getStripe().refunds.list({ charge: c.id, limit: 100, expand: ['data.balance_transaction'] });
        const cad = refundedCadCents(refunds.data);
        update.refunded_cad_cents = cad.cents;
        if (!cad.complete) console.error('[stripe] 환불 CAD 금액 일부 미확인', order.order_no);
      } catch {
        console.error('[stripe] 환불 목록 조회 실패', order.order_no);
        return NextResponse.json({ error: 'stripe' }, { status: 500 }); // Stripe 가 다시 보내게 한다
      }
      const { error } = await admin.from('orders').update(update).eq('id', order.id);
      if (error) return NextResponse.json({ error: 'db' }, { status: 500 });
      console.warn('[stripe] 환불 반영', order.order_no, patch.full ? '전액' : '부분');
      break;
    }

    // 분쟁(차지백). 주문 진행 상태와 축이 달라 status 를 덮지 않는다.
    case 'charge.dispute.created':
    case 'charge.dispute.updated':
    case 'charge.dispute.closed': {
      const d = event.data.object;
      const pi = typeof d.payment_intent === 'string' ? d.payment_intent : (d.payment_intent?.id ?? null);
      if (!pi) break;
      const order = await orderByIntent(admin, pi);
      if (!order) break;
      const update: Partial<OrderRow> = { dispute_status: d.status };
      if (event.type === 'charge.dispute.created') update.dispute_opened_at = new Date(d.created * 1000).toISOString();
      const { error } = await admin.from('orders').update(update).eq('id', order.id);
      if (error) return NextResponse.json({ error: 'db' }, { status: 500 });
      console.warn('[stripe] 분쟁', order.order_no, d.status);
      break;
    }

    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed': {
      const orderId = event.data.object.metadata?.order_id;
      if (!orderId) break;
      const { error } = await admin
        .from('orders')
        .update({ status: 'cancelled' })
        .eq('id', orderId)
        .eq('stripe_checkout_session_id', event.data.object.id)
        .eq('status', 'pending_payment');
      if (error) return NextResponse.json({ error: 'db' }, { status: 500 });
      break;
    }
  }

  return NextResponse.json({ received: true });
}

async function orderByIntent(admin: ReturnType<typeof createAdminClient>, pi: string) {
  const { data } = await admin
    .from('orders')
    .select('id, order_no, status, stripe_balance_txn_id')
    .eq('stripe_payment_intent_id', pi)
    .maybeSingle();
  return data;
}

/** balance transaction 하나를 읽어 정산 칸에 옮긴다. 쓰기 실패만 false (재시도 대상). */
async function recordSettlement(admin: ReturnType<typeof createAdminClient>, orderId: string, btId: string): Promise<boolean> {
  let bt;
  try {
    bt = await getStripe().balanceTransactions.retrieve(btId);
  } catch {
    console.error('[stripe] balance transaction 조회 실패');
    return true;
  }
  const patch = settlementPatch(bt);
  if (!patch) {
    console.error('[stripe] CAD 가 아닌 정산 — 기록하지 않음', bt.currency);
    return true;
  }
  const { error } = await admin.from('orders').update(patch).eq('id', orderId).is('stripe_balance_txn_id', null);
  return !error;
}

/**
 * 결제 확정 직후 정산 기록을 시도한다. 아직 balance transaction 이 없으면 조용히 넘기고
 * 이후 charge.updated 가 채운다. 실패해도 결제 반영은 되돌리지 않는다.
 */
async function recordSettlementFromIntent(admin: ReturnType<typeof createAdminClient>, orderId: string, pi: string | null) {
  if (!pi) return;
  try {
    const intent = await getStripe().paymentIntents.retrieve(pi, { expand: ['latest_charge'] });
    const charge = intent.latest_charge;
    if (!charge || typeof charge === 'string') return;
    const btId = typeof charge.balance_transaction === 'string' ? charge.balance_transaction : (charge.balance_transaction?.id ?? null);
    if (btId) await recordSettlement(admin, orderId, btId);
  } catch {
    console.error('[stripe] 정산 기록 시도 실패 — charge.updated 에서 다시 채운다');
  }
}

/**
 * 결제 완료 인보이스 메일 (2026-12-20). 실패해도 결제 반영은 되돌리지 않는다 — 로그만 남긴다.
 * 받는 곳은 주문서에서 받은 `contact_email` 이다(계정 이메일이 없을 수 있다, 20260829000008 B).
 */
async function sendInvoice(admin: ReturnType<typeof createAdminClient>, orderId: string, paidAt: string) {
  try {
    const { data: o } = await admin
      .from('orders')
      .select('order_no, contact_email, receiver_name, receiver_phone, postcode, address1, address2, pccc, subtotal_krw, shipping_krw, total_krw, duty_free_expected')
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
      usdKrwRate: CUSTOMS_USD_KRW,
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
