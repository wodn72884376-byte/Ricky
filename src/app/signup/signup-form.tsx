'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { signOut } from '@/app/(store)/account/actions';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { completeSignup, type SignupState } from './actions';

const INITIAL: SignupState = { status: 'idle' };

/** 검증은 서버가 한다(`actions.ts` → `parseSignup`). 필수와 선택을 한 칸으로 묶는 `전체 동의`는 두지 않는다 */
export function SignupForm({ next, name, phone }: { next: string; name: string; phone: string }) {
  const [state, action, pending] = useActionState(completeSignup, INITIAL);

  if (state.status === 'done') {
    return (
      <div role="status" className="mt-3">
        <p className="text-body text-ink">가입이 완료되었습니다.</p>
        <p className="mt-3 text-body text-muted-text">
          {state.agreedOn}, RICKY의 광고성 정보(이메일·문자) 수신에 동의하셨습니다. 내 정보에서 언제든지 바꾸실 수 있습니다.
        </p>
        <ButtonLink href={state.next} variant="inverted" className="mt-8 w-full">
          계속하기
        </ButtonLink>
      </div>
    );
  }

  const errors = state.status === 'error' ? (state.fieldErrors ?? {}) : {};
  const v = state.status === 'error' ? state.values : { name, phone };

  return (
    <>
      <p className="mt-3 text-body text-muted-text">
        아래 정보를 확인하고 약관에 동의하시면 가입이 완료됩니다. 처음 한 번만 입력하시면 됩니다.
      </p>
      {/* React 19 는 액션 뒤 폼을 비운다. key 를 바꿔 입력값으로 다시 채운다 */}
      <form key={JSON.stringify(v)} action={action} noValidate className="mt-10 flex flex-col gap-6">
        <input type="hidden" name="next" value={next} />
        <Field label="이름" name="name" defaultValue={v.name} autoComplete="name" required error={errors.name} />
        <Field
          label="휴대전화"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="010-1234-5678"
          defaultValue={v.phone}
          hint="주문·배송 안내에 사용합니다."
          required
          error={errors.phone}
        />

        <fieldset className="flex flex-col gap-4 border-t border-outline pt-6">
          <legend className="sr-only">약관 동의</legend>
          <Agree name="terms" checked={v.terms === 'on'} error={errors.terms}>
            만 14세 이상이며 <Doc href="/policy/terms">이용약관</Doc>에 동의합니다. (필수)
          </Agree>
          <Agree
            name="privacy"
            checked={v.privacy === 'on'}
            error={errors.privacy}
            note="이름·휴대전화·이메일을 회원 관리와 주문 안내를 위해 탈퇴하실 때까지 보관합니다. 동의하지 않으실 수 있으나 가입이 제한됩니다."
          >
            <Doc href="/policy/privacy">개인정보 수집·이용</Doc>에 동의합니다. (필수)
          </Agree>
          <Agree
            name="marketing"
            checked={v.marketing === 'on'}
            note="이름·휴대전화·이메일로 신상품과 할인 소식을 보내 드립니다. 동의하지 않으셔도 가입하실 수 있고, 내 정보에서 언제든지 바꾸실 수 있습니다."
          >
            광고성 정보(이메일·문자) 수신에 동의합니다. (선택)
          </Agree>
        </fieldset>

        {state.status === 'error' && state.message && (
          <p role="alert" className="text-label text-error">{state.message}</p>
        )}

        <Button type="submit" variant="inverted" disabled={pending} className="w-full">
          {pending ? '가입 중입니다' : '가입 완료하기'}
        </Button>
      </form>

      <form action={signOut} className="mt-4">
        <button type="submit" className="min-h-11 text-meta text-muted-text underline underline-offset-4 hover:text-ink">
          가입하지 않고 나가기
        </button>
      </form>
    </>
  );
}

function Agree({
  name,
  checked,
  note,
  error,
  children,
}: {
  name: string;
  checked: boolean;
  note?: string;
  error?: string;
  children: React.ReactNode;
}) {
  const noteId = `${name}-note`;
  const errorId = `${name}-error`;
  return (
    <div>
      <label className="flex min-h-11 items-start gap-3 py-2 text-body text-ink">
        <input
          type="checkbox"
          name={name}
          defaultChecked={checked}
          aria-invalid={error ? true : undefined}
          aria-describedby={[note && noteId, error && errorId].filter(Boolean).join(' ') || undefined}
          className="mt-1 size-4 shrink-0 accent-ink"
        />
        <span>{children}</span>
      </label>
      {note && <p id={noteId} className="pl-7 text-meta leading-relaxed text-muted-text">{note}</p>}
      {error && <p id={errorId} role="alert" className="mt-1 pl-7 text-label text-error">{error}</p>}
    </div>
  );
}

/** 약관은 새 탭으로 연다 — 같은 탭이면 쓰던 내용이 사라진다 */
function Doc({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} target="_blank" className="underline underline-offset-4">
      {children}
      <span className="sr-only"> (새 탭)</span>
    </Link>
  );
}
