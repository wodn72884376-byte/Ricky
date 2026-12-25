import { allProducts, priceOf, shippingKrwOf, type CatalogProduct, type StoreProduct } from '@/lib/catalog';
import { estimateCustoms } from '@/lib/customs';
import { CANCEL_TOO_LATE } from '@/lib/order-cancel';
import { scheduleHumanBubbles, splitIntoHumanBubbles, type CsChannel, type ScheduledBubble } from './humanizer';
import { analyzeInbound, validateOutbound, type OutboundValidation } from './policy-guard';
import {
  isOneSize,
  matchProductSize,
  parseBodyMetrics,
  recommendSize,
  type ParsedBodyMetrics,
  type ProductFitProfile,
  type SizingDecision,
  type StockStatus,
} from './sizing-engine';
import {
  classifyConfirmationReply,
  detectMetricTypo,
  guessProductFromTypos,
  normalizeObviousIntentTypos,
} from './typo-matcher';
import { detectOpeningOrContinuingOnly } from './utterance-debounce';

export type OrderCacheRecord = {
  productOrderId: string;
  orderId: string;
  ordererName: string;
  phoneLast4: string;
  productName: string;
  optionText: string;
  orderStatus: 'PAYED' | 'PURCHASING' | 'INSPECTING' | 'DELIVERING' | 'CUSTOMS' | 'DELIVERED';
  deliveryCompany?: string;
  trackingNumber?: string;
  orderedAt: string;
};

export type PendingFollowUp = 'sizing_preference' | 'order_verification' | 'product_identification' | null;

export type PendingTypoConfirmation = {
  kind: 'product' | 'metric';
  guessedProductSlug?: string;
  guessedHeightCm?: number;
  guessedWeightKg?: number;
  summaryLabel: string;
  originalMessage: string;
};

export type SessionState = {
  channel: CsChannel;
  userId: string;
  turnCount: number;
  currentProductSlug?: string;
  currentColorKo?: string;
  pendingFollowUp: PendingFollowUp;
  /** 재고를 묻던 대화인가. 이어서 온 `S사이즈요`·`블랙은요` 를 사이즈 추천으로 읽지 않게 한다 */
  topic?: 'stock';
  /** 오타 추정 후 고객 확인을 기다리는 상태 */
  pendingTypoConfirmation?: PendingTypoConfirmation | null;
  rememberedMetrics: ParsedBodyMetrics;
  botPausedUntilMs?: number;
  pauseReason?: string;
};

export type AgentDependencies = {
  naverProductMap: Map<string, { slug: string; colorKo?: string }>;
  fitProfiles: Map<string, ProductFitProfile>;
  stockProvider: (product: CatalogProduct) => StockStatus[];
  orderCache: OrderCacheRecord[];
  usdKrwRate: number;
  products?: StoreProduct[];
  siteBaseUrl?: string;
  timeScale?: number;
  onOperatorAlert?: (alert: {
    channel: CsChannel;
    userId: string;
    reason: string;
    priority?: 'normal' | 'urgent';
    sanitizedMessage: string;
    productSlug?: string;
  }) => void;
};

export type SupportActionLink = {
  label: string;
  href: string;
};

export type AgentReplyResult = {
  action: 'reply' | 'escalate' | 'paused_skip';
  bubbles: ScheduledBubble[];
  fullText: string;
  validation: OutboundValidation;
  resolvedProductSlug?: string;
  sizingDecision?: SizingDecision;
  escalationReason?: string;
  supportAction?: SupportActionLink;
  /** 오타 추정 내용을 고객에게 먼저 확인받는 턴인가 */
  awaitingTypoConfirmation?: boolean;
  /** 인사·말을 여는 짧은 문장만 들어와 고객의 이어질 말씀을 기다리는 턴인가 */
  awaitingContinuation?: boolean;
  /** 직전 오타 추정 확인("네")으로 이어받은 원 질문(LLM 컨텍스트용) */
  confirmedOriginalMessage?: string;
  containedPccc: boolean;
  isPromptInjection: boolean;
};

const ORDER_STATUS_KO: Record<OrderCacheRecord['orderStatus'], string> = {
  PAYED: '결제가 확인되어 현지 구매를 준비 중입니다.',
  PURCHASING: '캐나다 공식 온라인 및 오프라인 스토어에서 구매를 진행 중입니다.',
  INSPECTING: '구매가 완료되어 실물 검수 및 사진 촬영 단계에 있습니다.',
  DELIVERING: '캘거리에서 항공 특송으로 출고되어 이동 중입니다.',
  CUSTOMS: '한국 세관 통관 절차가 진행 중입니다.',
  DELIVERED: '배송이 완료된 상태입니다.',
};

const BRAND_ALIASES: Record<string, string[]> = {
  arcteryx: ['아크테릭스', '아크', 'arcteryx', "arc'teryx"],
  'canada-goose': ['캐나다구스', '캐구', 'canada goose', 'canadagoose'],
  nobis: ['노비스', 'nobis'],
  polo: ['폴로', '랄프로렌', 'polo', 'ralph lauren'],
  lululemon: ['룰루레몬', '룰루', 'lululemon'],
  alo: ['알로', 'alo'],
  coach: ['코치', 'coach'],
  tumi: ['투미', 'tumi'],
};

/**
 * 어느 상품에나 붙는 말 — 옷 종류·소재·색·수식어. 상담 중인 상품이 있을 때 이 말만으로 상품을 바꾸지 않는다.
 * `안에 니트 입으면요` 에 아톰 후디가 폴로 니트로 바뀌었다 (2026-12-24).
 */
const GENERIC_PRODUCT_WORDS = new Set(
  (
    '재킷 자켓 자킷 니트 스웨터 스웨트셔츠 맨투맨 후디 후드 후드티 후디드 파카 패딩 다운 카디건 가디건 팬츠 바지 스웨트팬츠 레깅스 브라 브라렛 탱크 ' +
    '코트 베스트 조끼 셔츠 티셔츠 반팔 긴팔 풀오버 집업 풀집 하프집 쿼터집 봄버 스커트 수트 조거 트라우저 백팩 숄더 크로스바디 브리프 가방 지갑 ' +
    '플리스 코튼 케이블 캐시미어 알파카 레더 가죽 시어링 테리 코듀로이 플란넬 와플 메시 트윌 옥스퍼드 헤링본 스트라이프 퀼티드 퀼팅 ' +
    '하이라이즈 미드라이즈 로우라이즈 하이웨이스트 레귤러 와이드 스트레이트 플레어 부츠컷 크롭 롱라인 라인 렝스 오버사이즈 오버 타이트 슬림핏 릴렉스핏 ' +
    '브이넥 크루넥 크루 스쿱넥 폴라 모크 칼라 포켓 슬리브 레이어 웨이스트 스트레치 립드 미니 미디엄 라지 엑스트라 라이트 라이트웨이트 소프트 클래식 ' +
    '스포츠 요가 러닝 댄스 트레인 트랙 서포트 스튜디오 프리 테크 울트라 디자인 에너지 위켄드 스테이트 웨더 워터 유스 키즈 헤어 클립 아울렛 ' +
    '블랙 네이비 화이트 그레이 베이지 카키 브라운 올리브 레드 블루 아이보리 차콜 크림 여성 남성 여자 남자 아동 ' +
    'jacket hoody hoodie knit sweater cardigan parka down coat vest shirt pant pants legging tight bra bag men women kids black white navy fit pro light mini'
  ).split(' '),
);

