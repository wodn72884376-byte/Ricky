import Link from 'next/link';
import { LoadError } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { ButtonLink } from '@/components/ui/button';
import { AlertLine, EmptyState, InvertedChip } from '@/components/ui/states';
import { requireAdminPage } from '@/lib/admin/guard';
import { pipelineStalled } from '@/lib/admin/ops';
import { loadOpsSettings } from '@/lib/admin/settings';
import { customsRateStale, kstDate } from '@/lib/customs-rate';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import { formatElapsed, formatKoDate } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { formatKrw } from '@/lib/money';
import { CANCEL_OPEN_STATUSES, NO_OPEN_CANCEL } from '@/lib/order-cancel';
import { CLOSED_DISPUTE_STATUSES, LINKABLE_ISSUES, PAYMENT_ISSUE_KO, stripePaymentUrl, type PaymentIssueKind } from '@/lib/stripe-settlement';
import { createAdminClient } from '@/lib/supabase/admin';
import type { OrderStatus, PaymentIssueRow } from '@/lib/supabase/types';
import { LinkIssue, ResolveIssue } from './resolve-issue';

export const dynamic = 'force-dynamic';

/**
 * 관리자 대시보드 (docs/wireframes/08-admin.md).
 *
 * 운영자가 **지금 손대야 하는 것**을 먼저 보여준다. 예쁜 수치보다 액션 큐가 위다 —
 * 이 화면의 목적은 보고가 아니라 처리다.
 *
 * 모든 값은 실제 조회 결과다. 못 읽은 값은 0 으로 두지 않고 못 읽었다고 쓴다 —
 * "처리할 일 없음"이 거짓이면 결제를 놓친다 (2026-12-23).
 *
 * 분쟁·실결제 표시는 `authenticated` 에 grant 되지 않은 컬럼이라 service_role 로 읽는다.
 * 관리자 확인이 먼저다.
 */

type Counted = { count: number | null; error: unknown };
const n = (r: Counted): number | null => (r.error ? null : (r.count ?? 0));

async function loadHome() {
  const db = createAdminClient();
  const settings = await loadOpsSettings(db);
  const head = { count: 'exact', head: true } as const;

  /** 테스트 결제 주문은 처리할 일이 아니다 */
  const orders = () => db.from('orders').select('id', head).or('stripe_livemode.is.null,stripe_livemode.eq.true');
  const byStatus = (s: OrderStatus) => orders().eq('status', s);

  /** 취소를 기다리는 주문은 구매·출고할 일이 아니다 */
  const toShip = (s: OrderStatus) => byStatus(s).or(NO_OPEN_CANCEL);

  const [cancels, paid, sourcing, packing, disputes, unrefunded, inquiries, issues, products, allOrders, listings, failing, lastCheck, customs] =
    await Promise.all([
      orders().not('cancel_requested_at', 'is', null).is('cancel_declined_at', null).in('status', CANCEL_OPEN_STATUSES),
      toShip('paid'),
      toShip('sourcing'),
      toShip('at_forwarder'),
      orders().not('dispute_status', 'is', null).not('dispute_status', 'in', `(${CLOSED_DISPUTE_STATUSES.join(',')})`),
      // 상태만 환불로 바꾸고 Stripe 에서는 돌려주지 않은 주문
      byStatus('refunded').not('stripe_payment_intent_id', 'is', null).eq('refunded_krw', 0),
      db.from('inquiries').select('id', head).eq('status', 'open'),
      db.from('payment_issues').select('*').is('resolved_at', null).order('created_at', { ascending: false }).limit(50),
      db.from('products').select('id', head),
      db.from('orders').select('id', head),
      db.from('supplier_listings').select('id', head).eq('active', true),
      db.from('supplier_listings').select('id', head).eq('active', true).gte('fail_count', settings.maxFail),
      db.from('stock_checks').select('checked_at').order('checked_at', { ascending: false }).limit(1),
      loadCustomsRate(),
    ]);

  return {
    settings,
    customs,
    issues: issues.error ? null : ((issues.data ?? []) as PaymentIssueRow[]),
    queue: [
      { label: '결제 분쟁 — Stripe 에서 답변', count: n(disputes), href: 'https://dashboard.stripe.com/disputes', urgent: true },
      { label: '취소 요청 — 환불하거나 배송 계속', count: n(cancels), href: '/admin/orders?status=cancel_open', urgent: true },
      { label: '환불 표시만 하고 Stripe 환불은 안 된 주문', count: n(unrefunded), href: '/admin/orders?status=refunded', urgent: true },
      { label: '결제 완료 — 구매할 주문', count: n(paid), href: '/admin/orders?status=paid' },
      { label: '현지 구매 — 도착을 기다리는 주문', count: n(sourcing), href: '/admin/orders?status=sourcing' },
      { label: '검수·포장 — 출고할 주문', count: n(packing), href: '/admin/orders?status=at_forwarder' },
      { label: '답변할 문의', count: n(inquiries), href: '/admin/inquiries?status=open' },
    ] as { label: string; count: number | null; href: string; urgent?: boolean }[],
    products: n(products),
    orders: n(allOrders),
    listings: n(listings),
    failing: n(failing),
    lastCheckedAt: lastCheck.error ? undefined : (lastCheck.data?.[0]?.checked_at ?? null),
  };
}

