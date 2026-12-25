import { NextResponse } from 'next/server';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import { pricedCatalog } from '@/lib/store-catalog.server';
import { deriveTalkTalkInternalSecret, flushTalkTalkBuffer } from '@/lib/cs-agent/talktalk-webhook';

/**
 * 네이버 톡톡 지연 발송 플러시 엔드포인트 (`POST /api/cs-talktalk/flush`).
 *
 * Netlify Pro Background Function(`talktalk-debounce-background`)이 12초~최대 60초 대기 후
 * 호출하며, 그 사이 추가 메시지가 없으면 버퍼에 쌓인 고객 메시지를 하나로 합쳐
 * 네이버 톡톡 Send API로 딱 한 번 응답을 발송합니다.
 */
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const sendToken = process.env.NAVER_TALKTALK_SEND_TOKEN;
  const expectedSecret = sendToken ? deriveTalkTalkInternalSecret(sendToken) : '';
  const providedSecret = req.headers.get('x-talktalk-internal') ?? '';

  if (!expectedSecret || providedSecret !== expectedSecret) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  let body: { userId?: string; token?: string };
  try {
    body = (await req.json()) as { userId?: string; token?: string };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const userId = String(body.userId ?? '').trim();
  const token = String(body.token ?? '').trim();
  if (!userId || !token) {
    return NextResponse.json({ ok: false, error: 'Missing userId or token' }, { status: 400 });
  }

  try {
    const [{ rate }, products] = await Promise.all([loadCustomsRate(), pricedCatalog()]);
    const outcome = await flushTalkTalkBuffer(userId, token, {
      usdKrwRate: rate,
      products,
    });
    return NextResponse.json({ ok: true, ...outcome }, { status: 200, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    console.error('[api/cs-talktalk/flush] error:', err instanceof Error ? err.message : 'unknown');
    return NextResponse.json({ ok: false, error: 'Internal error' }, { status: 500 });
  }
}