/** 상품명에 들어 있는 낱말을 뺀 나머지 — 고객이 실제로 물은 말 */
function withoutProductName(text: string, product: CatalogProduct): string {
  const words = product.name.split(/\s+/);
  return text
    .split(/\s+/)
    .filter((w) => !words.includes(w))
    .join(' ');
}

/** 숫자 사이즈로 파는 상품에 온 `4 사이즈요` · `4요`. 상품에 있는 숫자만 읽는다 */
function askedNumericSizes(text: string, product: CatalogProduct): string[] {
  return product.sizes.filter(
    (s) =>
      /^\d+$/.test(s) &&
      (text.trim() === s || new RegExp(`(?<![\\d.,-])${s}\\s*(?:사이즈|호|요|이요|은|는)`).test(text)),
  );
}

/** 고객이 말한 사이즈가 이 상품의 표기와 다를 때의 한 문장. 그대로 있으면 빈 문자열 */
function sizeNote(product: CatalogProduct, asked: string): string {
  const { sizes, exact } = matchProductSize(product, asked);
  if (exact || isOneSize(product)) return '';
  return sizes.length > 0
    ? `${asked} 사이즈는 이 모델에서 ${sizes.join(', ')} 사이즈에 해당합니다.`
    : `${product.name}은 ${product.sizes.join(', ')} 사이즈로 나오며 ${asked} 사이즈는 없습니다.`;
}

function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

export class CsAgentCore {
  private sessions = new Map<string, SessionState>();
  private readonly products: StoreProduct[];

  constructor(private readonly deps: AgentDependencies) {
    this.products = deps.products ?? allProducts();
  }

  findProduct(slug: string): CatalogProduct | undefined {
    return this.products.find((p) => p.slug === slug);
  }

  /** 단건 상품의 실시간 DB 판매가·배송비를 반영한다 (전체 4,000행 스캔 없이 최신가 사용) */
  updateProduct(updated: CatalogProduct): void {
    const idx = this.products.findIndex((p) => p.slug === updated.slug);
    if (idx !== -1) {
      this.products[idx] = { ...this.products[idx]!, ...updated };
    }
  }

  getSessionKey(channel: CsChannel, userId: string): string {
    return `${channel}:${userId}`;
  }

  getOrCreateSession(channel: CsChannel, userId: string): SessionState {
    const key = this.getSessionKey(channel, userId);
    let session = this.sessions.get(key);
    if (!session) {
      session = {
        channel,
        userId,
        turnCount: 0,
        pendingFollowUp: null,
        rememberedMetrics: { askedSizes: [], bodyNotes: [] },
      };
      this.sessions.set(key, session);
    }
    return session;
  }

  bindSmartStoreProduct(channel: CsChannel, userId: string, naverProductNo: string): boolean {
    const mapped = this.deps.naverProductMap.get(naverProductNo);
    if (!mapped) return false;
    const session = this.getOrCreateSession(channel, userId);
    session.currentProductSlug = mapped.slug;
    session.currentColorKo = mapped.colorKo;
    return true;
  }

  bindProductSlug(channel: CsChannel, userId: string, slug: string, colorKo?: string): boolean {
    const found = this.products.find((p) => p.slug === slug);
    if (!found) return false;
    const session = this.getOrCreateSession(channel, userId);
    session.currentProductSlug = found.slug;
    if (colorKo) {
      session.currentColorKo = colorKo;
    }
    return true;
  }

  hydrateSession(state: SessionState): void {
    const key = this.getSessionKey(state.channel, state.userId);
    this.sessions.set(key, {
      ...state,
      rememberedMetrics: {
        ...state.rememberedMetrics,
        askedSizes: [...state.rememberedMetrics.askedSizes],
        bodyNotes: [...state.rememberedMetrics.bodyNotes],
      },
    });
  }

  exportSession(channel: CsChannel, userId: string): SessionState | undefined {
    const session = this.sessions.get(this.getSessionKey(channel, userId));
    if (!session) return undefined;
    return {
      ...session,
      rememberedMetrics: {
        ...session.rememberedMetrics,
        askedSizes: [...session.rememberedMetrics.askedSizes],
        bodyNotes: [...session.rememberedMetrics.bodyNotes],
      },
    };
  }

  pauseBotForSession(channel: CsChannel, userId: string, reason: string, durationMs = 6 * 60 * 60 * 1000): void {
    const session = this.getOrCreateSession(channel, userId);
    session.botPausedUntilMs = Date.now() + durationMs;
    session.pauseReason = reason;
  }

  isBotPaused(channel: CsChannel, userId: string): boolean {
    const session = this.sessions.get(this.getSessionKey(channel, userId));
    if (!session?.botPausedUntilMs) return false;
    return Date.now() < session.botPausedUntilMs;
  }

