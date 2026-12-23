'use client';

import { useActionState, useId, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, SelectField, TextAreaField } from '@/components/ui/field';
import type { InquiryCategory } from '@/lib/supabase/types';
import {
  INQUIRY_ATTACHMENT_MAX_FILES,
  INQUIRY_ATTACHMENT_MIME_TYPES,
  INQUIRY_CATEGORIES,
  INQUIRY_INITIAL,
  validateInquiryAttachments,
} from '@/lib/support/inquiry';
import { submitInquiry } from './actions';

/**
 * 1:1 문의 접수 (사진 첨부 · URL 쿼리 프리필 · 스마트스토어 주문번호 지원).
 *
 * **회원 전용**이다 (2026-08-29) —
 * 답변을 보낼 곳과 지난 문의를 쌓을 곳이 계정 없이는 정해지지 않는다.
 *
 * 검증은 서버가 한다(`actions.ts`). `customer_id` 는 서버가 세션에서 채운다.
 */
export function InquiryForm({
  signedIn,
  defaultEmail = '',
  defaultCategory = 'general',
  defaultOrderNo = '',
}: {
  signedIn: boolean;
  defaultEmail?: string;
  defaultCategory?: InquiryCategory;
  defaultOrderNo?: string;
}) {
  const [state, action] = useActionState(submitInquiry, INQUIRY_INITIAL);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();

  // 로그인 후 돌아올 주소에 ?category=return 등 프리필 쿼리를 유지한다.
  const returnParams = new URLSearchParams();
  if (defaultCategory !== 'general') returnParams.set('category', defaultCategory);
  if (defaultOrderNo) returnParams.set('orderNo', defaultOrderNo);
  const query = returnParams.toString();
  const nextPath = `/support${query ? `?${query}` : ''}#inquiry`;

  // 폼을 그려 놓고 제출할 때 막지 않는다. 다 쓴 뒤에 로그인하라고 하면 글이 날아간다.
  if (!signedIn) {
    return (
      <div className="mt-8 flex flex-col items-start gap-4">
        <p className="text-body leading-relaxed text-ink">
          1:1 문의를 남기시려면 로그인이 필요합니다. 로그인 후 답변 안내 및 이전 문의 내역을 확인하실 수 있습니다.
        </p>
        <ButtonLink href={`/login?next=${encodeURIComponent(nextPath)}`} chevron>
          로그인하기
        </ButtonLink>
      </div>
    );
  }

  if (state.status === 'ok' && state.ticketNo !== dismissed) {
    return (
      <div role="status" className="mt-8 flex flex-col items-start gap-4">
        <p className="text-body text-muted-text">문의를 접수했습니다.</p>
        <p data-numeric className="text-editorial font-medium text-ink">{state.ticketNo}</p>
        <p className="text-body leading-relaxed text-ink">
          접수 후 1영업일 이내에 입력하신 이메일로 답변을 보내드립니다. 캐나다와 한국의 시차로 인해
          다음 날 오전에 도착할 수 있습니다.
        </p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`/support/inquiry/${state.ticketNo}`} chevron>
            문의 보기
          </ButtonLink>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => {
              setDismissed(state.ticketNo);
              setSelectedFiles([]);
              setFileError(null);
            }}
          >
            문의 하나 더 남기기
          </Button>
        </div>
      </div>
    );
  }

  const errors = state.status === 'error' ? (state.fieldErrors ?? {}) : {};
  const attachmentErr = fileError ?? errors.attachments;

  function syncInputFiles(nextFiles: File[]) {
    const input = fileInputRef.current;
    if (!input || typeof DataTransfer === 'undefined') return;
    const dt = new DataTransfer();
    for (const f of nextFiles) dt.items.add(f);
    input.files = dt.files;
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const added = Array.from(e.target.files ?? []);
    const merged = [...selectedFiles, ...added];
    const err = validateInquiryAttachments(merged);
    if (err) {
      setFileError(err);
      syncInputFiles(selectedFiles);
      return;
    }
    setFileError(null);
    setSelectedFiles(merged);
    syncInputFiles(merged);
  }

  function removeFile(index: number) {
    const next = selectedFiles.filter((_, i) => i !== index);
    setSelectedFiles(next);
    setFileError(null);
    syncInputFiles(next);
  }

  return (
    <form action={action} noValidate className="mt-8 flex flex-col gap-6">
      <Field
        label="이메일"
        name="email"
        type="email"
        defaultValue={defaultEmail}
        autoComplete="email"
        required
        placeholder="you@example.com"
        hint="답변을 받으실 이메일 주소를 입력해 주시기 바랍니다."
        error={errors.email}
      />
      <SelectField
        label="문의 유형"
        name="category"
        defaultValue={defaultCategory}
        options={[...INQUIRY_CATEGORIES]}
        hint="문의 내용에 맞는 유형을 선택하시면 담당자가 보다 빠르게 확인합니다."
        error={errors.category}
      />
      <Field
        label="주문번호"
        name="orderNo"
        defaultValue={defaultOrderNo}
        placeholder="스마트스토어 주문번호 또는 R260826-7F3K9Q"
        hint="네이버 스마트스토어 주문번호 또는 RICKY 주문번호를 입력해 주시기 바랍니다. 없으시면 비워 두셔도 됩니다."
        error={errors.orderNo}
      />
      <Field label="제목" name="subject" required error={errors.subject} />
      <TextAreaField
        label="문의 내용"
        name="body"
        required
        placeholder="문의하실 상품명과 궁금한 내용을 입력해 주시기 바랍니다."
        error={errors.body}
      />

      {/* 클레임 증빙 사진 첨부 — DESIGN.md §4 박스형 입력 규격(#949494 보더, 4px 반경, 그림자 없음) */}
      <div className="flex flex-col gap-2">
        <label htmlFor={fileInputId} className="text-meta font-semibold text-ink">
          사진 첨부{' '}
          <span className="font-normal text-muted-text">
            (선택 · 최대 {INQUIRY_ATTACHMENT_MAX_FILES}장)
          </span>
        </label>
        <p className="text-meta text-muted-text">
          교환·반품이나 상품 하자·오배송 문의 시 상품 상태, 택, 송장 사진을 함께 올려 주시면 확인이 빠릅니다.
          JPG·PNG·WebP 형식, 장당 5MB 이하입니다.
        </p>

        <input
          ref={fileInputRef}
          id={fileInputId}
          name="attachments"
          type="file"
          multiple
          accept={INQUIRY_ATTACHMENT_MIME_TYPES.join(',')}
          onChange={handleFileChange}
          aria-invalid={Boolean(attachmentErr) || undefined}
          className="sr-only"
        />

        <div>
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={selectedFiles.length >= INQUIRY_ATTACHMENT_MAX_FILES}
            onClick={() => fileInputRef.current?.click()}
            className={attachmentErr ? 'border-error' : 'border-outline-strong'}
          >
            사진 선택 ({selectedFiles.length}/{INQUIRY_ATTACHMENT_MAX_FILES})
          </Button>
        </div>

        {selectedFiles.length > 0 && (
          <ul className="mt-1 border-t border-outline">
            {selectedFiles.map((file, idx) => (
              <li
                key={`${file.name}-${file.size}-${idx}`}
                className="flex min-h-11 items-center justify-between gap-4 border-b border-outline py-2"
              >
                <span className="min-w-0 truncate text-label text-ink">
                  {file.name}{' '}
                  <span data-numeric className="text-meta text-muted-text">
                    ({Math.max(1, Math.round(file.size / 1024))}KB)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => removeFile(idx)}
                  className="min-h-11 shrink-0 px-2 text-meta text-muted-text underline underline-offset-4 hover:text-ink"
                >
                  삭제
                </button>
              </li>
            ))}
          </ul>
        )}

        {attachmentErr && (
          <p role="alert" className="text-label text-error">
            {attachmentErr}
          </p>
        )}
      </div>

      <p className="text-meta leading-relaxed text-muted-text">
        개인통관고유부호나 카드번호는 기재하지 않도록 주의해 주시기 바랍니다. 필요한 경우 안전한 경로를 통해 별도로 안내해 드립니다.
      </p>

      {state.status === 'error' && state.message && !state.fieldErrors && (
        <p role="alert" className="text-body text-error">{state.message}</p>
      )}

      <SubmitButton />
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <div>
      <Button type="submit" variant="inverted" size="lg" disabled={pending}>
        {pending ? '접수 중입니다' : '문의 남기기'}
      </Button>
    </div>
  );
}
