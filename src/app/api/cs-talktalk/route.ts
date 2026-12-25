import { NextResponse } from 'next/server';
import { hasSupabaseEnv } from '@/lib/env';
import { pricedCatalog } from '@/lib/store-catalog.server';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import {
  deriveTalkTalkInternalSecret,
  enqueueTalkTalkMessage,
  handleTalkTalkWebhook,
  type TalkTalkWebhookPayload,
} from '@/lib/cs-agent/talktalk-webhook';

/**
 * 네이버 톡톡 챗봇 API 웹훅 엔드포인트 (`POST /api/cs-talktalk`).
 *
 * - Netlify Pro 환경(Supabase + `NAVER_TALKTALK_SEND_TOKEN` 활성)에서는 연속 메시지를
 *   버퍼에 쌓고 `talktalk-debounce-background` Background Function을 깨워
 *   12초(말을 이어가는 중인 문맥은 최대 60초) 대기 후 하나로 합쳐 발송합니다.
 * - Background Function 호출이 불가능한 로컬 환경이나 긴급 클레임·확인 응답은 즉시 응답합니다.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'ricky-naver-talktalk-webhook',
      mode: process.env.NAVER_TALKTALK_SEND_TOKEN ? 'live' : 'dry_run',
      debounce:
        process.env.NAVER_TALKTALK_DEBOUNCE_ENABLED !== 'false' &&
        Boolean(process.env.NAVER_TALKTALK_SEND_TOKEN && hasSupabaseEnv() && process.env.SUPABASE_SERVICE_ROLE_KEY),
    },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
}

async function triggerTalkTalkBackgroundWorker(params: {
  origin: string;
  sendToken: string;
  userId: string;
  token: string;
  initialWaitMs: number;
}): Promise<boolean> {
  try {
    const res = await fetch(`${params.origin}/.netlify/functions/talktalk-debounce-background`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-talktalk-internal': deriveTalkTalkInternalSecret(params.sendToken),
      },
      body: JSON.stringify({
        userId: params.userId,
        token: params.token,
        initialWaitMs: params.initialWaitMs,
        origin: params.origin,
      }),
      signal: AbortSignal.timeout(2000),
    });
    return res.status === 202 || res.ok;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const requiredSecret = process.env.NAVER_TALKTALK_WEBHOOK_SECRET;
  if (requiredSecret) {
    const url = new URL(req.url);
    const provided = url.searchParams.get('secret') ?? req.headers.get('x-talktalk-secret');
    if (provided !== requiredSecret) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
  }

  let body: TalkTalkWebhookPayload;
  try {
    body = (await req.json()) as TalkTalkWebhookPayload;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const startedAt = Date.now();
  const sendToken = process.env.NAVER_TALKTALK_SEND_TOKEN;
  const canUseDebounce =
    process.env.NAVER_TALKTALK_DEBOUNCE_ENABLED !== 'false' &&
    Boolean(sendToken && hasSupabaseEnv() && process.env.SUPABASE_SERVICE_ROLE_KEY);

  try {
    if (canUseDebounce && sendToken) {
      const enqueued = await enqueueTalkTalkMessage(body);
      if (enqueued.action === 'handled') {
        return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
      }
      if (enqueued.action === 'enqueued') {
        const origin = (process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || new URL(req.url).origin).replace(
          /\/+$/,
          '',
        );
        const triggered = await triggerTalkTalkBackgroundWorker({
          origin,
          sendToken,
          userId: enqueued.userId,
          token: enqueued.token,
          initialWaitMs: enqueued.delayMs,
        });
        if (triggered) {
          return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
        }
        // Background Function 호출 실패 시(로컬 개발 등) 무응답을 막기 위해 즉시 응답으로 폴백
      } else if (enqueued.action === 'immediate') {
        const [{ rate }, products] = await Promise.all([loadCustomsRate(), pricedCatalog()]);
        await handleTalkTalkWebhook(
          { ...body, textContent: { ...body.textContent, text: enqueued.text } },
          { usdKrwRate: rate, products, startedAt },
        );
        return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
      }
    }

    const [{ rate }, products] = await Promise.all([loadCustomsRate(), pricedCatalog()]);
    await handleTalkTalkWebhook(body, { usdKrwRate: rate, products, startedAt });
    // 본문을 비운다. 네이버는 응답 JSON 을 고객에게 보낼 답장으로 읽는다 — 답은 보내기 API 로 이미 보냈다
    return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    console.error('[api/cs-talktalk] webhook error:', err instanceof Error ? err.message : 'unknown');
    // 200 이 아니면 네이버 쪽 기록에 실패로 남는다
    return NextResponse.json(
      { ok: false, error: 'Internal error' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