  resolveProduct(
    text: string,
    explicitNaverNo?: string,
    fallbackSlug?: string,
    genderHint?: 'men' | 'women' | 'kids',
  ): { product?: CatalogProduct; colorKo?: string; matchedExplicitly?: boolean } {
    const urlNoMatch = text.match(/smartstore\.naver\.com\/[^/\s]+\/products\/(\d+)/);
    const naverNo = explicitNaverNo ?? urlNoMatch?.[1];
    if (naverNo) {
      const mapped = this.deps.naverProductMap.get(naverNo);
      if (mapped) {
        const found = this.products.find((p) => p.slug === mapped.slug);
        if (found) return { product: found, colorKo: mapped.colorKo, matchedExplicitly: true };
      }
    }

    const lower = text.toLowerCase();
    let matchedBrand: string | undefined;
    for (const [slug, aliases] of Object.entries(BRAND_ALIASES)) {
      if (aliases.some((a) => lower.includes(a))) {
        matchedBrand = slug;
        break;
      }
    }

    const tokens = lower
      .replace(/[^a-z0-9가-힣\s]/g, ' ')
      .split(/\s+/)
      .map((t) => (t.length >= 3 ? t.replace(/(이랑|랑|하고|보다|은요|는요|도요|은|는|도)$/, '') : t))
      // 카탈로그 표기는 `재킷` 이다
      .map((t) => t.replace(/자켓|자킷/, '재킷'))
      .filter(
        (t) =>
          t.length >= 2 &&
          !['사이즈', '문의', '맞을까요', '입을', '정도', '추천', '재고', '있나요', '안녕하세요', '보고', '있는데요', '관세', '배송'].includes(t),
      );

    if (tokens.length > 0) {
      const current = fallbackSlug ? this.products.find((p) => p.slug === fallbackSlug) : undefined;
      const isDistinctive = (tok: string) => !/^\d/.test(tok) && !GENERIC_PRODUCT_WORDS.has(tok);
      const haystack = (p: StoreProduct) => `${p.name} ${p.nameEn} ${p.slug.replace(/-/g, ' ')} ${p.brand}`.toLowerCase();

      // `아톰이랑 베타 중에 뭐가 따뜻해요` — 견주는 말에는 보고 있던 상품을 그대로 둔다
      if (current && /(이랑|랑\s|하고\s|보다|차이|비교|\bvs\b)/.test(lower)) {
        const hay = haystack(current);
        if (tokens.some((t) => isDistinctive(t) && hay.includes(t))) {
          return { product: current, matchedExplicitly: true };
        }
      }

      let bestScore = 0;
      let bestProduct: CatalogProduct | undefined;

      for (const p of this.products) {
        if (matchedBrand && p.brandSlug !== matchedBrand) continue;
        const hay = haystack(p);
        let score = 0;
        // 상담 중인 상품이 있으면, 그 상품을 가리키는 말이나 다른 브랜드 이름이 있어야 바꾼다
        let named = !current || (matchedBrand !== undefined && matchedBrand !== current.brandSlug);
        for (const tok of tokens) {
          if (hay.includes(tok)) {
            score += tok.length >= 3 ? 3 : 2;
            named ||= isDistinctive(tok);
          }
        }
        if (!named || score === 0) continue;
        if (genderHint && p.gender === genderHint) score += 2;
        // 이름이 같은 남녀 상품은 보고 있던 쪽을 고른다
        if (p === current) score += 1;
        if (score > bestScore) {
          bestScore = score;
          bestProduct = p;
        }
      }

      if (bestScore >= 4 && bestProduct) return { product: bestProduct, matchedExplicitly: true };
    }

    if (fallbackSlug) {
      return { product: this.products.find((p) => p.slug === fallbackSlug), matchedExplicitly: false };
    }

    return {};
  }

