'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { InfoTip } from '@/components/ui/info-tip';
import { PCCC_MATCH_NOTICE } from '@/lib/customs';
import { startCheckout, type BuyState } from './actions';
import { AddressSearch } from './address-search';

const INITIAL: BuyState = { status: 'idle' };

/**
 * 받는 분 · 통관 정보. 검증은 서버가 한다(`actions.ts` → `parseBuyForm`).
 * 개인통관고유부호는 P 를 포함한 13자를 한 칸으로 받는다 (DESIGN.md §4 Inputs).
 */
export function BuyForm({
  slug,
  color,
  size,
  defaultEmail,
  defaultName,
  defaultPhone,
  totalLabel,
}: {
  slug: string;
  color: string;
  size: string | null;
  defaultEmail: string;
  /** 회원 정보에서 채운다. 받는 분이 다르면 고쳐 쓴다 */
  defaultName: string;
  defaultPhone: string;
  totalLabel: string;
}) {
  const [state, action] = useActionState(startCheckout, INITIAL);
  const errors = state.status === 'error' ? (state.fieldErrors ?? {}) : {};
  const v = state.status === 'error' ? (state.values ?? {}) : {};

  return (
    <form key={JSON.stringify(v)} action={action} noValidate className="mt-10 flex flex-col gap-6">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="color" value={color} />
      {size && <input type="hidden" name="size" value={size} />}

      <h2 className="text-util font-semibold text-ink">받는 분</h2>
      <Field label="성함" name="receiverName"
        defaultValue={v.receiverName ?? defaultName} autoComplete="name" required error={errors.receiverName} />
      <Field
        label="휴대전화"
        name="receiverPhone"
        defaultValue={v.receiverPhone ?? defaultPhone}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="010-1234-5678"
        required
        error={errors.receiverPhone}
      />
      <AddressSearch
        defaults={{ postcode: v.postcode, address1: v.address1, address2: v.address2 }}
        errors={{ postcode: errors.postcode, address1: errors.address1, address2: errors.address2 }}
      />
      <Field
        label="개인통관고유부호"
        help={<InfoTip label="개인통관고유부호 입력 안내">{PCCC_MATCH_NOTICE}</InfoTip>}
        name="pccc"
        defaultValue={v.pccc}
        autoComplete="off"
        maxLength={13}
        placeholder="P123456789012"
        hint="받는 분 명의여야 통관됩니다. 관세청 개인통관고유부호 사이트에서 발급받으실 수 있습니다."
        required
        error={errors.pccc}
      />
      <Field
        label="이메일"
        name="contactEmail"
        type="email"
        autoComplete="email"
        defaultValue={v.contactEmail ?? defaultEmail}
        hint="주문·배송 관련 연락을 이 주소로 드립니다."
        required
        error={errors.contactEmail}
      />

      <label className="flex items-start gap-3 text-meta leading-relaxed text-ink">
        <input type="checkbox" name="agree" className="mt-1 size-4 shrink-0 accent-ink" />
        <span>
          주문 상품과 결제 금액을 확인했으며, 관세·부가세가 결제 금액에 포함되지 않음을 확인하고 동의합니다.{' '}
          <Link href="/policy/returns" className="underline underline-offset-4">교환·반품 안내</Link>
        </span>
      </label>
      {errors.agree && <p role="alert" className="-mt-4 text-label text-error">{errors.agree}</p>}

      {state.status === 'error' && state.message && (
        <p role="alert" className="text-label text-error">{state.message}</p>
      )}

      <Submit totalLabel={totalLabel} />
      <p className="-mt-3 text-meta text-muted-text">
        Stripe 결제창에서 카드 정보를 입력합니다. 카드 정보는 RICKY에 저장되지 않습니다.
      </p>
    </form>
  );
}

function Submit({ totalLabel }: { totalLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="inverted" size="lg" disabled={pending} className="w-full">
      {pending ? '결제창으로 이동 중입니다' : `${totalLabel} 결제하기`}
    </Button>
  );
}
