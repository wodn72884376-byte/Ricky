import type { StoreProduct } from '@/lib/catalog';
import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { hasSupabaseEnv } from '@/lib/env';
import { siteUrl } from '@/lib/site';
import type { Json } from '@/lib/supabase/types';
import {
  CsAgentCore,
  type PendingFollowUp,
  type PendingTypoConfirmation,
  type SessionState,
  type SupportActionLink,
} from './agent-core';
import { formatFirstTurnWithAiNotice } from './humanizer';
import { enhanceWithGemini, type ChatHistoryTurn, type GeminiHybridOptions } from './llm-responder';
import { analyzeInbound } from './policy-guard';
import { parseBodyMetrics, type ParsedBodyMetrics, type ProductFitProfile, type StockStatus } from './sizing-engine';
import { classifyConfirmationReply } from './typo-matcher';
import { loadLiveProductContext, type LiveContextLoader } from './web-chat';

/**
 * 카카오톡 채널(카카오 i 오픈빌더) 서버리스 스킬 서버 핸들러 (`/api/cs-kakao`).
 *
 * - 별도 홈서버 데몬 없이 Next.js 웹사이트 배포 하나만으로 24시간 동작합니다.
 * - 카카오 스킬 v2.0 동기 응답(5초 제한 내 즉시 반환, 실측 0.3초 미만)을 기본으로 사용해
 *   별도 AI 콜백 심사 없이 일반 카카오톡 채널 + 오픈빌더에서도 바로 연결됩니다.
 * - `SUPABASE_SERVICE_ROLE_KEY`가 있으면 `cs_sessions`에 대화를 영속화하고, 없으면 인메모리로 폴백합니다.
 * - 첫 응대(turn 0) 시 2026 AI 기본법 제31조 투명성 고지 1줄을 자연스럽게 함께 안내합니다.
 */

export type KakaoSkillRequest = {
  intent?: { id?: string; name?: string };
  userRequest?: {
    timezone?: string;
    utterance?: string;
    lang?: string;
    callbackUrl?: string;
    block?: { id?: string; name?: string };
    user?: {
      id?: string;
      type?: string;
      properties?: Record<string, unknown>;
    };
  };
  bot?: { id?: string; name?: string };
  action?: {
    name?: string;
    clientExtra?: Record<string, unknown>;
    params?: Record<string, string>;
  };
};

export type KakaoWebLinkButton = {
  action: 'webLink';
  label: string;
  webLinkUrl: string;
};

export type KakaoOutput =
  | { simpleText: { text: string } }
  | {
      textCard: {
        title?: string;
        description: string;
        buttons?: KakaoWebLinkButton[];
      };
    };

export type KakaoQuickReply = {
  action: 'message';
  label: string;
  messageText: string;
};

export type KakaoSkillResponse = {
  version: '2.0';
  template: {
    outputs: KakaoOutput[];
    quickReplies?: KakaoQuickReply[];
  };
};

export const DEFAULT_KAKAO_BOT_ID = '6b28d7a993d6b6daeafe38f9';

function normalizeKakaoBotId(raw: string): string {
  // 카카오 i 오픈빌더 스킬 요청은 봇ID 뒤에 '!' 를 붙여 보내는 경우가 있다 (예: "6b28d7a993d6b6daeafe38f9!")
  return raw.trim().replace(/!+$/, '');
}

/**
 * 요청 본문의 `bot.id` 검증.
 * - `KAKAO_BOT_ID` 환경변수가 명시된 경우에만 엄격 검증합니다.
 * - 미설정 시에는 오픈빌더 `봇 테스트` / `스킬 테스트` 의 샘플 봇ID로 인해 403 오류가 나지 않도록
 *   모든 정상 카카오 스킬 v2.0 요청을 허용합니다 (공개 카탈로그·재고 정보만 응답).
 */
