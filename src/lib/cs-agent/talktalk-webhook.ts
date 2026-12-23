import { allProducts, findProduct } from '@/lib/catalog';
import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { hasSupabaseEnv } from '@/lib/env';
import { siteUrl } from '@/lib/site';
import type { Json } from '@/lib/supabase/types';
import { CsAgentCore, type PendingFollowUp, type SessionState } from './agent-core';
import { enhanceWithGemini, type ChatHistoryTurn, type GeminiHybridOptions } from './llm-responder';
import { analyzeInbound } from './policy-guard';
import { parseBodyMetrics, type ParsedBodyMetrics, type ProductFitProfile, type StockStatus } from './sizing-engine';
import { loadLiveProductContext, type LiveContextLoader } from './web-chat';

/**
 * 네이버 톡톡 챗봇 API 서버리스 웹훅 핸들러 (`/api/cs-talktalk`).
 *
 * - 별도 홈서버 데몬 없이 Next.js 웹사이트 배포 하나만으로 24시간 동작합니다.
 * - `open`(스마트스토어 상품 유입) · `send`(고객 메시지 응답) · `echo`(대표님 직접 답장 시 6시간 봇 정지) 지원.
 * - `SUPABASE_SERVICE_ROLE_KEY`가 있으면 `cs_sessions`와 `cs_naver_product_map`을 DB에 영속화하고,
 *   없으면 인메모리 맵으로 폴백합니다.
 * - `NAVER_TALKTALK_SEND_TOKEN`이 없으면 실제 외부 발송 대신 드라이런 모드로 응답을 반환합니다.
 */

export type TalkTalkWebhookPayload = {
  event?: string;
  user?: string;
  textContent?: { text?: string };
  options?: {
    inflow?: string;
    product?: { no?: string | number };
  };
};

export type TalkTalkWebhookOutcome = {
  ok: true;
  event: string;
  mode: 'live' | 'dry_run';
  skipped?: string;
  sent: string[];
  boundProductSlug?: string;
};

type StoredTalkTalkSession = SessionState & {
  recentHistory?: ChatHistoryTurn[];
};

const BOT_PAUSE_DURATION_MS = 6 * 60 * 60 * 1000;
const memorySessions = new Map<string, StoredTalkTalkSession>();

