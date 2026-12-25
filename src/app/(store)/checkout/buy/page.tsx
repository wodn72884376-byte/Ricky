import Image from 'next/image';
import { redirect } from 'next/navigation';
import { Container, NarrowShell } from '@/components/layout/container';
import { ButtonLink } from '@/components/ui/button';
import { buyPath, optionLabel } from '@/lib/checkout-buy';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import { CUSTOMS_ESTIMATE_NOTICE, estimateCustoms } from '@/lib/customs';
import { hasStripeEnv } from '@/lib/env';
import { formatKrw } from '@/lib/money';
import { formatPhone } from '@/lib/signup';
import { loadMember } from '@/lib/signup.server';
import { getSessionUser } from '@/lib/supabase/auth';
import { BuyForm } from './buy-form';
import { loadBuyTarget } from './load';

export const dynamic = 'force-dynamic';
export const metadata = { title: '카드 결제', robots: { index: false } };

/**
 * 카드 결제 주문서 — 상품 하나 (2026-12-20 운영자 결정).
 *
 * 회원 전용이다. 주문에는 주인이 있어야 하고(`orders.customer_id` not null),
 * 주문 내역·문의가 계정에 쌓인다 (preferences #13).
 *
 * 금액은 **결제 전에 전부** 보여 준다: 상품가 · 배송비 · 결제 금액, 그리고 결제 금액에
 * 들어가지 않는 예상 관세·부가세 (DDU, 규칙 3).
 */
export default async function BuyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : undefined);
  const slug = one('slug');
  const color = one('color');
  const size = one('size');

  const user = await getSessionUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(buyPath(slug ?? '', Number.parseInt(color ?? '0', 10) || 0, size ?? null))}`);
  }

  const back = slug ? `/products/${slug}${color ? `?color=${color}` : ''}` : '/';

  if (!hasStripeEnv()) {
    return (
      <Notice title="카드 결제를 준비하고 있습니다" back={back}>
        지금은 상품 페이지의 네이버페이(스마트스토어)로 구매하실 수 있습니다.
      </Notice>
    );
  }

  const load = await loadBuyTarget(slug, color, size);
  if (!load.ok) {
    return load.reason === 'pick_size' ? (
      <Notice title="사이즈를 선택해 주시기 바랍니다" back={back}>상품 페이지에서 사이즈를 선택한 뒤 결제하기를 눌러 주시기 바랍니다.</Notice>
    ) : load.reason === 'not_found' ? (
      <Notice title="상품을 찾을 수 없습니다" back="/">주소가 변경되었거나 판매가 종료된 상품입니다.</Notice>
    ) : (
      <Notice title="현재 이 옵션은 결제하실 수 없습니다" back={back}>
        캐나다 공식 스토어 재고가 확인되지 않았거나 품절되었습니다. 다른 색상이나 사이즈를 선택해 주시기 바랍니다.
      </Notice>
    );
  }

  const t = load.target;
  const { row: member } = await loadMember(user.id);
  const total = t.priceKrw + t.shippingKrw;
  const { rate: usdKrwRate } = await loadCustomsRate();
  const customs = estimateCustoms({
    goodsValueKrw: t.priceKrw,
    internationalShippingKrw: t.shippingKrw,
    usdKrwRate,
    category: t.product.category,
    ckftaEligible: t.product.originCountry === 'CA',
  });
  const option = optionLabel(t.variant.colorKo, t.size);

  return (
    <Container as="section" className="py-12 md:py-16">
      <NarrowShell width="form">
        <h1 className="text-headline font-medium">카드 결제</h1>

        {/* 주문 상품 — 사진 먼저, 가격 마지막 (DESIGN.md §12) */}
        <div className="mt-8 flex gap-4">
          <div className="relative aspect-[4/5] w-24 shrink-0 bg-skeleton">
            <Image src={t.variant.cardImage} alt="" fill sizes="96px" className="object-cover" />
          </div>
          <div className="min-w-0">
            <p className="text-meta text-muted-text">{t.product.brand}</p>
            <p className="mt-1 text-product text-ink">{t.product.name}</p>
            {option && <p className="mt-1 text-meta text-muted-text">{option} · 1개</p>}
          </div>
        </div>

        <dl className="mt-8 flex flex-col gap-2 border-t border-outline pt-6 text-product">
          <Row label="상품 금액" value={formatKrw(t.priceKrw)} />
          <Row label="배송비" value={formatKrw(t.shippingKrw)} />
          <div className="mt-2 flex items-baseline justify-between border-t border-outline pt-4">
            <dt className="font-semibold text-ink">결제 금액</dt>
            <dd data-numeric className="text-editorial font-medium text-ink">{formatKrw(total)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-meta leading-relaxed text-muted-text">
          {customs.dutyFree
            ? '미화 150달러 이하로 관세·부가세 면제가 예상됩니다.'
            : `관세·부가세 약 ${formatKrw(customs.totalTaxKrw)} 예상 (결제 금액에 포함되지 않으며, 통관 시 수취인이 납부하셔야 합니다).`}
          {!customs.dutyFree && customs.ckftaApplied && ' 캐나다 원산지 상품으로 CKFTA가 적용되어 관세는 면제되고 부가세 10%만 부과됩니다.'}
        </p>
        <p className="mt-3 text-meta leading-relaxed text-muted-text">{CUSTOMS_ESTIMATE_NOTICE}</p>

        <BuyForm
          slug={t.product.slug}
          color={String(t.colorIndex)}
          size={t.size}
          defaultEmail={user.email ?? ''}
          defaultName={member?.name ?? ''}
          defaultPhone={formatPhone(member?.phone)}
          totalLabel={formatKrw(total)}
        />
      </NarrowShell>
    </Container>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-muted-text">{label}</dt>
      <dd data-numeric className="text-ink">{value}</dd>
    </div>
  );
}

function Notice({ title, back, children }: { title: string; back: string; children: React.ReactNode }) {
  return (
    <Container as="section" className="py-20">
      <NarrowShell width="prose">
        <h1 className="text-editorial font-medium text-ink">{title}</h1>
        <p className="mt-4 text-body text-muted-text">{children}</p>
        <div className="mt-8">
          <ButtonLink href={back}>상품으로 돌아가기</ButtonLink>
        </div>
      </NarrowShell>
    </Container>
  );
}
