import { z } from 'zod';
import type { CatalogProduct, StoreProduct } from '@/lib/catalog';
import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { hasSupabaseEnv } from '@/lib/env';
import { buildLivePriceIndex, withLivePrice, type LivePriceRow } from '@/lib/live-price';
import { createClient } from '@/lib/supabase/server';
import {
  CsAgentCore,
  type PendingFollowUp,
  type PendingTypoConfirmation,
  type SessionState,
  type SupportActionLink,
} from './agent-core';
import {
  enhanceWithGemini,
  type ChatHistoryTurn,
  type GeminiHybridOptions,
} from './llm-responder';
import { analyzeInbound } from './policy-guard';
import {
  parseBodyMetrics,
  type ParsedBodyMetrics,
  type ProductFitProfile,
  type StockStatus,
} from './sizing-engine';
import { classifyConfirmationReply } from './typo-matcher';

/**
 * 자사 웹사이트 PDP·고객센터 AI 상담 위젯용 서버 요청·응답 어댑터.
 *
 * - Next.js Route Handler 는 서버리스/무상태로 동작하므로, 대화 컨텍스트(키·몸무게, 보고 있는 상품,
 *   후속 질문 상태)는 검증된 최소 스냅샷(`WebChatSessionSnapshot`)으로 왕복한다.
 * - 모든 상품·사이즈표·재고·관세·정책 판정은 100% 서버에서 수행하며,
 *   원가(`cad_cents` / `cost_krw`)·마진·환율 원가·PCCC 원문은 절대 응답에 싣지 않는다.
 * - 재고는 `store_variants` 뷰에서만 읽고, DB 미연결 또는 수집 이력 없음 시
 *   절대 "주문 가능"으로 지어내지 않는다 (DESIGN.md §12-8 · CLAUDE.md 규칙 6).
 */

const rememberedMetricsSchema = z.object({
  heightCm: z.number().min(80).max(210).optional(),
  weightKg: z.number().min(12).max(160).optional(),
  chestCm: z.number().min(50).max(150).optional(),
  waistCm: z.number().min(50).max(140).optional(),
  hipCm: z.number().min(70).max(160).optional(),
  underbustCm: z.number().min(55).max(120).optional(),
  ageYears: z.number().min(1).max(16).optional(),
  genderHint: z.enum(['men', 'women', 'kids']).optional(),
  fitPref: z.enum(['slim', 'regular', 'relaxed']).optional(),
  layering: z.enum(['light', 'medium', 'heavy']).optional(),
  askedSizes: z.array(z.string().max(16)).max(8).default([]),
  bodyNotes: z.array(z.string().max(40)).max(6).default([]),
  koreanTopSize: z.number().min(44).max(115).optional(),
  colorHint: z.string().max(24).optional(),
});

const historyTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().max(400),
});

const pendingTypoSchema = z.object({
  kind: z.enum(['product', 'metric']),
  guessedProductSlug: z.string().max(120).optional(),
  guessedHeightCm: z.number().min(80).max(210).optional(),
  guessedWeightKg: z.number().min(12).max(160).optional(),
  summaryLabel: z.string().max(160),
  originalMessage: z.string().max(500),
});

export const webChatSessionSchema = z.object({
  turnCount: z.number().int().min(0).max(200).default(0),
  currentProductSlug: z.string().max(120).optional(),
  currentColorKo: z.string().max(60).optional(),
  pendingFollowUp: z.enum(['sizing_preference', 'order_verification', 'product_identification']).nullable().default(null),
  topic: z.enum(['stock']).optional(),
  pendingTypoConfirmation: pendingTypoSchema.nullable().optional(),
  rememberedMetrics: rememberedMetricsSchema.default({ askedSizes: [], bodyNotes: [] }),
  recentHistory: z.array(historyTurnSchema).max(6).optional(),
});

export type WebChatSessionSnapshot = z.infer<typeof webChatSessionSchema>;

export const webChatRequestSchema = z.object({
  message: z.string().trim().min(1, '문의 내용을 입력해 주십시오.').max(500, '문의 내용은 500자 이내로 입력해 주십시오.'),
  productSlug: z.string().trim().max(120).optional(),
  colorKo: z.string().trim().max(60).optional(),
  session: webChatSessionSchema.optional(),
});