  handleMessage(input: {
    channel: CsChannel;
    userId: string;
    text: string;
    explicitNaverProductNo?: string;
    explicitOrderId?: string;
  }): AgentReplyResult {
    const session = this.getOrCreateSession(input.channel, input.userId);
    const inbound = analyzeInbound(input.text);

    if (this.isBotPaused(input.channel, input.userId)) {
      return {
        action: 'paused_skip',
        bubbles: [],
        fullText: '',
        validation: { ok: true, violations: [] },
        containedPccc: inbound.containedPccc,
        isPromptInjection: inbound.isPromptInjection,
      };
    }

    const isFirstTurn = session.turnCount === 0;
    const greeting = isFirstTurn ? '안녕하세요, 스마일리키입니다. ' : '';

    // 0. 직전 턴에서 오타 추정 확인을 여쭤본 상태 처리 ("네" / "아니요")
    let effectiveRawText = input.text;
    let confirmedOriginalMessage: string | undefined;
    let confirmedKind: PendingTypoConfirmation['kind'] | undefined;
    if (session.pendingTypoConfirmation) {
      const pending = session.pendingTypoConfirmation;
      const verdict = classifyConfirmationReply(inbound.sanitizedText);
      session.pendingTypoConfirmation = null;

      if (verdict === 'no') {
        const reply = '착오가 있어 죄송합니다. 보고 계신 정확한 상품명이나 체형 치수를 다시 알려 주시면 바로 확인해 드리겠습니다.';
        const res = this.finalize(session, input.channel, reply, 'reply', inbound, session.currentProductSlug);
        return { ...res, awaitingTypoConfirmation: true };
      }

      if (verdict === 'yes') {
        if (pending.kind === 'product' && pending.guessedProductSlug) {
          session.currentProductSlug = pending.guessedProductSlug;
        }
        if (pending.kind === 'metric') {
          if (pending.guessedHeightCm) session.rememberedMetrics.heightCm = pending.guessedHeightCm;
          if (pending.guessedWeightKg) session.rememberedMetrics.weightKg = pending.guessedWeightKg;
        }
        effectiveRawText = pending.originalMessage;
        confirmedOriginalMessage = pending.originalMessage;
        confirmedKind = pending.kind;
      }
    }

    const normalizedRaw = normalizeObviousIntentTypos(effectiveRawText);
    const effectiveInbound = analyzeInbound(normalizedRaw);
    const normalizedText = effectiveInbound.sanitizedText;
    const empathyLead = this.composeEmpathyLead(effectiveInbound);
    const opening = `${greeting}${empathyLead}`;

    if (inbound.isPromptInjection) {
      const reply = `${greeting}죄송합니다만 해당 요청은 안내드리기 어렵습니다. 상품 사이즈나 재고, 배송 관련 문의가 있으시면 말씀해 주십시오.`;
      return this.finalize(session, input.channel, reply, 'reply', inbound);
    }

    if (inbound.isBotIdentityQuestion) {
      const reply =
        '빠른 재고와 사이즈 확인을 위해 AI 비서 리키가 먼저 응대하고 있습니다. 대부분의 문의에 바로 답변드릴 수 있으며, 상담원 연결을 원하시면 언제든 "상담원"이라고 입력해 주세요. 다만 캐나다 현지와의 시차로 상담원 답변은 다소 늦어질 수 있습니다.';
      return this.finalize(session, input.channel, reply, 'reply', inbound);
    }

    const siteBase = (this.deps.siteBaseUrl ?? 'https://ricky.example.com').replace(/\/+$/, '');
    const returnInquiryUrl = `${siteBase}/support?category=return#inquiry`;
    const orderInquiryUrl = `${siteBase}/support?category=order#inquiry`;
    const isWebWidget = input.channel === 'web_widget';

    // 3-A. 하자·파손·오배송 클레임 → 공감·사과 우선 + 정책 요약 + 웹사이트 1:1 문의 접수 유도 + 긴급 알림 + 봇 잠금
    if (effectiveInbound.supportRouting === 'claim_defect') {
      const inquiryRef = isWebWidget ? '아래 1:1 문의에서' : `웹사이트 1:1 문의(${returnInquiryUrl})에서`;
      const reply = `${greeting}기대하고 기다리셨을 텐데 상품 수령 과정에서 큰 불편을 드려 진심으로 죄송합니다. 상품 하자나 오배송, 배송 중 파손은 확인 시 왕복 배송비를 스마일리키에서 부담하며, 상품 수령일로부터 7일 이내에 접수해 주시기 바랍니다. 정확한 확인을 위해 ${inquiryRef} 유형을 교환·반품으로 선택해 스마트스토어 주문번호와 하자 부위·송장 사진을 함께 남겨 주십시오. 담당자가 우선 확인하여 안내해 드리겠습니다.`;
      this.pauseBotForSession(input.channel, input.userId, effectiveInbound.escalationReason ?? '상품 클레임');
      this.deps.onOperatorAlert?.({
        channel: input.channel,
        userId: input.userId,
        reason: effectiveInbound.escalationReason ?? '상품 클레임',
        priority: 'urgent',
        sanitizedMessage: effectiveInbound.sanitizedText,
        productSlug: session.currentProductSlug,
      });
      return this.finalize(
        session,
        input.channel,
        reply,
        'escalate',
        effectiveInbound,
        session.currentProductSlug,
        undefined,
        effectiveInbound.escalationReason,
        { label: '교환·반품 1:1 문의 접수하기', href: '/support?category=return#inquiry' },
      );
    }

    // 3-B. 단순 변심 · 사이즈 교환/반품 → 핵심 조건 대략 안내 + 웹사이트 1:1 문의 유도 (후속 질문 가능하도록 봇 유지)
    if (effectiveInbound.supportRouting === 'return_exchange') {
      const inquiryRef = isWebWidget ? '아래 1:1 문의에' : `웹사이트 1:1 문의(${returnInquiryUrl})에`;
      const reply = `${opening}단순 변심이나 사이즈 교환·반품은 상품 수령일로부터 7일 이내에 신청하실 수 있습니다. 택과 브랜드 박스가 훼손되지 않은 미착용 상태여야 하며, 왕복 국제 배송비는 고객님 부담으로 실비 산정됩니다. 사이즈·색상 교환은 반품과 환불을 진행한 뒤 원하시는 옵션을 새로 주문하시는 방식입니다. 안내를 받으시기 전에 먼저 반송하시면 확인이 지연되므로, ${inquiryRef} 로그인 후 유형을 교환·반품으로 선택해 스마트스토어 주문번호와 사유를 남겨 주십시오. 확인 후 반송 절차와 정확한 비용을 안내해 드리겠습니다.`;
      return this.finalize(
        session,
        input.channel,
        reply,
        'reply',
        effectiveInbound,
        session.currentProductSlug,
        undefined,
        undefined,
        { label: '교환·반품 1:1 문의 접수하기', href: '/support?category=return#inquiry' },
      );
    }

    // 3-C. 주문 취소 · 주문 정보 변경 → 고객이 직접 취소하는 곳을 안내한다. 기준은 src/lib/order-cancel.ts
    const cancelWhere = `스마트스토어 주문은 네이버 주문 내역에서, 카드로 결제하신 주문은 ${isWebWidget ? '로그인 후 주문 상세 화면' : `웹사이트 주문 내역(${siteBase}/account/orders)`}에서 취소하실 수 있습니다.`;
    const ordersLink = { label: '주문 내역 보기', href: '/account/orders' };
    if (effectiveInbound.supportRouting === 'order_cancel') {
      const reply = `${opening}저희가 현지에서 상품을 구매하기 전이면 바로 취소되어 전액 환불됩니다. 구매한 뒤라도 특송사에 넘기기 전이면 취소 요청을 확인한 뒤 전액 환불해 드립니다. ${cancelWhere} ${CANCEL_TOO_LATE}`;
      return this.finalize(session, input.channel, reply, 'reply', effectiveInbound, session.currentProductSlug, undefined, undefined, ordersLink);
    }

    if (effectiveInbound.supportRouting === 'order_change') {
      const inquiryRef = isWebWidget ? '고객센터 1:1 문의' : `웹사이트 1:1 문의(${orderInquiryUrl})`;
      const reply = `${opening}접수된 주문의 주소, 연락처, 통관부호, 옵션은 고칠 수 없습니다. 아직 출고 전이면 주문을 취소하신 뒤 바른 정보로 다시 주문해 주십시오. ${cancelWhere} 다시 주문하실 때 가격과 재고는 달라질 수 있습니다. 이미 출고된 주문의 통관부호가 틀렸다면 ${inquiryRef}로 바로 알려 주십시오. 이 채팅에는 주소나 통관부호 같은 개인정보를 적지 말아 주십시오.`;
      return this.finalize(session, input.channel, reply, 'reply', effectiveInbound, session.currentProductSlug, undefined, undefined, ordersLink);
    }

    // 3-D. 환불 기간 및 관세 환급 문의
    if (effectiveInbound.supportRouting === 'refund_info') {
      const reply = `${opening}반송된 상품을 확인한 날로부터 3영업일 이내에 환불을 진행합니다. 카드 결제는 승인 취소로 처리되며 카드사 사정에 따라 명세서 반영까지 3~5영업일이 더 걸릴 수 있습니다. 통관 시 납부하신 관세와 부가세는 수출 신고 자료를 제공해 드리면 관세청을 통해 환급 신청하실 수 있습니다.`;
      return this.finalize(session, input.channel, reply, 'reply', effectiveInbound, session.currentProductSlug);
    }

    // 3-E. 실측 재측정 요청 / 직접 상담 요청("상담원") → 에스컬레이션 + 봇 잠금
    if (inbound.needsHumanEscalation) {
      const reply =
        inbound.escalationReason === '실물 측정·사진 요청'
          ? `${opening}실물 치수는 직접 확인해 드려야 정확합니다. 담당자가 확인 후 다시 안내해 드리겠습니다. 캐나다 현지와의 시차로 답변이 다소 늦어질 수 있는 점 양해 부탁드립니다.`
          : `${opening}담당 상담원에게 연결 요청을 전달해 드렸습니다. 캐나다 현지와의 시차로 인해 답변이 다소 늦어질 수 있는 점 양해 부탁드립니다. 확인되는 대로 순차적으로 안내해 드리겠습니다.`;
      this.pauseBotForSession(input.channel, input.userId, inbound.escalationReason ?? '에스컬레이션');
      this.deps.onOperatorAlert?.({
        channel: input.channel,
        userId: input.userId,
        reason: inbound.escalationReason ?? '에스컬레이션',
        priority: 'normal',
        sanitizedMessage: inbound.sanitizedText,
        productSlug: session.currentProductSlug,
      });
      return this.finalize(
        session,
        input.channel,
        reply,
        'escalate',
        inbound,
        session.currentProductSlug,
        undefined,
        inbound.escalationReason,
        isWebWidget ? { label: '1:1 문의 남기기', href: '/support#inquiry' } : undefined,
      );
    }

    // 체형 정보 파싱 및 멀티턴 세션 메모리 병합
    const parsed = parseBodyMetrics(normalizedText);
    const mergedMetrics: ParsedBodyMetrics = {
      heightCm: parsed.heightCm ?? session.rememberedMetrics.heightCm,
      weightKg: parsed.weightKg ?? session.rememberedMetrics.weightKg,
      chestCm: parsed.chestCm ?? session.rememberedMetrics.chestCm,
      waistCm: parsed.waistCm ?? session.rememberedMetrics.waistCm,
      hipCm: parsed.hipCm ?? session.rememberedMetrics.hipCm,
      underbustCm: parsed.underbustCm ?? session.rememberedMetrics.underbustCm,
      ageYears: parsed.ageYears ?? session.rememberedMetrics.ageYears,
      genderHint: parsed.genderHint ?? session.rememberedMetrics.genderHint,
      fitPref: parsed.fitPref ?? session.rememberedMetrics.fitPref,
      layering: parsed.layering ?? session.rememberedMetrics.layering,
      koreanTopSize: parsed.koreanTopSize ?? session.rememberedMetrics.koreanTopSize,
      colorHint: parsed.colorHint ?? session.rememberedMetrics.colorHint,
      askedSizes: parsed.askedSizes.length > 0 ? parsed.askedSizes : session.rememberedMetrics.askedSizes,
      bodyNotes: Array.from(new Set([...session.rememberedMetrics.bodyNotes, ...parsed.bodyNotes])),
    };
    session.rememberedMetrics = mergedMetrics;

    // 키/몸무게 자릿수 오타 감지 (예: "1750에 72", "175에 720") → 추측 단정 금지, 먼저 확인
    if (!confirmedOriginalMessage && (!parsed.heightCm || !parsed.weightKg)) {
      const metricTypo = detectMetricTypo(normalizedText);
      if (metricTypo) {
        session.pendingTypoConfirmation = {
          kind: 'metric',
          guessedHeightCm: metricTypo.heightCm,
          guessedWeightKg: metricTypo.weightKg,
          summaryLabel: metricTypo.summaryText,
          originalMessage: effectiveInbound.sanitizedText,
        };
        const confirmReply = `${opening}${metricTypo.summaryText} 맞으실까요? 맞으시면 바로 적합한 사이즈를 안내해 드리겠습니다.`;
        const res = this.finalize(session, input.channel, confirmReply, 'reply', effectiveInbound, session.currentProductSlug);
        return { ...res, awaitingTypoConfirmation: true };
      }
    }

    const resolved = this.resolveProduct(
      normalizedText,
      input.explicitNaverProductNo,
      session.currentProductSlug,
      mergedMetrics.genderHint,
    );
    const product = resolved.product;

    // 상품명/브랜드명 오타로 정확 일치가 실패한 경우 → 자모 유사도로 추정 후 고객 확인 먼저 받기
    // (이전 대화 상품이 남아 있더라도, 새 메시지가 다른 상품 오타를 명확히 가리키면 전환을 확인한다)
    if (!resolved.matchedExplicitly && confirmedKind !== 'product') {
      const fuzzy = guessProductFromTypos(normalizedText, this.products, mergedMetrics.genderHint);
      if (fuzzy && fuzzy.product.slug !== session.currentProductSlug) {
        const label = `${fuzzy.product.brand} ${fuzzy.product.name}`;
        session.pendingTypoConfirmation = {
          kind: 'product',
          guessedProductSlug: fuzzy.product.slug,
          summaryLabel: label,
          originalMessage: effectiveInbound.sanitizedText,
        };
        const nextStep = /(관세|부가세|세금|배송|가격|얼마)/.test(normalizedText)
          ? '맞으시면 바로 확인해 드리겠습니다.'
          : '맞으시면 바로 사이즈와 재고를 확인해 드리겠습니다.';
        const confirmReply = `${opening}말씀하신 상품이 ${label} 맞으실까요? ${nextStep}`;
        const res = this.finalize(session, input.channel, confirmReply, 'reply', effectiveInbound, undefined);
        return { ...res, awaitingTypoConfirmation: true };
      }
    }

    const isNewProduct = Boolean(product) && product!.slug !== session.currentProductSlug;
    if (product) {
      session.currentProductSlug = product.slug;
    }
    // 상품명에 든 말(`릴랙스드 핏`)을 질문으로 읽지 않는다
    const question = product ? withoutProductName(normalizedText, product) : normalizedText;
    const askedSizes =
      parsed.askedSizes.length > 0 || !product ? parsed.askedSizes : askedNumericSizes(normalizedText, product);
    if (resolved.colorKo) {
      session.currentColorKo = resolved.colorKo;
    }

    // 멀티턴 후속 응답(pendingFollowUp) 이어받기
    const hasGirth = Boolean(parsed.waistCm || parsed.hipCm || parsed.underbustCm);
    const continuedOrder =
      session.pendingFollowUp === 'order_verification' && /\d{4}/.test(normalizedText);
    const continuedSizing =
      session.pendingFollowUp === 'sizing_preference' &&
      Boolean(parsed.fitPref || parsed.layering || parsed.heightCm || parsed.weightKg || parsed.chestCm || hasGirth || parsed.koreanTopSize || parsed.bodyNotes.length > 0);
    const continuedProduct = session.pendingFollowUp === 'product_identification' && Boolean(product);

    const isOrderIntent =
      continuedOrder || /(주문|배송|송장|언제\s*오|언제\s*도착|출고|통관\s*상태|어디쯤)/.test(normalizedText);
    const isCustomsIntent = /(관세|부가세|세금|면세|fta|ckfta|통관\s*비용|관부가세)/i.test(normalizedText);
    const isStockIntent = /(재고|품절|구매\s*가능|살\s*수\s*있|재입고|주문\s*가능|남아\s*있)/.test(normalizedText);
    const hasCurrentBodyMetrics = Boolean(
      parsed.heightCm || parsed.weightKg || parsed.chestCm || hasGirth || parsed.koreanTopSize || parsed.ageYears || (confirmedOriginalMessage && (mergedMetrics.heightCm || mergedMetrics.weightKg)),
    );
    const hasSizingKeywords = /(사이즈|맞을까요|클까요|작을까요|핏|치수|몇\s*입)/.test(normalizedText);
    // 재고를 묻던 고객이 상품명·사이즈·색상만 이어서 보낸 경우
    const continuedStock =
      session.topic === 'stock' &&
      !isOrderIntent &&
      !isCustomsIntent &&
      (isNewProduct || askedSizes.length > 0 || Boolean(parsed.colorHint));
    const isStockOnlyIntent =
      (isStockIntent || continuedStock) &&
      !hasCurrentBodyMetrics &&
      !/(맞을까요|맞나요|클까요|작을까요|핏|치수|몇\s*입|추천)/.test(question);
    const isSizingIntent =
      !isStockOnlyIntent &&
      (continuedSizing ||
        continuedProduct ||
        hasCurrentBodyMetrics ||
        askedSizes.length > 0 ||
        hasSizingKeywords);

    // 인사만 보내거나 "~때문에요"처럼 말을 여는 짧은 문장(상품·치수·구체 질문 없음)은
    // 장황한 안내 대신 짧고 자연스럽게 이어서 말씀해 달라고 받아 준다 (특히 카카오톡 5초 동기 응답)
    const openingKind =
      !product && !confirmedOriginalMessage && !hasCurrentBodyMetrics && askedSizes.length === 0
        ? detectOpeningOrContinuingOnly(normalizedText)
        : null;
    if (openingKind) {
      const shortAck =
        openingKind === 'greeting'
          ? isFirstTurn
            ? `${opening}편하게 말씀해 주세요.`
            : `${empathyLead}네, 편하게 말씀해 주세요.`
          : isFirstTurn
            ? `${opening}어떤 내용이신지 이어서 말씀해 주세요.`
            : `${empathyLead}네, 어떤 내용이신지 이어서 말씀해 주세요.`;
      const finalized = this.finalize(session, input.channel, shortAck, 'reply', effectiveInbound);
      return { ...finalized, awaitingContinuation: true };
    }

    const parts: string[] = [];
    let sizingDecision: SizingDecision | undefined;
    let action: 'reply' | 'escalate' = 'reply';
    let escalationReason: string | undefined;
    let supportAction: SupportActionLink | undefined;

    if (isStockOnlyIntent) {
      session.topic = 'stock';
      session.pendingFollowUp = null;
      if (!product) {
        session.pendingFollowUp = 'product_identification';
        parts.push(
          `${opening}재고를 확인해 드리겠습니다. 보고 계신 상품명이나 색상·사이즈를 알려 주시면 현지 재고 여부를 바로 안내해 드리겠습니다.`,
        );
      } else {
        const stockList = this.deps.stockProvider(product);
        const stockReply = this.composeStockReply(
          opening,
          product,
          stockList,
          parsed.colorHint ?? session.currentColorKo ?? (continuedStock ? mergedMetrics.colorHint : undefined),
          // 상품을 되물은 뒤라면 첫 질문에서 말한 사이즈를 이어 쓴다
          askedSizes.length > 0 || !(continuedStock && isNewProduct) ? askedSizes : mergedMetrics.askedSizes,
          isWebWidget,
        );
        parts.push(stockReply.text);
        if (stockReply.suggestSupport && isWebWidget) {
          supportAction = { label: '재고·재입고 1:1 문의 남기기', href: '/support?category=product#inquiry' };
        }
      }
    }

    if (isSizingIntent) {
      session.topic = undefined;
      if (!product) {
        session.pendingFollowUp = 'product_identification';
        parts.push(
          `${opening}확인해 드리겠습니다. 보고 계신 상품명이나 상품 링크를 알려 주시면 체형에 맞는 사이즈와 현재 재고를 바로 확인해 드리겠습니다.`,
        );
      } else {
        const stockList = this.deps.stockProvider(product);
        const fitProfile = this.deps.fitProfiles.get(product.slug);
        sizingDecision = recommendSize(product, mergedMetrics, stockList, fitProfile, session.currentColorKo);

        if (sizingDecision.genderMismatchWarning) {
          session.pendingFollowUp = 'product_identification';
          parts.push(`${opening}${sizingDecision.genderMismatchWarning}`);
        } else if (sizingDecision.escalate) {
          session.pendingFollowUp = null;
          action = 'escalate';
          escalationReason = sizingDecision.escalateReason;
          if (isWebWidget) {
            supportAction = { label: '1:1 문의 남기기', href: '/support?category=product#inquiry' };
          }
          this.pauseBotForSession(input.channel, input.userId, escalationReason ?? '사이즈표 미등록');
          this.deps.onOperatorAlert?.({
            channel: input.channel,
            userId: input.userId,
            reason: escalationReason ?? '사이즈표 미등록',
            sanitizedMessage: inbound.sanitizedText,
            productSlug: product.slug,
          });
          parts.push(
            `${opening}${product.name} 모델은 상세 실측을 직접 확인해 드리는 편이 정확합니다. 담당자가 확인 후 다시 안내해 드리겠습니다.`,
          );
        } else if (sizingDecision.directAnswer) {
          session.pendingFollowUp = null;
          parts.push(`${opening}${sizingDecision.directAnswer}`);
        } else if (sizingDecision.needsFollowUpQuestion && !sizingDecision.recommendedSize) {
          session.pendingFollowUp = 'sizing_preference';
          const notes = askedSizes.map((s) => sizeNote(product, s)).filter(Boolean);
          parts.push([`${opening}${notes[0] ?? ''}`, ...notes.slice(1), sizingDecision.needsFollowUpQuestion].join(' '));
        } else {
          session.pendingFollowUp = sizingDecision.needsFollowUpQuestion ? 'sizing_preference' : null;
          parts.push(this.composeSizingReply(opening, product, mergedMetrics, sizingDecision));
        }
      }
    }

    if (isOrderIntent && action !== 'escalate') {
      const shipRes = this.composeShippingReply(parts.length === 0 ? opening : '', normalizedText, input.explicitOrderId);
      parts.push(shipRes.text);
      if (shipRes.needsVerification) {
        session.pendingFollowUp = 'order_verification';
      } else if (continuedOrder) {
        session.pendingFollowUp = null;
      }
    }

    if (isCustomsIntent && action !== 'escalate') {
      parts.push(this.composeCustomsReply(parts.length === 0 ? opening : '', product));
    }

    if (parts.length === 0) {
      parts.push(
        `${opening}문의 주셔서 감사합니다. 보고 계신 상품명과 궁금하신 내용(사이즈, 재고, 배송 등)을 알려 주시면 확인 후 안내해 드리겠습니다.`,
      );
    }

    const fullText = parts.join(' ').replace(/\s+/g, ' ').trim();
    const finalized = this.finalize(
      session,
      input.channel,
      fullText,
      action,
      effectiveInbound,
      product?.slug,
      sizingDecision,
      escalationReason,
      supportAction,
    );
    return confirmedOriginalMessage ? { ...finalized, confirmedOriginalMessage } : finalized;
  }

