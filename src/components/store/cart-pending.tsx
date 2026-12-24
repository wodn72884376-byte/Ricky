import { Button } from '@/components/ui/button';
import type { CheckoutLinesState } from '@/lib/use-checkout-lines';

/** 장바구니 금액을 읽는 동안, 또는 못 읽었을 때 */
export function CartPending({ state }: { state: Exclude<CheckoutLinesState, { status: 'ready' }> }) {
  if (state.status === 'loading') {
    return (
      <p role="status" className="mt-10 text-meta text-muted-text">
        담으신 상품의 현재 금액을 확인하고 있습니다
      </p>
    );
  }
  return (
    <div role="alert" className="mt-10 flex flex-col items-start gap-6">
      <p className="text-product text-ink">담으신 상품의 금액을 불러오지 못했습니다.</p>
      <Button onClick={state.retry}>다시 시도하기</Button>
    </div>
  );
}
