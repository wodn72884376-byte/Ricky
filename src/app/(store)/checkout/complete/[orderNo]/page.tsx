import { Container, NarrowShell } from '@/components/layout/container';
import { ButtonLink } from '@/components/ui/button';
import { maskPccc } from '@/lib/customs';
import { formatKrw } from '@/lib/money';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: '주문 완료', robots: { index: false } };

/**
 * 카드 결제 뒤 돌아오는 화면 (DESIGN.md §14 Success).
 *
 * **이 화면에 왔다는 것은 결제의 증거가 아니다.** 결제 확정은 Stripe 웹훅만 한다
 * (`api/stripe/webhook`). 웹훅이 몇 초 늦을 수 있으므로 아직 `pending_payment` 이면
 * "확인하고 있다" 고 쓰고, 완료라고 쓰지 않는다 (§12-8).
 *
 * 본인 주문만 읽힌다(RLS `orders_self_read`). 없거나 남의 주문이면 같은 화면이다.
 * 개인통관고유부호는 `maskPccc` 로만 보인다 (규칙 4).
 */
export default async function CompletePage({ params }: PageProps<'/checkout/complete/[orderNo]'>) {
  const { orderNo } = await params;

  const supabase = await createClient();
  const { data: order } = await supabase
    .from('orders')
    .select('order_no, status, total_krw, pccc, duty_free_expected')
    .eq('order_no', orderNo)
    .maybeSingle();

  if (!order) {
    return (
      <Shell>
        <h1 className="text-editorial font-bold text-ink">주문을 찾을 수 없습니다</h1>
        <p className="mt-4 text-body text-muted-text">로그인한 계정의 주문만 볼 수 있습니다.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/account/orders" chevron>주문 내역 보기</ButtonLink>
        </div>
      </Shell>
    );
  }

  const paid = order.status !== 'pending_payment' && order.status !== 'cancelled';

  return (
    <Shell>
      <p className="text-body text-muted-text">
        {paid ? '결제가 완료되었습니다.' : order.status === 'cancelled' ? '결제되지 않은 주문입니다.' : '결제를 확인하고 있습니다.'}
      </p>
      <h1 data-numeric className="mt-3 text-headline font-bold">{order.order_no}</h1>

      <dl className="mt-8 flex flex-col gap-2 text-product">
        <div className="flex justify-between">
          <dt className="text-muted-text">결제 금액</dt>
          <dd data-numeric className="font-bold text-ink">{formatKrw(order.total_krw)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-text">개인통관고유부호</dt>
          <dd data-numeric className="text-ink">{maskPccc(order.pccc)}</dd>
        </div>
      </dl>

      {paid ? (
        <p className="mt-8 text-body text-ink">
          캐나다 공식 온라인 스토어에서 매입과 실물 검수를 마친 뒤 출고됩니다. 캘거리 현지에서 주 3회 정기 출고를
          진행하며, 출고 후 한국 자택까지 영업일 기준 7~14일이 소요됩니다. 진행 상황은 주문 상세 화면에서 확인하실 수 있습니다.
        </p>
      ) : order.status === 'pending_payment' ? (
        <p className="mt-8 text-body text-ink">
          카드사 승인 확인에 몇 초 정도 소요될 수 있습니다. 잠시 후 주문 상세 화면에서 다시 확인해 주시기 바랍니다.
          결제창을 닫으신 경우 결제가 진행되지 않았으며, 30분 후 주문은 자동으로 취소됩니다.
        </p>
      ) : (
        <p className="mt-8 text-body text-ink">결제창이 닫혔거나 유효 시간이 지나 주문이 취소되었습니다. 청구된 금액은 없습니다.</p>
      )}

      <p className="mt-6 text-meta text-muted-text">
        관세·부가세는 결제 금액에 포함되어 있지 않습니다.
        {order.duty_free_expected === false ? ' 통관 시 수취인이 납부하셔야 합니다.' : ' 이 주문은 면세 예상입니다.'}
      </p>

      <div className="mt-10 flex flex-wrap gap-3">
        <ButtonLink href={`/orders/${order.order_no}`} chevron>주문 상세 보기</ButtonLink>
        <ButtonLink href="/">계속 둘러보기</ButtonLink>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <Container as="section" className="py-20">
      <NarrowShell width="prose">{children}</NarrowShell>
    </Container>
  );
}
