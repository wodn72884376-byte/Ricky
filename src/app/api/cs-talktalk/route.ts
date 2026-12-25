import { NextResponse } from 'next/server';
import { pricedCatalog } from '@/lib/store-catalog.server';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import { handleTalkTalkWebhook, type TalkTalkWebhookPayload } from '@/lib/cs-agent/talktalk-webhook';

/**
 * 네이버 톡톡 챗봇 API 웹훅 엔드포인트 (`POST /api/cs-talktalk`).
 *
 * 네이버 톡톡 파트너센터 > 개발자 도구 > 챗봇 API 설정의 Webhook URL에
 * `https://<도메인>/api/cs-talktalk` 을 등록하면 별도 홈서버 없이 웹사이트와 함께 24시간 동작합니다.
 * 선택적으로 `NAVER_TALKTALK_WEBHOOK_SECRET`을 설정한 경우 `?secret=<값>` 쿼리로 검증합니다.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'ricky-naver-talktalk-webhook',
      mode: process.env.NAVER_TALKTALK_SEND_TOKEN ? 'live' : 'dry_run',
    },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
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
  try {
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