export type WebChatRequest = z.infer<typeof webChatRequestSchema>;

export type WebChatResponse = {
  ok: true;
  action: 'reply' | 'escalate';
  bubbles: { text: string; delayMs: number }[];
  fullText: string;
  resolvedProduct: {
    slug: string;
    brand: string;
    name: string;
    href: string;
  } | null;
  supportAction: SupportActionLink | null;
  stockVerified: boolean;
  usedLlm?: boolean;
  llmFallbackReason?: string;
  session: WebChatSessionSnapshot;
};

export type StoreVariantRow = {
  color: string | null;
  size: string | null;
  price_krw?: number | null;
  shipping_krw?: number | null;
  kr_retail_krw?: number | null;
  purchasable: boolean | null;
  supplier_checked_at: string | null;
};

export type LiveProductContext = {
  stockList: StockStatus[];
  stockVerified: boolean;
  fitProfile?: ProductFitProfile;
  liveProduct?: CatalogProduct;
};

export type LiveContextLoader = (product: CatalogProduct) => Promise<LiveProductContext>;

/**
 * `store_variants` 뷰의 영문 색상(`Black`)을 카탈로그 한국어 색상명(`블랙`)으로 매핑합니다.
 * 원가·마진 컬럼은 뷰 자체에 존재하지 않습니다.
 */
export function mapStoreVariantsToStock(product: CatalogProduct, rows: readonly StoreVariantRow[]): StockStatus[] {
  const colorMap = new Map<string, string>();
  for (const v of product.variants) {
    colorMap.set(v.color.toLowerCase(), v.colorKo);
  }

  return rows.flatMap((row) => {
    if (!row.color || !row.size) return [];
    const colorKo = colorMap.get(row.color.toLowerCase()) ?? row.color;
    return [
      {
        size: row.size,
        colorKo,
        purchasable: row.purchasable === true,
        checkedWithinFreshnessWindow: row.purchasable === true,
        supplierCheckedAt: row.supplier_checked_at ?? undefined,
      },
    ];
  });
}

/**
 * Supabase `store_variants` 뷰와 선택적 `cs_product_fit_profiles` 에서 단건 상품의 실시간 정보를 읽습니다.
 * 환경변수가 없거나 DB 조회에 실패하면 예외를 던지지 않고 빈 배열(`stockVerified: false`)로 우아하게 degrade 합니다.
 */
export async function loadLiveProductContext(product: CatalogProduct): Promise<LiveProductContext> {
  if (!hasSupabaseEnv()) {
    return { stockList: [], stockVerified: false };
  }

  try {
    const db = await createClient();
    const [variantsRes, fitRes] = await Promise.all([
      db
        .from('store_variants')
        .select('color, size, price_krw, shipping_krw, kr_retail_krw, purchasable, supplier_checked_at, products!inner(slug)')
        .eq('products.slug', product.slug),
      Promise.resolve(
        db
          .from('cs_product_fit_profiles')
          .select('fit_type, chest_offset_cm, size_bands, layering_note, products!inner(slug)')
          .eq('products.slug', product.slug)
          .maybeSingle(),
      ).catch(() => ({ data: null })),
    ]);

    const rows = !variantsRes.error && Array.isArray(variantsRes.data) ? (variantsRes.data as StoreVariantRow[]) : [];
    const stockList = mapStoreVariantsToStock(product, rows);

    let liveProduct: CatalogProduct | undefined;
    if (rows.length > 0) {
      const priceRows: LivePriceRow[] = rows.map((r) => ({
        slug: product.slug,
        color: r.color,
        size: r.size,
        price_krw: r.price_krw ?? null,
        shipping_krw: r.shipping_krw ?? null,
        kr_retail_krw: r.kr_retail_krw ?? null,
        purchasable: r.purchasable,
      }));
      liveProduct = withLivePrice(product, buildLivePriceIndex(priceRows));
    }

    let fitProfile: ProductFitProfile | undefined;
    const fp = fitRes?.data;
    if (fp && (fp.fit_type === 'slim' || fp.fit_type === 'regular' || fp.fit_type === 'relaxed' || fp.fit_type === 'oversized')) {
      const bands = Array.isArray(fp.size_bands)
        ? (fp.size_bands as ProductFitProfile['sizeBands'])
        : undefined;
      fitProfile = {
        fitType: fp.fit_type,
        chestOffsetCm: Number(fp.chest_offset_cm ?? 0),
        sizeBands: bands,
        layeringNote: fp.layering_note ?? undefined,
      };
    }

    return {
      stockList,
      stockVerified: !variantsRes.error && stockList.length > 0,
      fitProfile,
      liveProduct,
    };
  } catch {
    return { stockList: [], stockVerified: false };
  }
}

