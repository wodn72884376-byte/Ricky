'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { updateProfile, type ProfileState } from './actions';

const INITIAL: ProfileState = { status: 'idle' };

/** 가입 때 적은 이름·연락처와 광고 수신 여부. 주문서의 받는 분 칸에 미리 채워진다 */
export function ProfileForm({
  name,
  phone,
  marketing,
  marketingNote,
}: {
  name: string;
  phone: string;
  marketing: boolean;
  marketingNote: string | null;
}) {
  const [state, action, pending] = useActionState(updateProfile, INITIAL);
  const errors = state.status === 'error' ? (state.fieldErrors ?? {}) : {};
  const v = state.status === 'error' ? state.values : { name, phone, marketing: marketing ? 'on' : '' };

  return (
    <form key={JSON.stringify(v)} action={action} noValidate className="mt-6 flex max-w-[480px] flex-col gap-6">
      <Field label="이름" name="name" defaultValue={v.name} autoComplete="name" required error={errors.name} />
      <Field
        label="휴대전화"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="010-1234-5678"
        defaultValue={v.phone}
        required
        error={errors.phone}
      />
      <div>
        <label className="flex min-h-11 items-start gap-3 py-2 text-body text-ink">
          <input
            type="checkbox"
            name="marketing"
            defaultChecked={v.marketing === 'on'}
            aria-describedby="marketing-note"
            className="mt-1 size-4 shrink-0 accent-ink"
          />
          <span>광고성 정보(이메일·문자) 수신에 동의합니다. (선택)</span>
        </label>
        <p id="marketing-note" className="pl-7 text-meta leading-relaxed text-muted-text">
          {marketingNote ?? '신상품과 할인 소식을 보내 드립니다.'}
        </p>
      </div>

      {state.status === 'error' && state.message && (
        <p role="alert" className="text-label text-error">{state.message}</p>
      )}
      <div className="flex items-center gap-4">
        <Button type="submit" size="md" disabled={pending}>
          {pending ? '저장 중입니다' : '저장하기'}
        </Button>
        <p role="status" className="text-meta text-muted-text">
          {state.status === 'saved' && !pending && '저장했습니다.'}
        </p>
      </div>
    </form>
  );
}
