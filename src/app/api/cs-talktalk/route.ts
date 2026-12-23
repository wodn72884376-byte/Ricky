import { NextResponse } from 'next/server';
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

  try {
    const outcome = await handleTalkTalkWebhook(body, { usdKrwRate: (await loadCustomsRate()).rate });
    return NextResponse.json(outcome, {
      status: 200,
      headers: { 'cache-control': 'no-store' },
    });
  } catch (err) {
    console.error('[api/cs-talktalk] webhook error:', err instanceof Error ? err.message : 'unknown');
    // 네이버 톡톡은 5xx 시 반복 재시도를 보내므로 장애 로그만 남기고 200으로 흡수할지 여부는 이벤트 성격에 따름
    return NextResponse.json(
      { ok: false, error: 'Internal error' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
