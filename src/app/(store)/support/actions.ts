'use server';

import { randomUUID } from 'node:crypto';
import { getSessionUser } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import {
  INQUIRY_ATTACHMENT_BUCKET,
  InquirySchema,
  extensionForAttachmentMime,
  validateInquiryAttachments,
  type InquiryAttachmentMime,
  type InquiryState,
} from '@/lib/support/inquiry';

/**
 * 1:1 문의 접수 (사진 첨부 및 스마트스토어 외부 주문번호 보존 포함).
 *
 * **회원 전용**이다 (2026-08-29). `inquiries.customer_id` 가 not null 이고
 * insert 정책이 `customer_id = auth.uid()` 를 요구한다.
 *
 * 규칙 둘:
 *   - `customer_id` 는 **세션에서** 채운다. 클라이언트가 보낸 값을 쓰면 남의 이름으로
 *     문의를 넣을 수 있다. 폼에 그 필드를 두지도 않는다.
 *   - 검증을 서버에서 다시 한다. 화면 검증은 즉시 피드백을 위한 것이고 권한이 없다.
 */
export async function submitInquiry(
  _prev: InquiryState,
  formData: FormData,
): Promise<InquiryState> {
  const user = await getSessionUser();
  if (!user) {
    return { status: 'error', message: '로그인 세션이 만료되었습니다. 다시 로그인하신 뒤 등록해 주시기 바랍니다.' };
  }

  // 텍스트 필드와 첨부 파일을 분리한다 (FormData.getAll 로 복수 파일 수신)
  const rawFields = {
    email: formData.get('email'),
    category: formData.get('category'),
    orderNo: formData.get('orderNo'),
    subject: formData.get('subject'),
    body: formData.get('body'),
  };

  const parsed = InquirySchema.safeParse(rawFields);
  const fieldErrors: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? '');
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
  }

  const files = formData
    .getAll('attachments')
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  const attachmentError = validateInquiryAttachments(files);
  if (attachmentError) {
    fieldErrors.attachments = attachmentError;
  }

  if (!parsed.success || attachmentError) {
    return { status: 'error', message: '입력 내용을 다시 확인해 주시기 바랍니다.', fieldErrors };
  }

  const { email, category, orderNo, subject, body } = parsed.data;
  const trimmedOrderNo = orderNo?.trim() || '';
  const supabase = await createClient();

  /*
    주문번호는 선택값이다. 자사 orders 에 있으면 order_id 로 연결하고,
    없으면(네이버 스마트스토어 주문번호 등) external_order_no 에 그대로 보존한다.
    RLS(`orders_self_read`)가 본인 주문만 통과시키므로 남의 주문번호로는 아무것도 못 찾는다.
  */
  let orderId: string | null = null;
  if (trimmedOrderNo) {
    const { data } = await supabase
      .from('orders')
      .select('id')
      .eq('order_no', trimmedOrderNo)
      .maybeSingle();
    orderId = data?.id ?? null;
  }

  const { data, error } = await supabase
    .from('inquiries')
    .insert({
      customer_id: user.id,
      contact_email: email,
      category,
      order_id: orderId,
      external_order_no: orderId ? null : trimmedOrderNo || null,
      subject,
      body,
    })
    .select('id, ticket_no')
    .single();

  if (error || !data?.id || !data?.ticket_no) {
    return {
      status: 'error',
      message: '문의를 접수하지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.',
    };
  }

  // 클레임 증빙 사진이 있으면 비공개 Storage 버킷에 올리고 inquiry_attachments 에 기록한다.
  if (files.length > 0) {
    const uploadedPaths: string[] = [];
    const attachmentRows: {
      inquiry_id: string;
      storage_path: string;
      file_name: string;
      mime_type: InquiryAttachmentMime;
      size_bytes: number;
    }[] = [];

    for (const file of files) {
      const mime = file.type as InquiryAttachmentMime;
      const ext = extensionForAttachmentMime(mime);
      const storagePath = `${user.id}/${data.id}/${randomUUID()}.${ext}`;
      const bytes = new Uint8Array(await file.arrayBuffer());

      const { error: uploadError } = await supabase.storage
        .from(INQUIRY_ATTACHMENT_BUCKET)
        .upload(storagePath, bytes, {
          contentType: mime,
          upsert: false,
        });

      if (uploadError) {
        if (uploadedPaths.length > 0) {
          await supabase.storage.from(INQUIRY_ATTACHMENT_BUCKET).remove(uploadedPaths);
        }
        return {
          status: 'error',
          message: `문의(${data.ticket_no})는 정상 접수되었으나 사진 첨부에 실패했습니다. 문의 상세 화면에서 추가로 안내해 주시기 바랍니다.`,
        };
      }

      uploadedPaths.push(storagePath);
      attachmentRows.push({
        inquiry_id: data.id,
        storage_path: storagePath,
        file_name: file.name.slice(0, 200) || `attachment.${ext}`,
        mime_type: mime,
        size_bytes: file.size,
      });
    }

    const { error: metaError } = await supabase
      .from('inquiry_attachments')
      .insert(attachmentRows);

    if (metaError) {
      await supabase.storage.from(INQUIRY_ATTACHMENT_BUCKET).remove(uploadedPaths);
      return {
        status: 'error',
        message: `문의(${data.ticket_no})는 접수되었으나 첨부 기록 저장에 실패했습니다.`,
      };
    }
  }

  return { status: 'ok', ticketNo: data.ticket_no };
}
