import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { alertAmount, sendOpsAlert } from '@/lib/email/ops-alert';
import { sendInvoice } from '@/lib/email/order-invoice';
import { sendRefundNotice } from '@/lib/email/order-notice';
import { hasStripeEnv, stripeEnv } from '@/lib/env';
import { formatKrw } from '@/lib/money';
import { ORDER_STATUS_KO } from '@/lib/orders';
import { getStripe } from '@/lib/stripe';
import { RetryableError, idOf, markLivemode, recordIssue, recordSettlement, recordSettlementFromIntent } from '@/lib/stripe-record.server';
import { DISPUTE_STATUS_KO, REFUNDABLE_STATUSES, decidePaid, disputeLoss, refundPatch, refundedCadCents } from '@/lib/stripe-settlement';
import { createAdminClient } from '@/lib/supabase/admin';
import type { OrderRow } from '@/lib/supabase/types';

export const dynamic = 'force-dynamic';

/**
 * Stripe 웹훅 — 결제 확정의 **유일한** 경로.
 *
 * 결제 완료 화면(success_url)으로 돌아왔다는 사실은 결제의 증거가 아니다. 주소는 누구나 열 수 있다.
 * 주문을 `paid` 로 올리는 것은 서명이 검증된 이 이벤트뿐이다.
 *
 * **돈이 움직였는데 200 을 주고 끝내지 않는다** (2026-12-23). 둘 중 하나다:
 *   - 우리 쪽 일시 오류(DB·Stripe 조회 실패) → 5xx. Stripe 가 며칠간 다시 보낸다.
 *   - 다시 보내도 같은 결과(취소된 주문, 금액·세션 불일치, 주문 없음) → `payment_issues` 에 남기고 알린다.
 *     관리자 대시보드 맨 위에 뜬다. 그 기록마저 실패하면 5xx.
 * 어디로 갈지는 `decidePaid` 가 정한다(단위 테스트 있음).
 *
 * 같은 이벤트가 두 번 와도 상태 조건과 (kind, stripe_ref) 유일성 때문에 두 번째는 아무것도 바꾸지 않는다.
 * 서비스 롤은 신뢰된 서버 경로라 허용된다 (CLAUDE.md). 응답·로그·기록에 고객 정보를 싣지 않는다.
 */