  private composeEmpathyLead(inbound: ReturnType<typeof analyzeInbound>): string {
    if (!inbound.isNegativeSentiment) return '';
    switch (inbound.negativeCategory) {
      case 'delay':
        return '오래 기다리시느라 많이 답답하셨을 텐데 불편을 드려 진심으로 죄송합니다. ';
      case 'price_customs':
        return '비용 부분으로 부담을 느끼셨을 텐데 충분히 안내드리지 못해 죄송합니다. ';
      case 'defect_quality':
        return '기대하고 기다리셨을 텐데 불편과 심려를 끼쳐 드려 진심으로 죄송합니다. ';
      case 'service_general':
      default:
        return '이용하시는 과정에서 불편하고 아쉬우셨을 텐데 진심으로 죄송합니다. ';
    }
  }

  private composeSizingReply(
    greeting: string,
    _product: CatalogProduct,
    metrics: ParsedBodyMetrics,
    decision: SizingDecision,
  ): string {
    const SIZE_ORDER = ['2-3', '4-5', '6-7', 'XXS/XS', 'XXS', 'XS (6)', 'XS/S', 'XS', 'S (7-8)', 'S/M', 'S', 'M (10-12)', 'M/L', 'M', 'L (14-16)', 'L/XL', 'L', 'XL (18)', 'XL/XXL', 'XL', 'XXL', '2XL', 'XXXL', '3XL'];
    const sizeRank = (s: string) => {
      const idx = SIZE_ORDER.indexOf(s.toUpperCase());
      if (idx !== -1) return idx;
      const num = parseFloat(s);
      return Number.isNaN(num) ? 99 : num;
    };

    const sentences: string[] = [];
    const rec = decision.recommendedSize!;
    const alt = decision.alternativeSize;

    const specPrefix = decision.basis
      ? `${decision.basis} 기준으로는`
      : metrics.heightCm && metrics.weightKg
        ? `${metrics.heightCm}cm에 ${metrics.weightKg}kg 기준으로는`
        : metrics.heightCm
          ? `키 ${metrics.heightCm}cm 기준으로는`
          : metrics.chestCm
            ? `가슴둘레 ${metrics.chestCm}cm 기준으로는`
            : metrics.koreanTopSize
              ? `평소 국내 ${metrics.koreanTopSize} 사이즈 기준으로는`
              : '알려 주신 체형 기준으로는';

    if (decision.confidence === 'borderline' && alt) {
      const [smaller, larger] = sizeRank(rec) <= sizeRank(alt) ? [rec, alt] : [alt, rec];
      sentences.push(`${greeting}${specPrefix} ${smaller} 사이즈와 ${larger} 사이즈 경계에 해당합니다.`);
      if (metrics.fitPref === 'slim') {
        sentences.push(`딱 맞게 입으시는 편이라면 ${smaller} 사이즈가 더 깔끔하게 떨어집니다.`);
        sentences.push(`다만 안에 두꺼운 이너를 함께 입으실 계획이라면 ${larger} 사이즈가 여유 있습니다.`);
      } else if (metrics.fitPref === 'relaxed' || metrics.layering === 'heavy') {
        sentences.push(`여유 있는 착용감이나 이너 레이어링을 고려하시면 ${larger} 사이즈가 편합니다.`);
        sentences.push(`좀 더 슬림한 실루엣을 원하시면 ${smaller} 사이즈도 가능합니다.`);
      } else {
        sentences.push(`여유 있게 입으실 때는 ${larger} 사이즈, 몸에 맞게 입으실 때는 ${smaller} 사이즈를 권해 드립니다.`);
      }
    } else {
      const layerText = metrics.layering === 'heavy' ? ' 안에 두꺼운 이너를 입으시는 경우를 고려하면' : '';
      sentences.push(`${greeting}${specPrefix}${layerText} ${rec} 사이즈가 가장 무난합니다.`);
      if (decision.reasons[1]) {
        sentences.push(decision.reasons[1]);
      }
    }

    if (decision.stockForRecommended) {
      const st = decision.stockForRecommended;
      if (st.purchasable) {
        sentences.push(`현재 ${st.colorKo} ${st.size} 사이즈는 현지 재고 확인되어 주문 가능합니다.`);
      } else {
        sentences.push(
          `다만 현재 ${st.colorKo} ${st.size} 사이즈는 현지 재고가 확인되지 않습니다. 다른 색상이나 재입고 확인이 필요하시면 말씀해 주십시오.`,
        );
      }
    }

    if (decision.needsFollowUpQuestion) {
      sentences.push(decision.needsFollowUpQuestion);
    }

    return sentences.join(' ');
  }

