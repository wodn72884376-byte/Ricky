import 'server-only';

import { publicEnv } from '@/lib/env';
import { formatKrw } from '@/lib/money';
import { FONT, INK, MUTED, ctaButton, esc, layout } from './layout';
import { sendEmail } from './send';

/**
 * 운영자에게 가는 결제 알림 (2026-12-23). 새 결제와, 돈은 움직였는데 주문에 반영하지 못한 건.
 *
 * 받는 주소는 서버 환경변수 `OPS_ALERT_EMAIL` 이다. 없으면 보내지 않는다 — 대시보드에는 그대로 뜬다.
 * **고객 정보를 싣지 않는다.** 주문번호·금액·관리자 화면 링크뿐이다. 실패해도 결제 반영에 영향이 없다.
 */
export async function sendOpsAlert(a: { title: string; lines: string[]; path: string; test?: boolean }): Promise<void> {
  const to = process.env.OPS_ALERT_EMAIL?.trim();
  if (!to) return;
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const title = a.test ? `[테스트] ${a.title}` : a.title;
  const url = `${site}${a.path}`;
  const body = `
    <tr><td style="padding:40px 32px 12px 32px;">
      <h1 style="margin:0;font-family:${FONT};font-size:22px;line-height:30px;font-weight:600;color:${INK};">${esc(title)}</h1>
    </td></tr>
    <tr><td style="padding:0 32px 28px 32px;">
      ${a.lines.map((l) => `<p style="margin:0 0 4px 0;font-family:${FONT};font-size:15px;line-height:24px;color:${MUTED};">${esc(l)}</p>`).join('')}
    </td></tr>
    <tr><td style="padding:0 32px 48px 32px;">${ctaButton(url, '관리자 화면 열기')}</td></tr>`;
  await sendEmail(
    to,
    {
      subject: `RICKY 운영 · ${title}`,
      html: layout({ site, preheader: a.lines[0] ?? title, body, legal: '운영자에게만 가는 알림입니다.' }),
      text: [title, '', ...a.lines, '', url].join('\n'),
    },
    'ops_alert',
  );
}

/** Stripe 금액 표시. KRW 는 원 단위 정수, 나머지는 최소 단위 그대로 통화와 함께 적는다 */
export function alertAmount(amount: number | null, currency: string | null): string {
  if (amount === null) return '금액 미상';
  return currency?.toLowerCase() === 'krw' ? formatKrw(amount) : `${(currency ?? '').toUpperCase()} ${amount} (최소 단위)`;
}