export async function handleWebChatRequest(
  req: WebChatRequest,
  options: {
    loadProductContext?: LiveContextLoader;
    usdKrwRate?: number;
    /** DB 판매가를 입힌 카탈로그. 없으면 카탈로그 파일 값으로 답한다 */
    products?: StoreProduct[];
    timeScale?: number;
    gemini?: GeminiHybridOptions;
  } = {},
): Promise<WebChatResponse> {
  const userId = 'web-visitor';
  const stockBySlug = new Map<string, StockStatus[]>();
  const fitProfiles = new Map<string, ProductFitProfile>();

  const agent = new CsAgentCore({
    naverProductMap: new Map(),
    fitProfiles,
    stockProvider: (product) => stockBySlug.get(product.slug) ?? [],
    orderCache: [],
    usdKrwRate: options.usdKrwRate ?? CUSTOMS_USD_KRW,
    products: options.products,
    timeScale: options.timeScale ?? 1,
  });

  // 1. 무상태 세션 복원 (웹 위젯은 1:1 문의 링크로 안내하므로 봇 영구 잠금은 이어받지 않음)
  if (req.session) {
    const hydrated: SessionState = {
      channel: 'web_widget',
      userId,
      turnCount: req.session.turnCount,
      currentProductSlug: req.session.currentProductSlug,
      currentColorKo: req.session.currentColorKo,
      pendingFollowUp: req.session.pendingFollowUp as PendingFollowUp,
      topic: req.session.topic,
      pendingTypoConfirmation: (req.session.pendingTypoConfirmation as PendingTypoConfirmation | null | undefined) ?? null,
      rememberedMetrics: {
        ...req.session.rememberedMetrics,
        askedSizes: [...req.session.rememberedMetrics.askedSizes],
        bodyNotes: [...req.session.rememberedMetrics.bodyNotes],
      } as ParsedBodyMetrics,
    };
    agent.hydrateSession(hydrated);
  }

  // 2. PDP 상품·색상 컨텍스트 동기화 (상품 페이지 이동 또는 색상 변경 시 최신 선택값 반영)
  if (req.productSlug) {
    const current = agent.getOrCreateSession('web_widget', userId);
    if (current.currentProductSlug !== req.productSlug) {
      agent.bindProductSlug('web_widget', userId, req.productSlug, req.colorKo);
    } else if (req.colorKo) {
      current.currentColorKo = req.colorKo;
    }
  }

  // 3. 메시지에서 대상 상품을 먼저 식별해 해당 1건의 실시간 재고만 DB에서 조회
  //    (오타 추정 확인 "네" 응답 시에는 추정해 둔 상품 슬러그의 재고를 미리 조회한다)
  const sessionBefore = agent.getOrCreateSession('web_widget', userId);
  const confirmedProductSlug =
    sessionBefore.pendingTypoConfirmation?.kind === 'product' &&
    classifyConfirmationReply(req.message) === 'yes'
      ? sessionBefore.pendingTypoConfirmation.guessedProductSlug
      : undefined;
  const parsed = parseBodyMetrics(req.message);
  const resolved = agent.resolveProduct(
    req.message,
    undefined,
    confirmedProductSlug ?? sessionBefore.currentProductSlug,
    parsed.genderHint ?? sessionBefore.rememberedMetrics.genderHint,
  );

  let stockVerified = false;
  if (resolved.product) {
    const loader = options.loadProductContext ?? loadLiveProductContext;
    const live = await loader(resolved.product);
    stockBySlug.set(resolved.product.slug, live.stockList);
    stockVerified = live.stockVerified;
    if (live.fitProfile) {
      fitProfiles.set(resolved.product.slug, live.fitProfile);
    }
  }

  // 4. CS 에이전트 실행 (합쇼체·금지어·PCCC·원가 가드레일 통과)
  const turnCountBefore = sessionBefore.turnCount;
  const baseResult = agent.handleMessage({
    channel: 'web_widget',
    userId,
    text: req.message,
  });

  // 5. Gemini API 하이브리드 응답 (API 키 설정 시 자연스러운 실시간 응대, 미설정/실패 시 안전 폴백)
  const resolvedProductObj = baseResult.resolvedProductSlug
    ? agent.findProduct(baseResult.resolvedProductSlug)
    : resolved.product;
  const enhanced = await enhanceWithGemini(
    {
      channel: 'web_widget',
      userMessage: baseResult.confirmedOriginalMessage ?? req.message,
      baseResult,
      turnCountBefore,
      product: resolvedProductObj,
      colorKo: req.colorKo ?? sessionBefore.currentColorKo,
      stockList: resolvedProductObj ? stockBySlug.get(resolvedProductObj.slug) : undefined,
      rememberedMetrics: agent.exportSession('web_widget', userId)?.rememberedMetrics,
      history: req.session?.recentHistory,
      usdKrwRate: options.usdKrwRate ?? CUSTOMS_USD_KRW,
      products: options.products,
    },
    {
      ...options.gemini,
      timeScale: options.timeScale ?? 1,
    },
  );
  const result = enhanced.result;

  const exported = agent.exportSession('web_widget', userId);
  const sanitizedUserMsg = analyzeInbound(req.message).sanitizedText.slice(0, 350);
  const nextHistory: ChatHistoryTurn[] = [
    ...(req.session?.recentHistory ?? []),
    { role: 'user' as const, text: sanitizedUserMsg },
    { role: 'assistant' as const, text: result.fullText.slice(0, 350) },
  ].slice(-6);

  const nextSession: WebChatSessionSnapshot = {
    turnCount: exported?.turnCount ?? (req.session?.turnCount ?? 0) + 1,
    currentProductSlug: exported?.currentProductSlug ?? req.productSlug,
    currentColorKo: exported?.currentColorKo ?? req.colorKo,
    pendingFollowUp: exported?.pendingFollowUp ?? null,
    topic: exported?.topic,
    pendingTypoConfirmation: exported?.pendingTypoConfirmation ?? null,
    rememberedMetrics: {
      heightCm: exported?.rememberedMetrics.heightCm,
      weightKg: exported?.rememberedMetrics.weightKg,
      chestCm: exported?.rememberedMetrics.chestCm,
      waistCm: exported?.rememberedMetrics.waistCm,
      hipCm: exported?.rememberedMetrics.hipCm,
      underbustCm: exported?.rememberedMetrics.underbustCm,
      ageYears: exported?.rememberedMetrics.ageYears,
      genderHint: exported?.rememberedMetrics.genderHint,
      fitPref: exported?.rememberedMetrics.fitPref,
      layering: exported?.rememberedMetrics.layering,
      askedSizes: exported?.rememberedMetrics.askedSizes ?? [],
      bodyNotes: exported?.rememberedMetrics.bodyNotes ?? [],
      koreanTopSize: exported?.rememberedMetrics.koreanTopSize,
      colorHint: exported?.rememberedMetrics.colorHint,
    },
    recentHistory: nextHistory,
  };

  return {
    ok: true,
    action: result.action === 'escalate' ? 'escalate' : 'reply',
    bubbles: result.bubbles,
    fullText: result.fullText,
    resolvedProduct: resolvedProductObj
      ? {
          slug: resolvedProductObj.slug,
          brand: resolvedProductObj.brand,
          name: resolvedProductObj.name,
          href: `/products/${resolvedProductObj.slug}`,
        }
      : null,
    supportAction: result.supportAction ?? null,
    stockVerified,
    usedLlm: enhanced.usedLlm,
    llmFallbackReason: enhanced.usedLlm ? undefined : enhanced.fallbackReason,
    session: nextSession,
  };
}
