import { createHash, randomUUID } from 'node:crypto';
import { allProducts, type StoreProduct } from '@/lib/catalog';
import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { hasSupabaseEnv } from '@/lib/env';
import { siteUrl } from '@/lib/site';
import type { Json } from '@/lib/supabase/types';
import { CsAgentCore, type PendingFollowUp, type PendingTypoConfirmation, type SessionState } from './agent-core';
import { enhanceWithGemini, type ChatHistoryTurn, type GeminiHybridOptions } from './llm-responder';
import { analyzeInbound } from './policy-guard';
import { parseBodyMetrics, type ParsedBodyMetrics, type ProductFitProfile, type StockStatus } from './sizing-engine';
import { classifyConfirmationReply } from './typo-matcher';
import { computeDebouncePlan } from './utterance-debounce';
import { loadLiveProductContext, type LiveContextLoader } from './web-chat';

/**
 * 네이버 톡톡 챗봇 API 서버리스 웹훅 핸들러 (`/api/cs-talktalk`).
 *
 * - 별도 홈서버 데몬 없이 Next.js 웹사이트 배포 하나만으로 24시간 동작합니다.
 * - `open`(스마트스토어 상품 유입) · `send`(고객 메시지 응답) · `echo`(대표님 직접 답장 시 6시간 봇 정지) 지원.
 * - 규격: https://github.com/navertalk/chatbot-api (README · handover_v1). `echo` 는 봇이 보낸
 *   메시지에도 오므로 사람 답장과 구분한다(`isHumanEcho`). 네이버 읽기 제한은 5초다.
 * - `SUPABASE_SERVICE_ROLE_KEY`가 있으면 `cs_sessions`와 `cs_naver_product_map`을 DB에 영속화하고,
 *   없으면 인메모리 맵으로 폴백합니다.
 * - `NAVER_TALKTALK_SEND_TOKEN`이 없으면 실제 외부 발송 대신 드라이런 모드로 응답을 반환합니다.
 */

