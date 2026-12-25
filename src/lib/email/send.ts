import 'server-only';

import type { EmailContent } from './templates';

/**
 * Resend 로 메일 한 통을 보낸다 (2026-12-20 운영자 결정).
 *
 * SDK 없이 HTTP 한 번이다 — 의존성을 늘릴 이유가 없다.
 * 키가 없으면 **보내지 않고 false** 를 돌려준다. 메일이 안 나간다고 가입·결제가 실패하면 안 된다.
 *
 * 로그에 받는 사람 주소와 본문을 남기지 않는다 (인보이스에 주소·마스킹된 통관부호가 있다).
 */
export function hasEmailEnv(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.startsWith('re_'));
}

export async function sendEmail(to: string, content: EmailContent, tag: string, idempotencyKey?: string): Promise<boolean> {
  if (!hasEmailEnv()) {
    console.warn(`[email] RESEND_API_KEY 없음 — ${tag} 메일을 보내지 않았다`);
    return false;
  }
  const from = process.env.EMAIL_FROM || 'RICKY <noreply@rickyca.com>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        // 같은 키로 다시 부르면 Resend 가 24시간 동안 한 통만 보낸다
        ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }),
      },
      body: JSON.stringify({ from, to: [to], subject: content.subject, html: content.html, text: content.text, tags: [{ name: 'type', value: tag }] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error(`[email] ${tag} 발송 실패`, res.status);
      return false;
    }
    return true;
  } catch (e) {
    console.error(`[email] ${tag} 발송 오류`, e instanceof Error ? e.name : 'unknown');
    return false;
  }
}