export function isAllowedKakaoBot(
  payload: KakaoSkillRequest,
  allowedBotId = process.env.KAKAO_BOT_ID,
): boolean {
  if (!allowedBotId) return true;
  const incoming = payload.bot?.id;
  if (!incoming) return false;
  return normalizeKakaoBotId(incoming) === normalizeKakaoBotId(allowedBotId);
}

type StoredKakaoSession = SessionState & {
  recentHistory?: ChatHistoryTurn[];
};

const AI_NOTICE_KAKAO =
  'AI 비서 리키가 먼저 응대합니다.\n대부분의 문의에 바로 답변드릴 수 있으며, 상담원 연결을 원하시면 언제든 "상담원"이라고 입력해 주세요.\n다만 캐나다 현지와의 시차로 상담원 답변은 다소 늦어질 수 있습니다.';
const SESSION_CONTEXT_TTL_MS = 3 * 60 * 60 * 1000;
const memoryKakaoSessions = new Map<string, StoredKakaoSession>();

function hasServiceRoleEnv(): boolean {
  return hasSupabaseEnv() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function getAdminClient() {
  const { createAdminClient } = await import('@/lib/supabase/admin');
  return createAdminClient();
}

async function loadKakaoSession(userId: string): Promise<StoredKakaoSession | undefined> {
  if (!hasServiceRoleEnv()) {
    return memoryKakaoSessions.get(userId);
  }
  try {
    const db = await getAdminClient();
    const { data } = await db
      .from('cs_sessions')
      .select('current_color_ko, pending_follow_up, bot_paused_until, pause_reason, customer_profile, updated_at')
      .eq('channel', 'kakao_channel')
      .eq('external_user_id', userId)
      .maybeSingle();

    if (!data) return memoryKakaoSessions.get(userId);

    const botPausedUntilMs = data.bot_paused_until ? Date.parse(data.bot_paused_until) : undefined;
    const isPaused = Boolean(botPausedUntilMs && Date.now() < botPausedUntilMs);
    const updatedAtMs = data.updated_at ? Date.parse(data.updated_at) : 0;
    const isStaleContext = !isPaused && updatedAtMs > 0 && Date.now() - updatedAtMs > SESSION_CONTEXT_TTL_MS;

    if (isStaleContext) {
      return {
        channel: 'kakao_channel',
        userId,
        turnCount: 0,
        pendingFollowUp: null,
        pendingTypoConfirmation: null,
        rememberedMetrics: { askedSizes: [], bodyNotes: [] },
        recentHistory: [],
      };
    }

    const ctx = (data.customer_profile ?? {}) as {
      currentProductSlug?: string;
      turnCount?: number;
      topic?: string;
      pendingTypoConfirmation?: PendingTypoConfirmation | null;
      rememberedMetrics?: ParsedBodyMetrics;
      recentHistory?: ChatHistoryTurn[];
    };

    return {
      channel: 'kakao_channel',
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
    };
  } catch {
    return memoryKakaoSessions.get(userId);
  }
}

async function saveKakaoSession(state: StoredKakaoSession): Promise<void> {
  memoryKakaoSessions.set(state.userId, state);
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
    };

    await db.from('cs_sessions').upsert(
      {
        channel: 'kakao_channel',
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

function toAbsoluteUrl(baseUrl: string, href: string): string {
  if (/^https?:\/\//i.test(href)) return href;
  return `${baseUrl.replace(/\/+$/, '')}${href.startsWith('/') ? href : `/${href}`}`;
}

function buildQuickReplies(isEscalated: boolean): KakaoQuickReply[] {
  if (isEscalated) {
    return [
      { action: 'message', label: '다른 상품 사이즈 문의', messageText: '다른 상품 사이즈를 추천받고 싶습니다' },
      { action: 'message', label: '배송·관세 안내', messageText: '배송 기간과 관세 기준이 궁금합니다' },
    ];
  }
  return [
    { action: 'message', label: '사이즈 추천', messageText: '아크테릭스 베타 175에 72 블랙 사이즈 추천' },
    { action: 'message', label: '배송·관세 안내', messageText: '배송 기간과 관세 기준이 궁금합니다' },
    { action: 'message', label: '교환·반품 안내', messageText: '교환·반품 절차가 궁금합니다' },
  ];
}

function buildOutputs(
  bubbles: { text: string }[],
  options: {
    includeAiNotice: boolean;
    baseUrl: string;
    supportAction?: SupportActionLink;
    resolvedProductSlug?: string;
  },
): KakaoOutput[] {
  const texts = bubbles.map((b) => b.text.trim()).filter(Boolean);
  if (texts.length === 0) {
    texts.push('문의 주셔서 감사합니다. 궁금하신 상품명과 사이즈·재고 문의를 남겨 주시기 바랍니다.');
  }

  if (options.includeAiNotice) {
    texts[0] = formatFirstTurnWithAiNotice(texts[0]!, AI_NOTICE_KAKAO);
  }

  const buttons: KakaoWebLinkButton[] = [];
  if (options.supportAction) {
    buttons.push({
      action: 'webLink',
      label: options.supportAction.label.slice(0, 14),
      webLinkUrl: toAbsoluteUrl(options.baseUrl, options.supportAction.href),
    });
  } else if (options.resolvedProductSlug) {
    buttons.push({
      action: 'webLink',
      label: '상품 상세 보기',
      webLinkUrl: toAbsoluteUrl(options.baseUrl, `/products/${options.resolvedProductSlug}`),
    });
  }

  // 카카오 말풍선 가이드 준수:
  // - 본문은 최대 1,000자까지 안전한 simpleText로 전송 (최대 2개)
  // - 링크 버튼이 있으면 title + 짧은 description(200자 이내)의 textCard를 마지막 1개로 분리
  const maxTextBubbles = buttons.length > 0 ? 2 : 3;
  const mergedTexts: string[] = [];
  for (const t of texts) {
    if (mergedTexts.length < maxTextBubbles) {
      mergedTexts.push(t);
    } else {
      mergedTexts[mergedTexts.length - 1] = `${mergedTexts[mergedTexts.length - 1]}\n\n${t}`;
    }
  }

  const outputs: KakaoOutput[] = mergedTexts.map((text) => ({
    simpleText: { text: text.slice(0, 950) },
  }));

  if (buttons.length > 0) {
    const toOrders = options.supportAction?.href.startsWith('/account/orders');
    outputs.push({
      textCard: {
        title: toOrders ? '주문 내역 확인' : options.supportAction ? '웹사이트 1:1 문의' : '상품 상세 확인',
        description: toOrders
          ? '카드로 결제하신 주문은 주문 상세 화면에서 직접 취소하실 수 있습니다.'
          : options.supportAction
          ? '주문번호 입력과 사진 첨부는 1:1 문의에서 빠르게 접수하실 수 있습니다.'
          : '공식 사이즈표와 실시간 옵션을 상품 페이지에서 확인하실 수 있습니다.',
        buttons,
      },
    });
  }

  return outputs.slice(0, 3);
}

export async function handleKakaoSkill(
  payload: KakaoSkillRequest,
  options: {
    loadProductContext?: LiveContextLoader;
    siteBaseUrl?: string;
    onAlert?: (text: string) => Promise<void> | void;
    usdKrwRate?: number;
    /** DB 판매가를 입힌 카탈로그. 없으면 카탈로그 파일 값으로 답한다 */
    products?: StoreProduct[];
    /** 요청 시작 시각(ms) — 카카오 5초 제한 안에 안전하게 마치기 위해 남은 시간으로 LLM 타임아웃을 계산한다 */
    startedAt?: number;
    gemini?: GeminiHybridOptions;
  } = {},
): Promise<{ response: KakaoSkillResponse; escalated: boolean; resolvedProductSlug?: string; usedLlm?: boolean }> {
  const startedAt = options.startedAt ?? Date.now();
  const userId = String(payload.userRequest?.user?.id ?? 'kakao-anonymous').trim() || 'kakao-anonymous';
  const utterance = String(payload.userRequest?.utterance ?? '').trim();
  const baseUrl = (options.siteBaseUrl ?? siteUrl()).replace(/\/+$/, '');

  const existing = (await loadKakaoSession(userId)) ?? {
    channel: 'kakao_channel' as const,
    userId,
    turnCount: 0,
    pendingFollowUp: null,
    rememberedMetrics: { askedSizes: [], bodyNotes: [] },
  };

  if (!utterance) {
    return {
      escalated: false,
      response: {
        version: '2.0',
        template: {
          outputs: [
            {
              simpleText: {
                text: `안녕하세요, 스마일리키입니다.\n\n${AI_NOTICE_KAKAO}\n\n상품명과 키·몸무게, 재고, 배송·관세, 교환·반품 문의를 편하게 남겨 주세요.`,
              },
            },
          ],
          quickReplies: buildQuickReplies(false),
        },
      },
    };
  }

  // 상담원이 직접 응대 중인 세션(bot_paused_until)이면 카카오 오류 없이 차분히 안내
  if (existing.botPausedUntilMs && Date.now() < existing.botPausedUntilMs) {
    return {
      escalated: true,
      response: {
        version: '2.0',
        template: {
          outputs: [
            {
              textCard: {
                title: '담당자 확인 접수',
                description:
                  '담당 상담원 확인이 접수된 상담입니다. 캐나다 현지와의 시차로 답변이 다소 늦어질 수 있으며, 사진 첨부는 1:1 문의를 이용해 주시기 바랍니다.',
                buttons: [
                  {
                    action: 'webLink',
                    label: '1:1 문의 접수',
                    webLinkUrl: toAbsoluteUrl(baseUrl, '/support#inquiry'),
                  },
                ],
              },
            },
          ],
        },
      },
    };
  }

  const isFirstTurn = existing.turnCount === 0;
  const stockBySlug = new Map<string, StockStatus[]>();
  const fitProfiles = new Map<string, ProductFitProfile>();

  const agent = new CsAgentCore({
    naverProductMap: new Map(),
    fitProfiles,
    stockProvider: (product) => stockBySlug.get(product.slug) ?? [],
    orderCache: [],
    usdKrwRate: options.usdKrwRate ?? CUSTOMS_USD_KRW,
    products: options.products,
    siteBaseUrl: baseUrl,
    timeScale: 0.001,
    onOperatorAlert: (alert) => {
      const msg = `[스마일리키 ${alert.priority === 'urgent' ? '긴급 클레임' : '상담원 확인'}] ${alert.reason}\n채널: 카카오톡 채널 / 고객: ${alert.userId}\n내용: ${alert.sanitizedMessage}`;
      if (options.onAlert) {
        void options.onAlert(msg);
      } else {
        void notifyOperatorTelegram(msg);
      }
    },
  });

  agent.hydrateSession(existing);

  // clientExtra에 productSlug가 담겨 온 경우(상품별 링크/블록) 사전 바인딩
  const extraSlug = typeof payload.action?.clientExtra?.productSlug === 'string'
    ? payload.action.clientExtra.productSlug
    : undefined;
  const extraColor = typeof payload.action?.clientExtra?.colorKo === 'string'
    ? payload.action.clientExtra.colorKo
    : undefined;
  if (extraSlug) {
    agent.bindProductSlug('kakao_channel', userId, extraSlug, extraColor);
  }

  // 대상 상품 선식별 → 해당 1건의 실시간 재고만 DB 조회
  const sessionNow = agent.getOrCreateSession('kakao_channel', userId);
  const confirmedProductSlug =
    sessionNow.pendingTypoConfirmation?.kind === 'product' &&
    classifyConfirmationReply(utterance) === 'yes'
      ? sessionNow.pendingTypoConfirmation.guessedProductSlug
      : undefined;
  const parsed = parseBodyMetrics(utterance);
  const resolved = agent.resolveProduct(
    utterance,
    undefined,
    confirmedProductSlug ?? sessionNow.currentProductSlug,
    parsed.genderHint ?? sessionNow.rememberedMetrics.genderHint,
  );
  if (resolved.product) {
    const loader = options.loadProductContext ?? loadLiveProductContext;
    const live = await loader(resolved.product);
    stockBySlug.set(resolved.product.slug, live.stockList);
    if (live.fitProfile) {
      fitProfiles.set(resolved.product.slug, live.fitProfile);
    }
    if (live.liveProduct) {
      agent.updateProduct(live.liveProduct);
    }
  }

  const turnCountBefore = existing.turnCount;
  const baseResult = agent.handleMessage({
    channel: 'kakao_channel',
    userId,
    text: utterance,
  });

  const resolvedProductObj = baseResult.resolvedProductSlug
    ? agent.findProduct(baseResult.resolvedProductSlug)
    : resolved.product;

  // 카카오 오픈빌더 5초 제한 엄수: DB 저장·네트워크 왕복 여유(1.6초)를 남기고 남은 예산만큼만 Gemini 대기
  // 콜드스타트 등으로 이미 2.5초 이상 썼으면 Gemini 호출을 생략하고 즉시 규칙 기반 응답으로 반환
  const elapsedMs = Date.now() - startedAt;
  const remainingForLlm = 3400 - elapsedMs;
  const skipLlmDueToBudget = remainingForLlm < 900 && !options.gemini?.fetchImpl;
  const geminiBudgetMs = Math.min(2200, Math.max(900, remainingForLlm));

  const enhanced = await enhanceWithGemini(
    {
      channel: 'kakao_channel',
      userMessage: baseResult.confirmedOriginalMessage ?? utterance,
      baseResult,
      turnCountBefore,
      product: resolvedProductObj,
      colorKo: sessionNow.currentColorKo,
      stockList: resolvedProductObj ? stockBySlug.get(resolvedProductObj.slug) : undefined,
      rememberedMetrics: agent.exportSession('kakao_channel', userId)?.rememberedMetrics,
      history: existing.recentHistory,
      usdKrwRate: options.usdKrwRate ?? CUSTOMS_USD_KRW,
      products: options.products,
    },
    skipLlmDueToBudget
      ? { apiKey: '' }
      : {
          timeoutMs: geminiBudgetMs,
          ...options.gemini,
        },
  );
  const result = enhanced.result;

  const updated = agent.exportSession('kakao_channel', userId);
  if (updated) {
    const sanitizedUserMsg = analyzeInbound(utterance).sanitizedText.slice(0, 350);
    const nextHistory: ChatHistoryTurn[] = [
      ...(existing.recentHistory ?? []),
      { role: 'user' as const, text: sanitizedUserMsg },
      { role: 'assistant' as const, text: result.fullText.slice(0, 350) },
    ].slice(-6);
    await saveKakaoSession({ ...updated, recentHistory: nextHistory });
  }

  const supportAction: SupportActionLink | undefined =
    result.supportAction ??
    (result.action === 'escalate'
      ? { label: '1:1 문의 접수', href: '/support#inquiry' }
      : undefined);

  const outputs = buildOutputs(result.bubbles, {
    includeAiNotice: isFirstTurn,
    baseUrl,
    supportAction,
    resolvedProductSlug: result.resolvedProductSlug ?? resolved.product?.slug,
  });

  return {
    escalated: result.action === 'escalate',
    resolvedProductSlug: result.resolvedProductSlug ?? resolved.product?.slug,
    usedLlm: enhanced.usedLlm,
    response: {
      version: '2.0',
      template: {
        outputs,
        quickReplies: buildQuickReplies(result.action === 'escalate'),
      },
    },
  };
}
