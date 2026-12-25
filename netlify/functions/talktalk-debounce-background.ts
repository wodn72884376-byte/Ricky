import { createHash } from 'node:crypto';

/**
 * Netlify Pro Background Function — 네이버 톡톡 연속 메시지 디바운싱 워커.
 *
 * - 파일명이 `-background.ts`로 끝나므로 Netlify가 호출 즉시 `HTTP 202 Accepted`를 반환하고
 *   백그라운드에서 최대 15분까지 실행합니다.
 * - 고객이 12초~최대 60초 안에 추가 메시지를 보내면 새 워커가 새 token으로 기동되고,
 *   이전 워커는 `/api/cs-talktalk/flush`에서 `superseded`를 받아 중복 발송 없이 종료됩니다.
 * - 외부 npm 의존성 없이 Node 기본 API만 사용해 Netlify esbuild 번들링을 항상 안정적으로 유지합니다.
 */

function deriveInternalSecret(sendToken: string): string {
  return createHash('sha256').update(`ricky-tt-debounce:${sendToken}`).digest('hex');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const sendToken = process.env.NAVER_TALKTALK_SEND_TOKEN;
  if (!sendToken) {
    return new Response('Missing send token', { status: 500 });
  }

  const expectedSecret = deriveInternalSecret(sendToken);
  const providedSecret = req.headers.get('x-talktalk-internal') ?? '';
  if (providedSecret !== expectedSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  let payload: { userId?: string; token?: string; initialWaitMs?: number; origin?: string };
  try {
    payload = (await req.json()) as typeof payload;
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  const userId = String(payload.userId ?? '').trim();
  const token = String(payload.token ?? '').trim();
  if (!userId || !token) {
    return new Response('Missing userId or token', { status: 400 });
  }

  const siteOrigin = (
    payload.origin ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.URL ||
    'https://rickyca.com'
  ).replace(/\/+$/, '');

  const flushUrl = `${siteOrigin}/api/cs-talktalk/flush`;
  const startedAt = Date.now();
  const MAX_RUNTIME_MS = 75_000;

  // 첫 대기: 최소 2초 ~ 최대 15초 단위로 깨어나 superseded 여부를 빠르게 확인한다
  let nextSleepMs = Math.max(1_000, Math.min(15_000, Number(payload.initialWaitMs) || 12_000));

  for (let step = 0; step < 10; step++) {
    if (Date.now() - startedAt > MAX_RUNTIME_MS) break;
    await sleep(nextSleepMs);

    try {
      const res = await fetch(flushUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-talktalk-internal': expectedSecret,
        },
        body: JSON.stringify({ userId, token }),
      });

      if (!res.ok) {
        console.error('[talktalk-debounce-background] flush HTTP error:', res.status);
        break;
      }

      const data = (await res.json()) as { status?: string; waitMs?: number };
      if (data.status === 'wait' && typeof data.waitMs === 'number' && data.waitMs > 0) {
        // 15초 단위로 끊어 대기하면 새 메시지가 왔을 때 이전 워커가 빠르게 정리된다
        nextSleepMs = Math.max(1_000, Math.min(15_000, data.waitMs + 150));
        continue;
      }

      // 'flushed' | 'superseded' | 'paused' | 'empty'
      break;
    } catch (err) {
      console.error('[talktalk-debounce-background] fetch failed:', err instanceof Error ? err.message : 'unknown');
      break;
    }
  }

  return new Response('OK', { status: 200 });
}
