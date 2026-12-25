import { NextResponse } from 'next/server';
import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { pricedCatalog } from '@/lib/store-catalog.server';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import {
  DEFAULT_KAKAO_BOT_ID,
  handleKakaoSkill,
  isAllowedKakaoBot,
  type KakaoSkillRequest,
} from '@/lib/cs-agent/kakao-webhook';

/**
 * 카카오톡 채널(카카오 i 오픈빌더) AI 챗봇 스킬 엔드포인트 (`POST /api/cs-kakao`).
 *
 * 카카오 i 오픈빌더 > 스킬 > URL 에 `https://<도메인>/api/cs-kakao` 을 등록하고,
 * 폴백 블록(Fallback Block) 및 웰컴 블록에 이 스킬을 연결하면
 * 별도 홈서버 없이 웹사이트와 함께 24시간 실시간 사이즈·재고·배송·반품 상담이 동작합니다.
 *
 * 선택적으로 `KAKAO_SKILL_SECRET` 환경변수를 설정하면 `?secret=<값>` 또는
 * `x-kakao-skill-secret` 헤더로 호출 출처를 검증합니다.
 */
export const dynamic = 'force-dynamic';

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'ricky-kakao-openbuilder-skill',
      version: '2.0',
      botIdConfigured: Boolean(process.env.KAKAO_BOT_ID || DEFAULT_KAKAO_BOT_ID),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
}

export async function POST(req: Request) {
  const requiredSecret = process.env.KAKAO_SKILL_SECRET;
  if (requiredSecret) {
    const url = new URL(req.url);
    const provided = url.searchParams.get('secret') ?? req.headers.get('x-kakao-skill-secret');
    if (provided !== requiredSecret) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
  }

  let body: KakaoSkillRequest;
  try {
    body = (await req.json()) as KakaoSkillRequest;
  } catch {
    return NextResponse.json(
      {
        version: '2.0',
        template: {
          outputs: [
            {
              simpleText: {
                text: '요청을 확인하지 못했습니다. 잠시 후 다시 말씀해 주시기 바랍니다.',
              },
            },
          ],
        },
      },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
  }

  if (!isAllowedKakaoBot(body)) {
    console.warn('[api/cs-kakao] rejected bot.id:', body.bot?.id ?? '(missing)');
    return NextResponse.json({ ok: false, error: 'Forbidden bot' }, { status: 403 });
  }

  const startedAt = Date.now();
  try {
    // 카카오 5초 제한 엄수: 5분 캐시 만료·콜드스타트 시 전체 store_variants 조회가 길어져
    // 타임아웃으로 응답이 버려지지 않도록 최대 900ms만 대기하고 초과 시 즉시 인메모리 카탈로그로 폴백
    const [rate, products] = await Promise.all([
      withTimeout(
        loadCustomsRate().then((r) => r.rate),
        700,
        CUSTOMS_USD_KRW,
      ),
      withTimeout(pricedCatalog(), 900, undefined),
    ]);
    const { response } = await handleKakaoSkill(body, { usdKrwRate: rate, products, startedAt });
    return NextResponse.json(response, {
      status: 200,
      headers: { 'cache-control': 'no-store' },
    });
  } catch (err) {
    console.error('[api/cs-kakao] skill error:', err instanceof Error ? err.message : 'unknown');
    // 카카오 오픈빌더는 HTTP 200 + 안내 문구를 내려야 시스템 오류 팝업을 피할 수 있다
    return NextResponse.json(
      {
        version: '2.0',
        template: {
          outputs: [
            {
              simpleText: {
                text: '상담 응답을 준비하는 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주시기 바랍니다.',
              },
            },
          ],
        },
      },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
  }
}