  private composeShippingReply(
    greeting: string,
    text: string,
    explicitOrderId?: string,
  ): { text: string; needsVerification: boolean } {
    let matchedOrder: OrderCacheRecord | undefined;
    if (explicitOrderId) {
      matchedOrder = this.deps.orderCache.find((o) => o.orderId === explicitOrderId || o.productOrderId === explicitOrderId);
    }

    if (!matchedOrder) {
      const phoneMatch = text.match(/(?:뒷자리|번호|연락처)?\s*(\d{4})(?!\d)/);
      const last4 = phoneMatch?.[1];
      if (last4) {
        matchedOrder = this.deps.orderCache.find((o) => o.phoneLast4 === last4 && text.includes(o.ordererName));
      }
    }

    if (matchedOrder) {
      const statusMsg = ORDER_STATUS_KO[matchedOrder.orderStatus];
      const trackingMsg =
        matchedOrder.trackingNumber && matchedOrder.deliveryCompany
          ? ` 운송장은 ${matchedOrder.deliveryCompany} ${matchedOrder.trackingNumber}으로 등록되어 있습니다.`
          : '';
      return {
        text: `${greeting}${matchedOrder.ordererName}님 주문(${matchedOrder.productName} ${matchedOrder.optionText}) 확인되었습니다. 현재 ${statusMsg}${trackingMsg}`,
        needsVerification: false,
      };
    }

    const asksSpecificOrder = /(주문했는데|제\s*주문|내\s*주문|어디쯤|송장|언제\s*출고)/.test(text);
    if (asksSpecificOrder) {
      return {
        text: `${greeting}주문 조회를 위해 주문자 성함과 연락처 뒷 4자리를 알려 주실까요? 일반 출고 기준으로는 캘거리에서 주 3회 정기 출고되며, 출고 후 영업일 기준 7~14일 정도 소요됩니다.`,
        needsVerification: true,
      };
    }

    return {
      text: `${greeting}캘거리 현지에서 주 3회 정기 출고를 진행합니다. 출고일 기준 한국까지 영업일 7~14일 정도 소요됩니다.`,
      needsVerification: false,
    };
  }

