import { loadCustomsRate } from '@/lib/customs-rate.server';
import { hasStripeEnv } from '@/lib/env';
import { CheckoutView } from './checkout-view';

export const metadata = { title: '주문' };

/**
 * 로그인 벽을 세우지 않는다.
 *
 * 예전에는 회원 전용이었다 (2026-08-29). 근거는 이 화면이 **주문을 만들었기** 때문이다 —
 * 주문에는 주인이 있어야 하고, 연락 수단과 배송지가 계정에 묶여야 했다.
 *
 * 지금 이 화면은 아무것도 접수하지 않고 개인정보도 받지 않는다. 남은 것은
 * "결제는 상품 페이지에서 일어난다" 는 안내와 장바구니 합계뿐이고, 장바구니는
 * 애초에 브라우저에 있다(`cart-store`). 지킬 것이 없는 문 앞에 로그인을 세우면
 * 북마크로 들어온 사람을 로그인으로 돌려보낸 뒤 그 안내 한 줄을 보여주게 된다.
 *
 * 자체 결제(Stripe)로 돌아오면 벽도 함께 돌아온다 — 그때는 다시 주문을 만드는 화면이다.
 */
export default async function CheckoutPage() {
  return <CheckoutView stripeEnabled={hasStripeEnv()} usdKrwRate={(await loadCustomsRate()).rate} />;
}