const show = (v: number | null) => (v === null ? '—' : v.toLocaleString('ko-KR'));

export default async function AdminHome() {
  const connected = hasSupabaseEnv();
  if (connected) await requireAdminPage('/admin');
  const home = connected ? await loadHome().catch(() => null) : null;

  const issues = home?.issues ?? [];
  const todo = (home?.queue ?? []).filter((q) => q.count === null || q.count > 0);
  const total = issues.length + todo.reduce((a, q) => a + (q.count ?? 0), 0);
  const unread = home !== null && (home.issues === null || home.queue.some((q) => q.count === null));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-headline font-bold">대시보드</h1>
          <p className="mt-1 text-body text-muted-text">지금 손대야 하는 것부터 보여드립니다.</p>
        </div>
        <ButtonLink href="/admin/products/new" variant="inverted" size="md">
          상품 등록
        </ButtonLink>
      </div>

      {!connected && (
        <p role="status" className="mt-6 border border-outline p-4 text-body text-muted-text">
          데이터베이스에 연결되지 않았습니다. `.env.local`의 Supabase 키를 채우면 실제 수치가 나옵니다.
        </p>
      )}
      {connected && !home && <LoadError what="대시보드" />}

      {home && (
        <>
          {/* 액션 큐 — 이 화면의 주인공 */}
          <section className="mt-10">
            <div className="flex items-center gap-3">
              <h2 className="text-editorial font-bold">처리 대기</h2>
              <InvertedChip>{total.toLocaleString('ko-KR')}</InvertedChip>
            </div>
            {unread && <LoadError what="처리 대기 일부" />}

            {issues.length > 0 && (
              <div className="mt-4 border border-outline">
                <div className="border-b border-outline px-5 py-4">
                  <AlertLine message={`주문에 반영되지 않은 결제 ${issues.length}건`} detail="돈은 움직였습니다. 하나씩 확인해 주십시오." />
                </div>
                <ul>
                  {issues.map((i) => {
                    const ko = PAYMENT_ISSUE_KO[i.kind as PaymentIssueKind];
                    return (
                      <li key={i.id} className="flex flex-wrap items-start justify-between gap-4 border-b border-outline px-5 py-4 last:border-b-0">
                        <div className="min-w-0">
                          <p className="text-body font-semibold text-ink">
                            {ko?.title ?? i.kind}
                            {!i.livemode && <span className="font-normal text-muted-text"> · 테스트 결제</span>}
                          </p>
                          <p className="mt-1 text-meta text-muted-text">
                            {i.amount !== null && `${i.currency?.toLowerCase() === 'krw' ? formatKrw(i.amount) : `${i.currency?.toUpperCase()} ${i.amount}`} · `}
                            {i.detail && `${i.detail} · `}
                            {formatElapsed(i.created_at)}
                          </p>
                          {ko && <p className="mt-2 text-body text-ink">{ko.todo}</p>}
                          <p className="mt-2 flex flex-wrap gap-4 text-meta">
                            {i.order_id && <Link href={`/admin/orders/${i.order_id}`} className="underline underline-offset-4">주문 보기</Link>}
                            {i.stripe_ref.startsWith('pi_') && (
                              <a href={stripePaymentUrl(i.stripe_ref, i.livemode)} target="_blank" rel="noreferrer" className="underline underline-offset-4">Stripe 에서 보기</a>
                            )}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-start gap-3">
                          {i.order_id && LINKABLE_ISSUES.includes(i.kind) && <LinkIssue id={i.id} />}
                          <ResolveIssue id={i.id} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {todo.length > 0 && (
              <ul className="mt-4 border border-outline">
                {todo.map((q) => (
                  <li key={q.label} className="border-b border-outline last:border-b-0">
                    <Link href={q.href} className="flex min-h-11 items-center justify-between gap-4 px-5 py-4 text-body text-ink hover:underline">
                      <span className={q.urgent ? 'font-semibold text-sale' : undefined}>{q.label}</span>
                      <span data-numeric className="shrink-0 font-semibold">{q.count === null ? '확인 불가' : `${show(q.count)}건`}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {total === 0 && !unread && (
              <div className="mt-4 border border-outline">
                <EmptyState className="items-center px-6 py-12 text-center" message="지금 처리할 일이 없습니다." />
              </div>
            )}
            <p className="mt-3 text-meta text-muted-text">스마트스토어 주문은 여기 들어오지 않습니다. 스마트스토어센터에서 확인해 주십시오.</p>
          </section>

          {/* 공급처 경보 — 오래 확인되지 않은 옵션은 판매 기간이 지나면 팔리지 않는다 (규칙 6) */}
          <section className="mt-12">
            <h2 className="text-editorial font-bold">공급처 상태</h2>
            <div className="mt-4 flex flex-col gap-2 border border-outline p-5">
              <SupplierStatus home={home} />
              <Link href="/admin/monitoring" className="mt-2 inline-flex text-util font-bold text-ink underline underline-offset-4">
                모니터링 보드
              </Link>
            </div>
          </section>

          {customsRateStale(home.customs, kstDate()) && (
            <section className="mt-12">
              <h2 className="text-editorial font-bold">관세 안내 환율</h2>
              <div className="mt-4 flex flex-col gap-2 border border-outline p-5">
                <AlertLine
                  message={home.customs.effectiveDate ? '고시환율이 오래됐습니다' : '기록된 고시환율이 없습니다'}
                  detail={`지금은 1달러 ${home.customs.rate.toLocaleString('ko-KR')}원으로 예상 세액을 안내합니다${home.customs.effectiveDate ? ` (${formatKoDate(home.customs.effectiveDate)} 적용분)` : ''}`}
                />
                <Link href="/admin/settings#fx" className="mt-2 inline-flex text-util font-bold text-ink underline underline-offset-4">
                  이번 주 고시환율 적기
                </Link>
              </div>
            </section>
          )}

          <section className="mt-12">
            <h2 className="text-editorial font-bold">현황</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <StatCard label="등록 상품" value={show(home.products)} unit="개" href="/admin/products" />
              <StatCard label="주문" value={show(home.orders)} unit="건" href="/admin/orders" />
              <StatCard label="모니터링 대상" value={show(home.listings)} unit="개" href="/admin/monitoring" />
            </div>
            <p className="mt-4 text-meta text-muted-text">
              매출·마진은 <Link href="/admin/reports" className="text-ink underline underline-offset-4">리포트</Link>에서 볼 수 있습니다.
            </p>
          </section>
        </>
      )}
    </>
  );
}

function SupplierStatus({ home }: { home: Awaited<ReturnType<typeof loadHome>> }) {
  if (home.listings === null || home.failing === null || home.lastCheckedAt === undefined) {
    return <AlertLine message="수집 현황을 불러오지 못했습니다" />;
  }
  if (home.listings === 0) {
    return <p className="text-body text-muted-text">모니터링 중인 상품이 아직 없습니다. 상품을 등록하면 공식몰 재고를 추적합니다.</p>;
  }
  const last = home.lastCheckedAt ? `마지막 수집 ${formatElapsed(home.lastCheckedAt)}` : '수집 기록 없음';
  const stalled = pipelineStalled(home.lastCheckedAt, { hours: home.settings.freshnessHours });
  return (
    <>
      {stalled && <AlertLine message={`${home.settings.freshnessHours}시간 넘게 수집이 없습니다`} detail={last} />}
      {home.failing > 0 && <AlertLine message={`${home.settings.maxFail}회 이상 연속 실패 ${show(home.failing)}개`} detail={stalled ? undefined : last} />}
      {!stalled && home.failing === 0 && (
        <p className="text-body text-ink">
          모니터링 {show(home.listings)}개 · 연속 실패 없음 <span className="text-muted-text">· {last}</span>
        </p>
      )}
    </>
  );
}
