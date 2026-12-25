'use client';

import { Container, NarrowShell } from '@/components/layout/container';
import { ButtonLink } from '@/components/ui/button';
import { CartPending } from '@/components/store/cart-pending';
import { computeTotals } from '@/lib/checkout';
import { CUSTOMS_ESTIMATE_NOTICE } from '@/lib/customs';
import { useCheckoutLines } from '@/lib/use-checkout-lines';
import { formatKrw } from '@/lib/money';

/**
 * 주문 (docs/wireframes/05-checkout.md).
 *
 * **이 화면은 주문을 접수하지 않는다.** 결제는 상품마다 스마트스토어에서 일어난다
 * (20260828000007). 그래서 폼이 없다.
 *
 * 예전에는 이메일·이름·연락처·주소, 그리고 **개인통관고유부호**까지 받은 뒤
 * `결제하기` 를 누르면 그제야 "이 화면으로는 주문이 접수되지 않습니다" 를 띄웠다.
 * 심지어 검증을 먼저 돌려서, 빈 폼으로 누르면 그 안내가 **나오지도 않았다** —
 * 여섯 칸을 다 옳게 채운 사람만 거절을 봤다.
 *
 * 크로스보더 구매에서 판돈이 가장 큰 순간을, 지킬 수 없는 약속 아래 민감정보를
 * 모으는 데 쓴 셈이다. PCCC 는 민감정보이고(CLAUDE.md 규칙 4), 주문을 만들 수 없는
 * 경로에서는 **받을 이유 자체가 없다.** 그래서 필드를 지웠다 —
 * 안내를 앞으로 옮긴 것이 아니라, 물어볼 것이 없어진 것이다.
 *
 * 배송지와 통관부호는 스마트스토어 주문서가 받는다. 자체 결제로 돌아오면 그때
 * 이 폼을 되살린다 — git 이 기억하고 있다(5ca3a5b).
 *
 * TODO(payment): Stripe Checkout 연동. KRW는 zero-decimal이므로 amount에 원 단위 정수를
 *                그대로 넘긴다(×100 금지, PROJECT.md §2).
 */
export function CheckoutView({ stripeEnabled = false, usdKrwRate }: { stripeEnabled?: boolean; usdKrwRate: number }) {
  // 장바구니와 같은 함수를 쓴다. 두 화면이 따로 계산하면 금액이 갈린다.
  const state = useCheckoutLines();

  if (state.status !== 'ready') {
    return (
      <Container as="section" className="py-16">
        <NarrowShell>
          <h1 className="text-headline font-medium">주문</h1>
          <CartPending state={state} />
        </NarrowShell>
      </Container>
    );
  }

  const { lines } = state;
  const totals = computeTotals(lines, usdKrwRate);

  if (lines.length === 0) {
    return (
      <Container as="section" className="py-16">
        <NarrowShell>
          <h1 className="text-headline font-medium">주문</h1>
          <p className="mt-6 text-body text-ink">장바구니가 비어 있습니다.</p>
          <div className="mt-8">
            <ButtonLink href="/shop" chevron>상품 둘러보기</ButtonLink>
          </div>
        </NarrowShell>
      </Container>
    );
  }

  return (
    <Container as="section" className="py-12 lg:py-16">
      <NarrowShell>
        <h1 className="text-headline font-medium">주문</h1>

        {/*
          결론이 맨 위다. 스크롤해서 알아내야 하는 사실이 아니다.
          경고가 아니라 안내이므로 색을 쓰지 않고 보더와 위계로만 구분한다 (DESIGN.md §7).
        */}
        <div className="mt-8 border border-outline p-5 md:p-6">
          <p className="text-product font-semibold text-ink">{stripeEnabled ? '결제는 상품마다 진행됩니다' : '결제는 상품 페이지에서 진행됩니다'}</p>
          <p className="mt-3 text-meta leading-relaxed text-muted-text">
            {stripeEnabled ? (
              <>
                장바구니나 상품 상세 페이지에서 <span className="text-ink">결제하기</span>(카드 결제) 또는{' '}
                <span className="text-ink">N Pay로 구매하기</span>(네이버 스마트스토어)를 선택해 진행하실 수 있습니다.
                배송지와 개인통관고유부호는 각 주문서에서 입력하실 수 있습니다.
              </>
            ) : (
              <>
                RICKY는 네이버 스마트스토어를 통해 결제를 진행합니다. 담아 두신 상품의 상세 페이지에서{' '}
                <span className="text-ink">N Pay로 구매하기</span>를 선택하시면 해당 상품의 스마트스토어
                주문서로 연결됩니다. 배송지와 개인통관고유부호는 스마트스토어 주문서에서 입력하실 수 있습니다.
              </>
            )}
          </p>
          <p className="mt-3 text-meta leading-relaxed text-muted-text">
            상품 단위로 개별 결제가 진행되므로 여러 상품을 담으신 경우 각각 결제해 주셔야 합니다.
            같은 날 한국에 도착하는 주문은 합산 과세 대상이 되며, 아래 합계는 이를 기준으로 산출한 예상 금액입니다.
          </p>
          <div className="mt-5">
            <ButtonLink href="/cart" chevron>장바구니로 돌아가기</ButtonLink>
          </div>
        </div>

        {/*
          합계는 남긴다. 이 화면에 온 사람이 알고 싶은 것은 "얼마인가" 이고,
          장바구니로 돌려보내기 전에 그 답은 주는 편이 낫다.
        */}
        <section className="mt-12">
          <h2 className="text-editorial font-medium">담은 상품 합계</h2>

          <ul className="mt-5 flex flex-col gap-3 border-b border-outline pb-4">
            {lines.map((line) => (
              <li key={`${line.id}-${line.size}-${line.color ?? ''}`} className="flex justify-between gap-3 text-meta">
                <span className="min-w-0 text-ink">
                  {line.name}
                  {line.size && <span className="text-muted-text"> · {line.size}</span>}
                  <span className="text-muted-text"> × {line.qty}</span>
                </span>
                <span data-numeric className="shrink-0 text-ink">
                  {formatKrw(line.unitPriceKrw * line.qty)}
                </span>
              </li>
            ))}
          </ul>

          <dl className="mt-4 flex flex-col gap-3 text-util">
            <div className="flex justify-between">
              <dt className="text-muted-text">상품 금액</dt>
              <dd data-numeric className="text-ink">{formatKrw(totals.subtotalKrw)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-text">국제 배송비</dt>
              <dd data-numeric className="text-ink">{formatKrw(totals.shippingKrw)}</dd>
            </div>
            <div className="mt-2 flex justify-between border-t border-outline pt-4">
              <dt className="font-semibold text-ink">합계</dt>
              <dd data-numeric className="text-editorial font-medium text-ink">
                {formatKrw(totals.totalKrw)}
              </dd>
            </div>
          </dl>

          {/* DDU 고지는 유지된다 — 각주 위계로, 경고색 없이 (DESIGN.md §12-9) */}
          <p className="mt-4 text-meta leading-relaxed text-muted-text">
            {totals.customs.dutyFree
              ? '관세·부가세 면제 예상입니다.'
              : `관세·부가세 약 ${formatKrw(totals.customs.totalTaxKrw)}이 통관 시 별도로 부과되며, 위 금액에는 포함되어 있지 않습니다. 통관 시 수취인께서 납부하셔야 합니다.`}
          </p>
          <p className="mt-3 text-meta leading-relaxed text-muted-text">{CUSTOMS_ESTIMATE_NOTICE}</p>
        </section>
      </NarrowShell>
    </Container>
  );
}
