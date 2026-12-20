import 'server-only';

import Stripe from 'stripe';
import { stripeEnv } from '@/lib/env';

/**
 * Stripe 서버 클라이언트 (카드 결제, 2026-12-20 재도입).
 *
 * KRW 는 zero-decimal currency 다 — `unit_amount` 에 **원 단위 정수를 그대로** 넣는다(×100 금지,
 * CLAUDE.md 규칙 2). 호출부는 `checkout-buy.ts` 의 `stripeLineItems()` 만 쓴다.
 */
let client: Stripe | null = null;

export function getStripe(): Stripe {
  client ??= new Stripe(stripeEnv().STRIPE_SECRET_KEY);
  return client;
}