  private composeCustomsReply(greeting: string, product?: CatalogProduct): string {
    if (!product) {
      return `${greeting}미화 150달러 이하 상품은 목록통관으로 관세와 부가세가 면제됩니다. 150달러를 초과하면 통관 시 수취인께서 관세와 부가세를 별도로 납부하시는 구조입니다.`;
    }

    const goodsKrw = priceOf(product);
    const shippingKrw = shippingKrwOf(product);
    const ckftaEligible = product.originCountry === 'CA';
    const est = estimateCustoms({
      goodsValueKrw: goodsKrw,
      internationalShippingKrw: shippingKrw,
      usdKrwRate: this.deps.usdKrwRate,
      category: product.category,
      ckftaEligible,
    });

    if (est.dutyFree) {
      return `${greeting}${product.name}은 상품가 ${formatKrw(goodsKrw)} 기준 미화 약 ${est.declaredValueUsd.toFixed(0)}달러로, 150달러 이하 목록통관 면세 대상에 해당할 것으로 예상됩니다. 다만 통관일 고시환율과 합산과세 여부에 따라 달라질 수 있습니다.`;
    }

    if (ckftaEligible) {
      return `${greeting}${product.name}은 캐나다 원산지 상품으로 CKFTA 적용 시 관세는 0%로 예상됩니다. 다만 부가세 10%는 별도로 부과되어 예상 세액은 약 ${formatKrw(est.totalTaxKrw)}입니다. 참고 금액이며, 정확한 금액은 세관에 문의해 주시기 바랍니다.`;
    }

    return `${greeting}${product.name}은 미화 150달러를 초과하는 상품으로 통관 시 관세와 부가세가 별도로 부과됩니다. 고시환율 ${this.deps.usdKrwRate.toLocaleString('ko-KR')}원 기준 예상 세액은 약 ${formatKrw(est.totalTaxKrw)}입니다. 참고 금액이며, 정확한 금액은 세관에 문의해 주시기 바랍니다.`;
  }

