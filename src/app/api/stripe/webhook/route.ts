import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { hasStripeEnv, stripeEnv } from '@/lib/env';
import { getStripe } from '@/lib/stripe';
import { createAdminClient } from '@/lib/supabase/admin';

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
      const { error } = await admin
        .from('orders')
        .update({ status: 'paid', paid_at: new Date().toISOString(), stripe_payment_intent_id: pi })
        .eq('id', order.id)
        .eq('status', 'pending_payment');
      // 쓰기 실패면 5xx 로 돌려 Stripe 가 다시 보내게 한다
      if (error) return NextResponse.json({ error: 'db' }, { status: 500 });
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
