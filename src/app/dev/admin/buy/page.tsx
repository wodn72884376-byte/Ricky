import { notFound } from 'next/navigation';
import { BuyControl } from '@/app/admin/orders/[id]/buy-control';

/**
 * 구매하기 버튼 미리보기. **개발 환경 전용** — 프로덕션에서는 404다.
 * 주문 상세는 관리자 로그인이 필요해서 확장과 주고받는 부분만 여기서 확인한다.
 */
export const dynamic = 'force-static';

export default function BuyPreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <main className="p-8">
      <p className="text-product text-ink">아톰 후디 (Aquaculture / M)</p>
      <BuyControl
        orderId={null}
        orderNo="R000000-PREVIEW"
        item={{
          brand: 'arcteryx',
          slug: 'arcteryx-atom-hoody-men',
          url: 'https://arcteryx.com/ca/en/shop/mens/atom-hoody-9556',
          colour: 'Aquaculture',
          size: 'M',
          sku: 'X000009556-AQUACULTURE-M',
          qty: 1,
          expectedUnitCadCents: 38000,
        }}
      />
    </main>
  );
}
