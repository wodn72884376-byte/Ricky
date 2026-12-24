import { loadCustomsRate } from '@/lib/customs-rate.server';
import { hasStripeEnv } from '@/lib/env';
import { CartView } from './cart-view';

export const metadata = { title: '장바구니' };

/** 장바구니는 브라우저 저장소에 있으므로 클라이언트에서 렌더한다. */
export default async function CartPage() {
  return <CartView stripeEnabled={hasStripeEnv()} usdKrwRate={(await loadCustomsRate()).rate} />;
}
