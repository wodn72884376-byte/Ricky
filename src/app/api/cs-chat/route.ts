import { NextResponse } from 'next/server';
import { pricedCatalog } from '@/lib/store-catalog.server';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import { handleWebChatRequest, webChatRequestSchema } from '@/lib/cs-agent/web-chat';

/**
 * 자사 웹사이트 PDP·고객센터 AI 사이즈·재고 상담 API.
 *
 * - 실시간 재고는 요청 시점에 `store_variants` 뷰에서만 읽는다 (`force-dynamic`).
 * - 간단한 IP 단위 슬라이딩 윈도우 레이트 리밋(분당 30회)으로 과도한 호출을 방지한다.
 * - 원가·마진·PCCC 원문은 응답에 포함되지 않는다.
 */
export const dynamic = 'force-dynamic';

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(ip: string, now = Date.now()): boolean {
  const prev = rateBuckets.get(ip) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 2000) {
    for (const [key, list] of rateBuckets) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        rateBuckets.delete(key);
      }
    }
  }
  return false;
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim() || 'unknown';
  return req.headers.get('x-real-ip') ?? 'unknown';
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { ok: false, error: '요청이 잠시 몰렸습니다. 1분 뒤 다시 시도해 주십시오.' },
      { status: 429, headers: { 'cache-control': 'no-store' } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: '요청 형식을 확인하지 못했습니다. 다시 시도해 주십시오.' },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  const parsed = webChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? '입력 내용을 확인해 주십시오.';
    return NextResponse.json(
      { ok: false, error: firstMsg },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  try {
    const response = await handleWebChatRequest(parsed.data, { usdKrwRate: (await loadCustomsRate()).rate, products: await pricedCatalog() });
    return NextResponse.json(response, {
      status: 200,
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: '상담 응답을 준비하는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주십시오.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