export type TalkTalkWebhookPayload = {
  event?: string;
  user?: string;
  /** `echo` 일 때 원래 이벤트 이름 (send · action …) */
  echoedEvent?: string;
  /** 핸드오버로 상담원이 대화를 맡고 있으면 true — 봇은 답하지 않는다 */
  standby?: boolean;
  textContent?: { text?: string; inputType?: string };
  options?: {
    inflow?: string;
    referer?: string;
    from?: string;
    product?: { no?: string | number; url?: string; mobileUrl?: string };
    /** 핸드오버를 켰을 때만 온다. 1 = 상담원, 그 밖의 값 = 챗봇 */
    sourceId?: number;
    managerNickname?: string;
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

export type PendingTalkTalkBuffer = {
  token: string;
  firstAtMs: number;
  lastAtMs: number;
  flushAfterMs: number;
  messages: string[];
};

type StoredTalkTalkSession = SessionState & {
  recentHistory?: ChatHistoryTurn[];
  /** 봇이 최근 보낸 말풍선. 되돌아온 echo 가 봇 것인지 가리는 데 쓴다 */
  recentBotTexts?: string[];
  /** 연속 입력(12초~최대 60초) 합치기용 대기 버퍼 */
  pendingTalkTalkBuffer?: PendingTalkTalkBuffer | null;
};

/**
 * Netlify Background Function ↔ `/api/cs-talktalk/flush` 내부 인증 토큰.
 * 별도 환경변수를 추가하지 않고 이미 설정된 `NAVER_TALKTALK_SEND_TOKEN`에서 결정론적으로 파생한다.
 */
export function deriveTalkTalkInternalSecret(sendToken: string): string {
  return createHash('sha256').update(`ricky-tt-debounce:${sendToken}`).digest('hex');
}

const KEEP_BOT_TEXTS = 12;
const echoKey = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * echo 가 상담원의 답장인가. 네이버는 봇이 보낸 메시지에도 echo 를 보낸다 —
 * 구분하지 않으면 봇이 한 번 답하고 스스로 6시간 멈춘다.
 */
export function isHumanEcho(payload: TalkTalkWebhookPayload, recentBotTexts: readonly string[]): boolean {
  // 입력 중 표시(action) 같은 것은 답장이 아니다
  if (payload.echoedEvent && payload.echoedEvent !== 'send') return false;
  const sourceId = payload.options?.sourceId;
  if (sourceId !== undefined) return sourceId === 1;
  if (payload.options?.managerNickname) return true;
  const text = payload.textContent?.text;
  return !(text && recentBotTexts.includes(echoKey(text)));
}

/**
 * 유입 상품번호. `open` 은 `referer`(상품 페이지)나 `from` 에, 상품 문의 메시지(`inputType: product`)는
 * `options.product.url` 의 `p=` 에 담겨 온다.
 */
export function inflowProductNo(options: TalkTalkWebhookPayload['options']): string | undefined {
  if (options?.product?.no) return String(options.product.no);
  for (const url of [options?.product?.url, options?.product?.mobileUrl, options?.referer]) {
    const m = url?.match(/\/products\/(\d+)/) ?? url?.match(/[?&]p=(\d+)/);
    if (m?.[1]) return m[1];
  }
  return options?.from && /^\d+$/.test(options.from) ? options.from : undefined;
}

const BOT_PAUSE_DURATION_MS = 6 * 60 * 60 * 1000;
const SESSION_CONTEXT_TTL_MS = 3 * 60 * 60 * 1000;
const AI_NOTICE_TALKTALK =
  'AI 비서 리키가 먼저 응대합니다.\n대부분의 문의에 바로 답변드릴 수 있으며, 상담원 연결을 원하시면 언제든 "상담원"이라고 입력해 주세요.\n다만 캐나다 현지와의 시차로 상담원 답변은 다소 늦어질 수 있습니다.';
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
      .select('current_color_ko, pending_follow_up, bot_paused_until, pause_reason, customer_profile, updated_at')
      .eq('channel', 'naver_talktalk')
      .eq('external_user_id', userId)
      .maybeSingle();

    if (!data) return memorySessions.get(userId);

    const botPausedUntilMs = data.bot_paused_until ? Date.parse(data.bot_paused_until) : undefined;
    const isPaused = Boolean(botPausedUntilMs && Date.now() < botPausedUntilMs);
    const updatedAtMs = data.updated_at ? Date.parse(data.updated_at) : 0;
    const isStaleContext = !isPaused && updatedAtMs > 0 && Date.now() - updatedAtMs > SESSION_CONTEXT_TTL_MS;

    const ctx = (data.customer_profile ?? {}) as {
      currentProductSlug?: string;
      turnCount?: number;
      topic?: string;
      pendingTypoConfirmation?: PendingTypoConfirmation | null;
      rememberedMetrics?: ParsedBodyMetrics;
      recentHistory?: ChatHistoryTurn[];
      recentBotTexts?: string[];
      pendingTalkTalkBuffer?: PendingTalkTalkBuffer | null;
    };

    if (isStaleContext) {
      return {
        channel: 'naver_talktalk',
        userId,
        turnCount: 0,
        pendingFollowUp: null,
        pendingTypoConfirmation: null,
        rememberedMetrics: { askedSizes: [], bodyNotes: [] },
        recentHistory: [],
        recentBotTexts: Array.isArray(ctx.recentBotTexts) ? ctx.recentBotTexts : [],
        pendingTalkTalkBuffer: null,
      };
    }

    return {
      channel: 'naver_talktalk',
      userId,
      turnCount: typeof ctx.turnCount === 'number' ? ctx.turnCount : 0,
      currentProductSlug: ctx.currentProductSlug ?? undefined,
      currentColorKo: data.current_color_ko ?? undefined,
      pendingFollowUp: (data.pending_follow_up as PendingFollowUp) ?? null,
      topic: ctx.topic === 'stock' ? 'stock' : undefined,
      pendingTypoConfirmation: ctx.pendingTypoConfirmation ?? null,
      rememberedMetrics: {
        ...(ctx.rememberedMetrics ?? {}),
        askedSizes: Array.isArray(ctx.rememberedMetrics?.askedSizes) ? ctx.rememberedMetrics.askedSizes : [],
        bodyNotes: Array.isArray(ctx.rememberedMetrics?.bodyNotes) ? ctx.rememberedMetrics.bodyNotes : [],
      },
      botPausedUntilMs,
      pauseReason: data.pause_reason ?? undefined,
      recentHistory: Array.isArray(ctx.recentHistory) ? ctx.recentHistory.slice(-6) : [],
      recentBotTexts: Array.isArray(ctx.recentBotTexts) ? ctx.recentBotTexts : [],
      pendingTalkTalkBuffer: ctx.pendingTalkTalkBuffer ?? null,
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
      topic: state.topic ?? null,
      pendingTypoConfirmation: (state.pendingTypoConfirmation ?? null) as unknown as Json,
      rememberedMetrics: state.rememberedMetrics as unknown as Json,
      recentHistory: (state.recentHistory ?? []).slice(-6) as unknown as Json,
      recentBotTexts: (state.recentBotTexts ?? []).slice(-KEEP_BOT_TEXTS),
      pendingTalkTalkBuffer: (state.pendingTalkTalkBuffer ?? null) as unknown as Json,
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
  // 실패도 HTTP 200 으로 온다 (01 = 인증 키 오류). 본문을 봐야 안다
  const body = (await res.json().catch(() => null)) as { success?: boolean; resultCode?: string } | null;
  if (body?.success === false) {
    throw new Error(`Naver TalkTalk Send API error: resultCode ${body.resultCode ?? 'unknown'}`);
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
    /** DB 판매가를 입힌 카탈로그. 없으면 카탈로그 파일 값으로 답한다 */
    products?: StoreProduct[];
    startedAt?: number;
    gemini?: GeminiHybridOptions;
  } = {},
): Promise<TalkTalkWebhookOutcome> {
  const startedAt = options.startedAt ?? Date.now();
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

  // 1. 상품 유입 → 상품 자동 바인딩. 상품 문의 메시지(product)는 고객이 쓴 글과 함께 오므로 답하지 않는다
  if (event === 'open' || (event === 'send' && payload.textContent?.inputType === 'product')) {
    const productNo = inflowProductNo(payload.options);
    const mapped = productNo ? await resolveNaverProductMapping(productNo) : undefined;
    if (mapped) {
      existing.currentProductSlug = mapped.slug;
      existing.currentColorKo = mapped.colorKo;
      await saveTalkTalkSession(existing);
      return { ok: true, event, mode, sent: [], boundProductSlug: mapped.slug };
    }
    return { ok: true, event, mode, sent: [] };
  }

  // 2. echo: 대표님이 톡톡 파트너센터에서 직접 답장 → 즉시 6시간 봇 자동 정지 + 대기 버퍼 비우기
  if (event === 'echo') {
    if (!isHumanEcho(payload, existing.recentBotTexts ?? [])) {
      return { ok: true, event, mode, skipped: 'own_echo', sent: [] };
    }
    existing.botPausedUntilMs = Date.now() + BOT_PAUSE_DURATION_MS;
    existing.pauseReason = '톡톡 파트너센터 상담원 직접 개입(echo)';
    existing.pendingTalkTalkBuffer = null;
    await saveTalkTalkSession(existing);
    return { ok: true, event, mode, skipped: 'human_takeover', sent: [] };
  }

  // 3. send: 고객 메시지 수신
  if (event !== 'send') {
    return { ok: true, event, mode, skipped: 'unsupported_event', sent: [] };
  }

  if (payload.standby) {
    return { ok: true, event, mode, skipped: 'standby', sent: [] };
  }

  if (existing.botPausedUntilMs && Date.now() < existing.botPausedUntilMs) {
    return { ok: true, event, mode, skipped: 'bot_paused', sent: [] };
  }

  const text = payload.textContent?.text?.trim() ?? '';
  if (!text) {
    return { ok: true, event, mode, skipped: 'empty_text', sent: [] };
  }

  // 스티커에는 답할 말이 없고, 안심번호 요청은 본문이 고객 전화번호라 봇에 넘기지 않는다
  const inputType = payload.textContent?.inputType;
  if (inputType === 'sticker') {
    return { ok: true, event, mode, skipped: 'sticker', sent: [] };
  }
  if (inputType === 'vphone') {
    const msg = `[스마일리키 상담원 확인] 안심번호 상담 요청\n채널: 네이버 톡톡 / 고객: ${userId}\n번호는 톡톡 파트너센터에서 확인해 주십시오.`;
    await (options.onAlert ?? notifyOperatorTelegram)(msg);
    return { ok: true, event, mode, skipped: 'vphone', sent: [] };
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
    products: options.products,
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
  const confirmedProductSlug =
    existing.pendingTypoConfirmation?.kind === 'product' &&
    classifyConfirmationReply(text) === 'yes'
      ? existing.pendingTypoConfirmation.guessedProductSlug
      : undefined;
  const parsed = parseBodyMetrics(text);
  const resolved = agent.resolveProduct(
    text,
    undefined,
    confirmedProductSlug ?? existing.currentProductSlug,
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
    ? agent.findProduct(baseResult.resolvedProductSlug)
    : resolved.product;

  const elapsedMs = Date.now() - startedAt;
  const geminiBudgetMs = Math.max(800, Math.min(2200, 3400 - elapsedMs));

  const enhanced = await enhanceWithGemini(
    {
      channel: 'naver_talktalk',
      userMessage: baseResult.confirmedOriginalMessage ?? text,
      baseResult,
      turnCountBefore,
      product: resolvedProductObj,
      colorKo: existing.currentColorKo,
      stockList: resolvedProductObj ? stockBySlug.get(resolvedProductObj.slug) : undefined,
      rememberedMetrics: agent.exportSession('naver_talktalk', userId)?.rememberedMetrics,
      history: existing.recentHistory,
      usdKrwRate: options.usdKrwRate ?? CUSTOMS_USD_KRW,
      products: options.products,
    },
    {
      timeoutMs: geminiBudgetMs, // 네이버가 5초까지만 기다린다. 넘으면 규칙 기반 답으로 보낸다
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
    const bubblesToSend = result.bubbles.map((b, idx) =>
      turnCountBefore === 0 && idx === 0 && result.action !== 'escalate'
        ? `${AI_NOTICE_TALKTALK}\n\n${b.text}`
        : b.text,
    );

    // 보내기 전에 저장한다 — echo 가 이 요청이 끝나기 전에 돌아온다
    const recentBotTexts = [
      ...(existing.recentBotTexts ?? []),
      ...bubblesToSend.map((t) => echoKey(t)),
    ].slice(-KEEP_BOT_TEXTS);
    await saveTalkTalkSession({
      ...updated,
      recentHistory: nextHistory,
      recentBotTexts,
      pendingTalkTalkBuffer: null,
    });

    if (result.action === 'paused_skip') {
      return { ok: true, event, mode, skipped: 'bot_paused', sent: [] };
    }

    const sent: string[] = [];
    const gapMs = options.bubbleGapMs ?? 350;
    for (let i = 0; i < bubblesToSend.length; i++) {
      const bubbleText = bubblesToSend[i]!;
      if (i > 0 && gapMs > 0) {
        await sleep(gapMs);
      }
      if (options.sendReply) {
        await options.sendReply(userId, bubbleText);
      } else if (sendToken) {
        await sendTalkTalkApi(userId, bubbleText, sendToken);
      }
      sent.push(bubbleText);
    }

    return {
      ok: true,
      event,
      mode,
      sent,
      boundProductSlug: result.resolvedProductSlug,
    };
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

export type TalkTalkEnqueueResult =
  | { action: 'handled'; outcome: TalkTalkWebhookOutcome }
  | { action: 'immediate'; text: string }
  | { action: 'enqueued'; userId: string; token: string; delayMs: number; flushAfterMs: number; messageCount: number };

/**
 * 네이버 톡톡 웹훅 수신 시 연속 메시지를 세션 버퍼에 적재하고 대기 시간(12초~최대 60초)을 계산합니다.
 * - open / echo / standby / bot_paused / sticker / vphone 은 대기 없이 즉시 처리합니다.
 * - 긴급 클레임·확인 응답("네/아니요")은 `immediate` 로 바로 응답합니다.
 */
export async function enqueueTalkTalkMessage(
  payload: TalkTalkWebhookPayload,
  options: { nowMs?: number; onAlert?: (text: string) => Promise<void> | void } = {},
): Promise<TalkTalkEnqueueResult> {
  const event = String(payload.event ?? '');
  const userId = String(payload.user ?? '').trim();
  const inputType = payload.textContent?.inputType;

  // 일반 텍스트 send 가 아니면 즉시 기존 핸들러로 처리 (open, echo, standby, sticker, vphone, product 등)
  if (
    !userId ||
    event !== 'send' ||
    payload.standby ||
    inputType === 'product' ||
    inputType === 'sticker' ||
    inputType === 'vphone'
  ) {
    const outcome = await handleTalkTalkWebhook(payload, { onAlert: options.onAlert });
    return { action: 'handled', outcome };
  }

  const text = payload.textContent?.text?.trim() ?? '';
  if (!text) {
    return { action: 'handled', outcome: { ok: true, event, mode: 'live', skipped: 'empty_text', sent: [] } };
  }

  const existing = (await loadTalkTalkSession(userId)) ?? {
    channel: 'naver_talktalk' as const,
    userId,
    turnCount: 0,
    pendingFollowUp: null,
    rememberedMetrics: { askedSizes: [], bodyNotes: [] },
  };

  if (existing.botPausedUntilMs && Date.now() < existing.botPausedUntilMs) {
    return { action: 'handled', outcome: { ok: true, event, mode: 'live', skipped: 'bot_paused', sent: [] } };
  }

  const now = options.nowMs ?? Date.now();
  const prevBuf = existing.pendingTalkTalkBuffer;
  const isFreshBuf = Boolean(prevBuf && now - prevBuf.firstAtMs < 90_000 && prevBuf.messages.length < 10);
  const messages = isFreshBuf ? [...prevBuf!.messages, text] : [text];
  const firstAtMs = isFreshBuf ? prevBuf!.firstAtMs : now;
  const combined = messages.join('\n');

  const plan = computeDebouncePlan(combined, {
    channel: 'naver_talktalk',
    awaitingConfirmation: Boolean(existing.pendingTypoConfirmation),
  });

  if (plan.delayMs === 0) {
    if (existing.pendingTalkTalkBuffer) {
      existing.pendingTalkTalkBuffer = null;
      await saveTalkTalkSession(existing);
    }
    return { action: 'immediate', text: combined };
  }

  const token = randomUUID();
  const maxDeadline = firstAtMs + plan.maxTotalWaitMs;
  const flushAfterMs = Math.min(maxDeadline, now + plan.delayMs);
  const actualWaitMs = Math.max(0, flushAfterMs - now);

  existing.pendingTalkTalkBuffer = {
    token,
    firstAtMs,
    lastAtMs: now,
    flushAfterMs,
    messages,
  };
  await saveTalkTalkSession(existing);

  return {
    action: 'enqueued',
    userId,
    token,
    delayMs: actualWaitMs,
    flushAfterMs,
    messageCount: messages.length,
  };
}

export type TalkTalkFlushResult =
  | { status: 'superseded' | 'paused' | 'empty' }
  | { status: 'wait'; waitMs: number }
  | { status: 'flushed'; mergedText: string; sent: string[] };

/**
 * Netlify Background Function이 깨어났을 때 호출하는 플러시 처리기.
 * - 그 사이 새 메시지가 와서 token이 바뀌었으면 `superseded` 반환 (중복 발송 원천 차단).
 * - 아직 대기 시간이 남았으면 남은 `waitMs` 반환.
 * - 대기 만료 시 버퍼를 비우고 누적 메시지를 하나로 합쳐 Send API로 1회 발송.
 */
export async function flushTalkTalkBuffer(
  userId: string,
  token: string,
  options: {
    nowMs?: number;
    sendToken?: string;
    loadProductContext?: LiveContextLoader;
    sendReply?: (userId: string, text: string) => Promise<void>;
    onAlert?: (text: string) => Promise<void> | void;
    bubbleGapMs?: number;
    usdKrwRate?: number;
    products?: StoreProduct[];
    gemini?: GeminiHybridOptions;
  } = {},
): Promise<TalkTalkFlushResult> {
  const existing = await loadTalkTalkSession(userId);
  if (!existing) return { status: 'empty' };

  const now = options.nowMs ?? Date.now();
  if (existing.botPausedUntilMs && now < existing.botPausedUntilMs) {
    if (existing.pendingTalkTalkBuffer) {
      existing.pendingTalkTalkBuffer = null;
      await saveTalkTalkSession(existing);
    }
    return { status: 'paused' };
  }

  const buffer = existing.pendingTalkTalkBuffer;
  if (!buffer || buffer.messages.length === 0) {
    return { status: 'empty' };
  }

  if (buffer.token !== token) {
    return { status: 'superseded' };
  }

  const remainingMs = buffer.flushAfterMs - now;
  if (remainingMs > 250) {
    return { status: 'wait', waitMs: remainingMs };
  }

  const mergedText = buffer.messages.join('\n').trim();
  existing.pendingTalkTalkBuffer = null;
  await saveTalkTalkSession(existing);

  if (!mergedText) return { status: 'empty' };

  const outcome = await handleTalkTalkWebhook(
    {
      event: 'send',
      user: userId,
      textContent: { text: mergedText },
    },
    {
      ...options,
      // 비동기 백그라운드 발송이므로 네이버 5초 웹훅 제한 없이 Gemini 응답을 여유 있게 기다린다
      gemini: {
        timeoutMs: 6000,
        ...options.gemini,
      },
    },
  );

  return {
    status: 'flushed',
    mergedText,
    sent: outcome.sent,
  };
}