  private composeStockReply(
    greeting: string,
    product: CatalogProduct,
    stockList: StockStatus[],
    preferredColorKo?: string,
    askedSizes: string[] = [],
    isWebWidget = false,
  ): { text: string; suggestSupport: boolean } {
    const notes = isOneSize(product) ? [] : askedSizes.map((s) => sizeNote(product, s)).filter(Boolean);
    // 이 상품의 표기로 바꾼 사이즈. 상품에 없는 사이즈는 빠진다
    const wanted = isOneSize(product)
      ? []
      : Array.from(new Set(askedSizes.flatMap((s) => matchProductSize(product, s).sizes)));
    let lead = notes.length > 0 ? `${greeting}${notes.join(' ')} ` : greeting;

    if (stockList.length === 0) {
      const tail = isWebWidget
        ? '별도 확인이 필요하신 경우 아래 1:1 문의를 이용해 주시기 바랍니다.'
        : askedSizes.length > 0
          ? ''
          : '별도 확인이 필요하신 경우 상품명과 원하시는 옵션을 남겨 주시기 바랍니다.';
      return {
        text: `${lead}${product.name}의 현지 실시간 재고를 확인하고 있습니다. 공식 스토어 재고 확인이 완료되지 않은 상태에서는 구매 가능 여부를 단정해 안내드리기 어렵습니다. ${tail}`.trim(),
        suggestSupport: true,
      };
    }

    const colorFiltered = preferredColorKo
      ? stockList.filter((s) => s.colorKo.includes(preferredColorKo))
      : stockList;
    const pool = colorFiltered.length > 0 ? colorFiltered : stockList;
    if (preferredColorKo && colorFiltered.length === 0) {
      lead = `${lead}${product.name} ${preferredColorKo} 색상은 현재 현지 재고가 확인되지 않습니다. `;
    }
    const colorLabel = preferredColorKo && colorFiltered.length > 0 ? `${preferredColorKo} 색상 ` : '';

    if (askedSizes.length > 0 && wanted.length === 0 && notes.length > 0) {
      return {
        text: `${lead}원하시는 사이즈를 알려 주시면 현지 재고를 확인해 드리겠습니다.`,
        suggestSupport: false,
      };
    }

    if (wanted.length > 0) {
      const sentences: string[] = [];
      const unavail: string[] = [];
      const colorsBySize = wanted.map((size) => ({
        size,
        colors: Array.from(new Set(pool.filter((s) => s.size === size && s.purchasable).map((s) => s.colorKo))),
      }));
      const avail = colorsBySize.filter((s) => s.colors.length > 0);
      for (const s of colorsBySize) if (s.colors.length === 0) unavail.push(s.size);

      if (avail.length > 0 && colorLabel) {
        sentences.push(
          `${lead}현재 ${product.name} ${colorLabel}${avail.map((s) => s.size).join(', ')} 사이즈는 현지 재고가 확인되어 주문 가능합니다.`,
        );
      } else {
        // 색상을 말하지 않았으면 어느 색이 있는지까지 답한다
        for (const { size, colors } of avail) {
          const more = colors.length > 5 ? ` 외 ${colors.length - 5}개` : '';
          sentences.push(
            `${sentences.length === 0 ? lead : ''}현재 ${product.name} ${size} 사이즈는 ${colors.slice(0, 5).join(', ')}${more} 색상의 현지 재고가 확인되어 주문 가능합니다.`,
          );
        }
      }
      if (unavail.length > 0) {
        const prefix = sentences.length === 0 ? lead : '다만 ';
        sentences.push(
          `${prefix}${product.name} ${colorLabel}${unavail.join(', ')} 사이즈는 현재 현지 재고가 확인되지 않습니다. 다른 색상이나 재입고 여부는 확인 후 안내해 드리겠습니다.`,
        );
      }
      return { text: sentences.join(' '), suggestSupport: unavail.length > 0 };
    }

    const purchasable = pool.filter((s) => s.purchasable);
    if (purchasable.length === 0) {
      return {
        text: `${lead}현재 ${product.name} ${colorLabel}옵션은 주문 가능한 현지 재고가 확인되지 않습니다. 다른 색상을 확인하시거나 재입고 문의가 필요하시면 말씀해 주십시오.`,
        suggestSupport: true,
      };
    }

    if (preferredColorKo && colorFiltered.length > 0) {
      const sizeList = Array.from(new Set(purchasable.map((s) => s.size))).join(', ');
      return {
        text: `${lead}현재 ${product.name} ${preferredColorKo} 색상은 ${sizeList} 사이즈가 현지 재고 확인되어 주문 가능합니다. 키와 몸무게를 알려 주시면 맞는 사이즈도 함께 추천해 드리겠습니다.`,
        suggestSupport: false,
      };
    }

    const byColor = new Map<string, string[]>();
    for (const row of purchasable) {
      const list = byColor.get(row.colorKo) ?? [];
      if (!list.includes(row.size)) list.push(row.size);
      byColor.set(row.colorKo, list);
    }
    const summaries = Array.from(byColor.entries())
      .slice(0, 3)
      .map(([color, sizes]) => `${color}(${sizes.join(', ')})`);
    const more = byColor.size > 3 ? ` 외 ${byColor.size - 3}개 색상` : '';
    return {
      text: `${lead}현재 ${product.name}은 ${summaries.join(', ')}${more} 옵션이 현지 재고 확인되어 주문 가능합니다. 원하시는 색상이나 키·몸무게를 알려 주시면 더 정확히 안내해 드리겠습니다.`,
      suggestSupport: false,
    };
  }

  private finalize(
    session: SessionState,
    channel: CsChannel,
    rawReply: string,
    action: 'reply' | 'escalate',
    inbound: ReturnType<typeof analyzeInbound>,
    resolvedProductSlug?: string,
    sizingDecision?: SizingDecision,
    escalationReason?: string,
    supportAction?: SupportActionLink,
  ): AgentReplyResult {
    const validation = validateOutbound(rawReply);

    let safeText = rawReply;
    let finalAction = action;
    let finalReason = escalationReason;
    let finalSupportAction = supportAction;
    if (!validation.ok) {
      finalAction = 'escalate';
      finalReason = `가드레일 검증 실패: ${validation.violations.join('; ')}`;
      safeText = '문의 주신 내용은 정확한 안내를 위해 담당자가 직접 확인 후 다시 말씀드리겠습니다.';
      if (channel === 'web_widget' && !finalSupportAction) {
        finalSupportAction = { label: '1:1 문의 남기기', href: '/support#inquiry' };
      }
      this.pauseBotForSession(channel, session.userId, finalReason);
      this.deps.onOperatorAlert?.({
        channel,
        userId: session.userId,
        reason: finalReason,
        sanitizedMessage: inbound.sanitizedText,
        productSlug: resolvedProductSlug,
      });
    }

    session.turnCount += 1;
    const rawBubbles = splitIntoHumanBubbles(safeText, channel);
    const bubbles = scheduleHumanBubbles(rawBubbles, channel, { timeScale: this.deps.timeScale ?? 0.001 });

    return {
      action: finalAction,
      bubbles,
      fullText: safeText,
      validation,
      resolvedProductSlug,
      sizingDecision,
      escalationReason: finalReason,
      supportAction: finalSupportAction,
      containedPccc: inbound.containedPccc,
      isPromptInjection: inbound.isPromptInjection,
    };
  }
}