function hasServiceRoleEnv(): boolean {
  return hasSupabaseEnv() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function getAdminClient() {
  const { createAdminClient } = await import('@/lib/supabase/admin');
  return createAdminClient();
}

/**
 * 카탈로그의 스마트스토어 URL(`/products/<상품번호>`)에서 네이버 상품번호 매핑을 자동 추출합니다.
 * DB `cs_naver_product_map` 등록 전에도 스마트스토어 연동 상품이 바로 식별됩니다.
 */
export function buildCatalogNaverMap(): Map<string, { slug: string; colorKo?: string }> {
  const map = new Map<string, { slug: string; colorKo?: string }>();
  for (const product of allProducts()) {
    const prodMatch = product.smartstoreUrl?.match(/\/products\/(\d+)/);
    if (prodMatch?.[1]) {
      map.set(prodMatch[1], { slug: product.slug });
    }
    for (const v of product.variants) {
      const varMatch = v.smartstoreUrl?.match(/\/products\/(\d+)/);
      if (varMatch?.[1]) {
        map.set(varMatch[1], { slug: product.slug, colorKo: v.colorKo });
      }
    }
  }
  return map;
}

async function resolveNaverProductMapping(
  naverProductNo: string,
): Promise<{ slug: string; colorKo?: string } | undefined> {
  const catalogMap = buildCatalogNaverMap();
  const fromCatalog = catalogMap.get(naverProductNo);

  if (!hasServiceRoleEnv()) return fromCatalog;

  try {
    const db = await getAdminClient();
    const { data } = await db
      .from('cs_naver_product_map')
      .select('color_ko, products!inner(slug)')
      .eq('channel_product_no', naverProductNo)
      .maybeSingle();

    const joined = data?.products as { slug?: string } | { slug?: string }[] | null | undefined;
    const slug = Array.isArray(joined) ? joined[0]?.slug : joined?.slug;
    if (slug) {
      return { slug, colorKo: data?.color_ko ?? undefined };
    }
  } catch {
    // 테이블 미적용 또는 조회 오류 시 카탈로그 매핑 사용
  }
  return fromCatalog;
}

async function loadTalkTalkSession(userId: string): Promise<StoredTalkTalkSession | undefined> {
  if (!hasServiceRoleEnv()) {
    return memorySessions.get(userId);
  }
  try {
    const db = await getAdminClient();
    const { data } = await db
      .from('cs_sessions')
      .select('current_color_ko, pending_follow_up, bot_paused_until, pause_reason, customer_profile')
      .eq('channel', 'naver_talktalk')
      .eq('external_user_id', userId)
      .maybeSingle();

    if (!data) return memorySessions.get(userId);

    const ctx = (data.customer_profile ?? {}) as {
      currentProductSlug?: string;
      turnCount?: number;
      rememberedMetrics?: ParsedBodyMetrics;
      recentHistory?: ChatHistoryTurn[];
    };

    return {
      channel: 'naver_talktalk',
      userId,
      turnCount: typeof ctx.turnCount === 'number' ? ctx.turnCount : 0,
      currentProductSlug: ctx.currentProductSlug ?? undefined,
      currentColorKo: data.current_color_ko ?? undefined,
      pendingFollowUp: (data.pending_follow_up as PendingFollowUp) ?? null,
      rememberedMetrics: {
        ...(ctx.rememberedMetrics ?? {}),
        askedSizes: Array.isArray(ctx.rememberedMetrics?.askedSizes) ? ctx.rememberedMetrics.askedSizes : [],
        bodyNotes: Array.isArray(ctx.rememberedMetrics?.bodyNotes) ? ctx.rememberedMetrics.bodyNotes : [],
      },
      botPausedUntilMs: data.bot_paused_until ? Date.parse(data.bot_paused_until) : undefined,
      pauseReason: data.pause_reason ?? undefined,
      recentHistory: Array.isArray(ctx.recentHistory) ? ctx.recentHistory.slice(-6) : [],
    };
  } catch {
    return memorySessions.get(userId);
  }
}

async function saveTalkTalkSession(state: StoredTalkTalkSession): Promise<void> {
  memorySessions.set(state.userId, state);
  if (!hasServiceRoleEnv()) return;

  try {
    const db = await getAdminClient();
    const profileJson: Json = {
      currentProductSlug: state.currentProductSlug ?? null,
      turnCount: state.turnCount,
      rememberedMetrics: state.rememberedMetrics as unknown as Json,
      recentHistory: (state.recentHistory ?? []).slice(-6) as unknown as Json,
    };

    await db.from('cs_sessions').upsert(
      {
        channel: 'naver_talktalk',
        external_user_id: state.userId,
        current_color_ko: state.currentColorKo ?? null,
        pending_follow_up: state.pendingFollowUp,
        bot_paused_until: state.botPausedUntilMs ? new Date(state.botPausedUntilMs).toISOString() : null,
        pause_reason: state.pauseReason ?? null,
        customer_profile: profileJson,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'channel,external_user_id' },
    );
  } catch {
    // DB 쓰기 실패 시 인메모리 세션은 이미 갱신됨
  }
}

async function sendTalkTalkApi(userId: string, text: string, sendToken: string): Promise<void> {
  const res = await fetch('https://gw.talk.naver.com/chatbot/v1/event', {
    method: 'POST',
    headers: {
      Authorization: sendToken,
      'Content-Type': 'application/json;charset=UTF-8',
    },
    body: JSON.stringify({
      event: 'send',
      user: userId,
      textContent: { text },
    }),
  });
  if (!res.ok) {
    throw new Error(`Naver TalkTalk Send API error: HTTP ${res.status}`);
  }
}

async function notifyOperatorTelegram(message: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message }),
    });
  } catch {
    // 알림 실패가 고객 응답을 막지 않도록 무시
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function handleTalkTalkWebhook(
  payload: TalkTalkWebhookPayload,
  options: {
    sendToken?: string;
    loadProductContext?: LiveContextLoader;
    sendReply?: (userId: string, text: string) => Promise<void>;
    onAlert?: (text: string) => Promise<void> | void;
    bubbleGapMs?: number;
    usdKrwRate?: number;
    gemini?: GeminiHybridOptions;
  } = {},
): Promise<TalkTalkWebhookOutcome> {
  const event = String(payload.event ?? '');
  const userId = String(payload.user ?? '').trim();
  const sendToken = options.sendToken ?? process.env.NAVER_TALKTALK_SEND_TOKEN;
  const mode: 'live' | 'dry_run' = sendToken || options.sendReply ? 'live' : 'dry_run';

  if (!userId) {
    return { ok: true, event, mode, skipped: 'missing_user', sent: [] };
  }

  const existing = (await loadTalkTalkSession(userId)) ?? {
    channel: 'naver_talktalk' as const,
    userId,
    turnCount: 0,
    pendingFollowUp: null,
    rememberedMetrics: { askedSizes: [], bodyNotes: [] },
  };

  // 1. open: 스마트스토어 상품 상세에서 톡톡 유입 → 상품 자동 바인딩
  if (event === 'open') {
    const productNo = payload.options?.product?.no ? String(payload.options.product.no) : undefined;
    if (payload.options?.inflow === 'product' && productNo) {
      const mapped = await resolveNaverProductMapping(productNo);
      if (mapped) {
        existing.currentProductSlug = mapped.slug;
        existing.currentColorKo = mapped.colorKo;
        await saveTalkTalkSession(existing);
        return { ok: true, event, mode, sent: [], boundProductSlug: mapped.slug };
      }
    }
    return { ok: true, event, mode, sent: [] };
  }

  // 2. echo: 대표님이 톡톡 파트너센터에서 직접 답장 → 즉시 6시간 봇 자동 정지
  if (event === 'echo') {
    existing.botPausedUntilMs = Date.now() + BOT_PAUSE_DURATION_MS;
    existing.pauseReason = '톡톡 파트너센터 상담원 직접 개입(echo)';
    await saveTalkTalkSession(existing);
    return { ok: true, event, mode, skipped: 'human_takeover', sent: [] };
  }

  // 3. send: 고객 메시지 수신
  if (event !== 'send') {
    return { ok: true, event, mode, skipped: 'unsupported_event', sent: [] };
  }

  if (existing.botPausedUntilMs && Date.now() < existing.botPausedUntilMs) {
    return { ok: true, event, mode, skipped: 'bot_paused', sent: [] };
  }

  const text = payload.textContent?.text?.trim() ?? '';
  if (!text) {
    return { ok: true, event, mode, skipped: 'empty_text', sent: [] };
  }

  const stockBySlug = new Map<string, StockStatus[]>();
  const fitProfiles = new Map<string, ProductFitProfile>();
  const naverMap = buildCatalogNaverMap();

  const agent = new CsAgentCore({
    naverProductMap: naverMap,
    fitProfiles,
    stockProvider: (product) => stockBySlug.get(product.slug) ?? [],
    orderCache: [],
    usdKrwRate: options.usdKrwRate ?? CUSTOMS_USD_KRW,
    siteBaseUrl: siteUrl(),
    timeScale: 0.001,
    onOperatorAlert: (alert) => {
      const msg = `[스마일리키 ${alert.priority === 'urgent' ? '긴급 클레임' : '상담원 확인'}] ${alert.reason}\n채널: 네이버 톡톡 / 고객: ${alert.userId}\n내용: ${alert.sanitizedMessage}`;
      if (options.onAlert) {
        void options.onAlert(msg);
      } else {
        void notifyOperatorTelegram(msg);
      }
    },
  });

  agent.hydrateSession(existing);

  // 대상 상품 선식별 → 해당 1건의 실시간 재고만 DB 조회
  const parsed = parseBodyMetrics(text);
  const resolved = agent.resolveProduct(
    text,
    undefined,
    existing.currentProductSlug,
    parsed.genderHint ?? existing.rememberedMetrics.genderHint,
  );
  if (resolved.product) {
    const loader = options.loadProductContext ?? loadLiveProductContext;
    const live = await loader(resolved.product);
    stockBySlug.set(resolved.product.slug, live.stockList);
    if (live.fitProfile) {
      fitProfiles.set(resolved.product.slug, live.fitProfile);
    }
  }

  const turnCountBefore = existing.turnCount;
  const baseResult = agent.handleMessage({
    channel: 'naver_talktalk',
    userId,
    text,
  });

  const resolvedProductObj = baseResult.resolvedProductSlug
    ? findProduct(baseResult.resolvedProductSlug)
    : resolved.product;

  const enhanced = await enhanceWithGemini(
    {
      channel: 'naver_talktalk',
      userMessage: text,
      baseResult,
      turnCountBefore,
      product: resolvedProductObj,
      colorKo: existing.currentColorKo,
      stockList: resolvedProductObj ? stockBySlug.get(resolvedProductObj.slug) : undefined,
      rememberedMetrics: agent.exportSession('naver_talktalk', userId)?.rememberedMetrics,
      history: existing.recentHistory,
      usdKrwRate: options.usdKrwRate ?? CUSTOMS_USD_KRW,
    },
    {
      timeoutMs: 5000,
      ...options.gemini,
    },
  );
  const result = enhanced.result;

  const updated = agent.exportSession('naver_talktalk', userId);
  if (updated) {
    const sanitizedUserMsg = analyzeInbound(text).sanitizedText.slice(0, 350);
    const nextHistory: ChatHistoryTurn[] = [
      ...(existing.recentHistory ?? []),
      { role: 'user' as const, text: sanitizedUserMsg },
      { role: 'assistant' as const, text: result.fullText.slice(0, 350) },
    ].slice(-6);
    await saveTalkTalkSession({ ...updated, recentHistory: nextHistory });
  }

  if (result.action === 'paused_skip') {
    return { ok: true, event, mode, skipped: 'bot_paused', sent: [] };
  }

  const sent: string[] = [];
  const gapMs = options.bubbleGapMs ?? 350;
  for (let i = 0; i < result.bubbles.length; i++) {
    const bubble = result.bubbles[i]!;
    if (i > 0 && gapMs > 0) {
      await sleep(gapMs);
    }
    if (options.sendReply) {
      await options.sendReply(userId, bubble.text);
    } else if (sendToken) {
      await sendTalkTalkApi(userId, bubble.text, sendToken);
    }
    sent.push(bubble.text);
  }

  return {
    ok: true,
    event,
    mode,
    sent,
    boundProductSlug: result.resolvedProductSlug,
  };
}