type Admin = ReturnType<typeof createAdminClient>;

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

  try {
    await handle(createAdminClient(), event);
  } catch (e) {
    console.error('[stripe] 처리 실패 — 재전송 대기', event.type, event.id, e instanceof RetryableError ? e.message : 'unknown');
    return NextResponse.json({ error: 'retry' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}

async function handle(admin: Admin, event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const s = event.data.object;
      if (s.payment_status !== 'paid') return; // 지연 결제수단은 async_payment_succeeded 에서 온다
      return handlePaid(admin, s, event.livemode);
    }

    // 결제 직후에는 balance transaction 이 아직 없을 수 있다 — 붙는 순간 charge.updated 가 온다.
    // 결제 완료 이벤트보다 먼저 오면 주문에 결제 id 가 없어 찾지 못한다. 그때는 handlePaid 가 정산까지 적는다.
    case 'charge.updated':
    case 'charge.succeeded': {
      const c = event.data.object;
      const pi = idOf(c.payment_intent);
      const btId = idOf(c.balance_transaction);
      if (!pi || !btId) return;
      const order = await orderByIntent(admin, pi);
      if (!order || order.stripe_balance_txn_id) return;
      return recordSettlement(admin, order, btId, pi, event.livemode);
    }

    case 'charge.refunded':
      return handleRefund(admin, event.data.object, event.livemode);

    // 환불은 성공으로 보였다가 며칠 뒤 카드사에서 되돌아올 수 있다
    case 'refund.failed':
      return handleRefundFailed(admin, event.data.object, event.livemode);

    // 분쟁(차지백). 주문 진행 상태와 축이 달라 status 를 덮지 않는다.
    case 'charge.dispute.created':
    case 'charge.dispute.updated':
    case 'charge.dispute.closed':
    case 'charge.dispute.funds_withdrawn':
    case 'charge.dispute.funds_reinstated':
      return handleDispute(admin, event.data.object, event.type === 'charge.dispute.created', event.livemode);

    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed': {
      const orderId = event.data.object.metadata?.order_id;
      if (!orderId) return;
      const { error } = await admin
        .from('orders')
        .update({ status: 'cancelled' })
        .eq('id', orderId)
        .eq('stripe_checkout_session_id', event.data.object.id)
        .eq('status', 'pending_payment');
      if (error) throw new RetryableError('결제 만료 반영');
      return;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* 결제 완료                                                                    */
/* -------------------------------------------------------------------------- */

async function handlePaid(admin: Admin, s: Stripe.Checkout.Session, livemode: boolean): Promise<void> {
  const pi = idOf(s.payment_intent);
  const orderId = s.metadata?.order_id;
  const { data: order, error } = orderId
    ? await admin
        .from('orders')
        .select('id, order_no, status, total_krw, stripe_checkout_session_id, stripe_payment_intent_id, stripe_balance_txn_id')
        .eq('id', orderId)
        .maybeSingle()
    : { data: null, error: null };
  if (error) throw new RetryableError('주문 조회');

  const decision = decidePaid(order, { id: s.id, currency: s.currency, amount_total: s.amount_total, payment_intent: pi });
  if (decision.kind === 'issue' || !order) {
    await recordIssue(admin, {
      kind: decision.kind === 'issue' ? decision.issue : 'order_missing',
      stripeRef: pi ?? s.id,
      order,
      amount: s.amount_total,
      currency: s.currency,
      livemode,
      detail: order ? `주문 상태 ${ORDER_STATUS_KO[order.status]} · 주문 금액 ${formatKrw(order.total_krw)}` : (s.metadata?.order_no ?? '주문번호 없음'),
    });
    return;
  }

  if (decision.kind === 'confirm') {
    const paidAt = new Date().toISOString();
    const { data: moved, error: moveErr } = await admin
      .from('orders')
      .update({ status: 'paid', paid_at: paidAt, stripe_payment_intent_id: pi })
      .eq('id', order.id)
      .eq('status', 'pending_payment')
      .select('id');
    // 0행이면 읽은 뒤 상태가 바뀐 것이다. 다시 받아 새 상태로 판정한다 — 조용히 넘기면 결제를 잃는다
    if (moveErr || !moved?.length) throw new RetryableError('결제 완료 반영');
    await markLivemode(admin, order.id, livemode);
    // 여기까지 온 이벤트는 하나뿐이다 — 인보이스와 알림이 두 번 가지 않는다
    await Promise.all([
      sendInvoice(admin, order.id, paidAt),
      sendOpsAlert({
        title: '새 결제가 들어왔습니다',
        lines: [`${order.order_no} · ${formatKrw(order.total_krw)}`, '공식 온라인 스토어에서 구매해 주십시오.'],
        path: `/admin/orders/${order.id}`,
        test: !livemode,
      }),
    ]);
  } else if (decision.kind === 'link') {
    const { error: linkErr } = await admin
      .from('orders')
      .update({ stripe_payment_intent_id: pi })
      .eq('id', order.id)
      .is('stripe_payment_intent_id', null);
    if (linkErr) throw new RetryableError('결제 id 연결');
    await markLivemode(admin, order.id, livemode);
  }

  // 정산은 마지막이다. 실패하면 5xx → 다시 오면 settled_check 로 들어와 이 줄만 다시 한다
  if (pi && !order.stripe_balance_txn_id) await recordSettlementFromIntent(admin, order, pi, livemode);
}

/* -------------------------------------------------------------------------- */
/* 환불 · 분쟁                                                                  */
/* -------------------------------------------------------------------------- */

/** 대시보드 환불. 전액이면 refunded, 부분이면 누적액만. */
async function handleRefund(admin: Admin, c: Stripe.Charge, livemode: boolean): Promise<void> {
  const pi = idOf(c.payment_intent);
  const patch = refundPatch(c, new Date().toISOString());
  if (!patch) return;
  const order = pi ? await orderByIntent(admin, pi) : null;

  if (!order) {
    // 반영하지 못했던 결제를 운영자가 환불한 것이면 그 기록을 닫는다. 아니면 새 기록으로 남긴다
    if (pi && patch.full) {
      const { data: closed, error } = await admin
        .from('payment_issues')
        .update({ resolved_at: patch.refunded_at })
        .eq('stripe_ref', pi)
        .is('resolved_at', null)
        .select('id');
      if (error) throw new RetryableError('미반영 결제 닫기');
      if (closed?.length) return;
    }
    await recordIssue(admin, {
      kind: 'refund_unmatched', stripeRef: pi ?? c.id, order: null, amount: patch.refunded_krw, currency: c.currency, livemode,
      detail: c.metadata?.order_no ?? '주문번호 없음',
    });
    return;
  }

  const update: Partial<OrderRow> = { refunded_krw: patch.refunded_krw, refunded_at: patch.refunded_at };
  if (patch.full && (REFUNDABLE_STATUSES as readonly string[]).includes(order.status)) update.status = 'refunded';
  // 환불의 CAD 금액은 환불 자신의 balance transaction 에서 — 전체를 다시 세어 덮으므로 재전송에도 안전하다
  try {
    const refunds = await getStripe().refunds.list({ charge: c.id, limit: 100, expand: ['data.balance_transaction'] });
    const cad = refundedCadCents(refunds.data);
    update.refunded_cad_cents = cad.cents;
    if (!cad.complete) console.error('[stripe] 환불 CAD 금액 일부 미확인', order.order_no);
  } catch {
    throw new RetryableError('환불 목록 조회');
  }
  const { error } = await admin.from('orders').update(update).eq('id', order.id);
  if (error) throw new RetryableError('환불 반영');
  await sendRefundNotice(admin, order.id, order.refunded_krw, patch.refunded_krw);
  console.warn('[stripe] 환불 반영', order.order_no, patch.full ? '전액' : '부분');
}

/**
 * 실패한 환불. 환불액을 Stripe 의 지금 값으로 되돌려 적고 운영자에게 알린다.
 * 주문 상태는 되돌리지 않는다 — 환불 전 상태를 모른다. 환불 완료인데 환불액이 0 이면 대시보드가 따로 알린다.
 */
async function handleRefundFailed(admin: Admin, r: Stripe.Refund, livemode: boolean): Promise<void> {
  const pi = idOf(r.payment_intent);
  const chargeId = idOf(r.charge);
  const order = pi ? await orderByIntent(admin, pi) : null;
  if (order && chargeId) {
    let update: Partial<OrderRow>;
    try {
      const [charge, refunds] = await Promise.all([
        getStripe().charges.retrieve(chargeId),
        getStripe().refunds.list({ charge: chargeId, limit: 100, expand: ['data.balance_transaction'] }),
      ]);
      update = { refunded_krw: charge.amount_refunded, refunded_cad_cents: refundedCadCents(refunds.data).cents };
      if (charge.amount_refunded === 0) update.refunded_at = null;
    } catch {
      throw new RetryableError('실패한 환불 조회');
    }
    const { error } = await admin.from('orders').update(update).eq('id', order.id);
    if (error) throw new RetryableError('실패한 환불 반영');
  }
  await recordIssue(admin, {
    kind: 'refund_failed', stripeRef: r.id, order, amount: r.amount, currency: r.currency, livemode,
    detail: order?.order_no ?? r.metadata?.order_no ?? '주문번호 없음',
  });
}

async function handleDispute(admin: Admin, received: Stripe.Dispute, created: boolean, livemode: boolean): Promise<void> {
  // 이벤트는 순서가 바뀌어 올 수 있다. 받은 내용 대신 지금 상태를 다시 읽어 적는다
  let d: Stripe.Dispute;
  try {
    d = await getStripe().disputes.retrieve(received.id);
  } catch {
    throw new RetryableError('분쟁 조회');
  }
  const pi = idOf(d.payment_intent);
  const order = pi ? await orderByIntent(admin, pi) : null;
  if (!order) {
    await recordIssue(admin, { kind: 'dispute_unmatched', stripeRef: d.id, order: null, amount: d.amount, currency: d.currency, livemode, detail: DISPUTE_STATUS_KO[d.status] ?? d.status });
    return;
  }
  const update: Partial<OrderRow> = {
    dispute_status: d.status,
    dispute_opened_at: new Date(d.created * 1000).toISOString(),
    ...disputeLoss(d.balance_transactions),
  };
  const { error } = await admin.from('orders').update(update).eq('id', order.id);
  if (error) throw new RetryableError('분쟁 반영');
  console.warn('[stripe] 분쟁', order.order_no, d.status);
  if (created) {
    await sendOpsAlert({
      title: '결제 분쟁이 접수됐습니다',
      lines: [`${order.order_no} · ${alertAmount(d.amount, d.currency)}`, '답변 기한이 있습니다. Stripe 에서 증빙을 제출해 주십시오.'],
      path: `/admin/orders/${order.id}`,
      test: !livemode,
    });
  }
}

/* -------------------------------------------------------------------------- */
/* 공통                                                                         */
/* -------------------------------------------------------------------------- */

async function orderByIntent(admin: Admin, pi: string) {
  const { data, error } = await admin
    .from('orders')
    .select('id, order_no, status, stripe_balance_txn_id, refunded_krw')
    .eq('stripe_payment_intent_id', pi)
    .maybeSingle();
  if (error) throw new RetryableError('주문 조회');
  return data;
}
