import { priceRange } from '@/lib/live-price';
import { allProducts, priceOf, shippingKrwOf, type CatalogProduct, type StoreProduct } from '@/lib/catalog';
import { CUSTOMS_USD_KRW } from '@/lib/checkout';
import { estimateCustoms } from '@/lib/customs';
import { formatCell, sizeChartFor } from '@/lib/size-charts';
import type { AgentReplyResult } from './agent-core';
import { scheduleHumanBubbles, splitIntoHumanBubbles, type CsChannel } from './humanizer';
import { CANCEL_TOO_LATE } from '@/lib/order-cancel';
import { DEFECT_AFTER_WINDOW, EXCHANGE_AS_REORDER } from '@/lib/returns-policy';
import { analyzeInbound, maskPersonalInfo, validateOutbound } from './policy-guard';
import type { ParsedBodyMetrics, SizingDecision, StockStatus } from './sizing-engine';

/**
 * Gemini API 기반 하이브리드 CS 응답 생성기.
 *
 * 설계 원칙:
 * 1. 서버의 결정론적 엔진(`CsAgentCore`)이 먼저 팩트(실시간 `store_variants` 재고,
 *    공식 사이즈표 치수, 관세 계산, 정책)와 보안 검사(PCCC 마스킹, 인젝션, 클레임 에스컬레이션)를 완료한다.
 * 2. 하드 가드레일(인젝션·클레임·봇 정체 질문·에스컬레이션)은 LLM을 거치지 않고 결정론적 응답을 즉시 반환한다.
 * 3. 일반 상담·사이즈·재고·상품 비교·착용감·배송/관세 질문은 검증된 팩트만 프롬프트에 주입해
 *    `gemini-3.5-flash-lite` 가 사람 상담원처럼 자연스러운 합쇼체로 작성한다.
 * 4. 응답 직전 `validateOutbound()`로 합쇼체·금지어·원가·PCCC·이모지·느낌표를 최종 검증하고,
 *    API 키 미설정·타임아웃·오류·검증 실패 시 결정론적 응답으로 무중단 폴백한다.
 */

export type ChatHistoryTurn = {
  role: 'user' | 'assistant';
  text: string;
};

export type GeminiHybridInput = {
  channel: CsChannel;
  userMessage: string;
  baseResult: AgentReplyResult;
  turnCountBefore: number;
  product?: CatalogProduct;
  colorKo?: string;
  stockList?: StockStatus[];
  rememberedMetrics?: ParsedBodyMetrics;
  history?: ChatHistoryTurn[];
  usdKrwRate?: number;
  products?: StoreProduct[];
};

export type GeminiHybridOptions = {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  timeScale?: number;
};

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash-lite'];
/** 2026-12-01 에 종료된 모델. Netlify 의 GEMINI_CS_MODEL 에 남아 있어도 404 대신 기본 모델로 답한다 */
const RETIRED_GEMINI_MODELS = new Set(['gemini-2.5-flash']);

/** 404 발생 시 `/v1beta/models` 로 자동 탐색한 활성 Flash 모델 캐시 (인스턴스 단위) */
let discoveredFlashModel: string | null = null;

export function resetDiscoveredGeminiModelForTest(): void {
  discoveredFlashModel = null;
}

const EXCLUDED_MODEL_SUBSTRINGS = [
  'embedding',
  'imagen',
  'veo',
  'tts',
  'audio',
  'image',
  'live',
  'robotics',
  'computer-use',
  'deep-research',
  'gemma',
];

async function discoverActiveFlashModel(
  apiKey: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<string | null> {
  try {
    const res = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(Math.min(timeoutMs, 2500)),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      models?: { name?: string; supportedGenerationMethods?: string[] }[];
    };
    const candidates = (json.models ?? [])
      .filter((m) => {
        if (!m.name) return false;
        if (!m.supportedGenerationMethods?.includes('generateContent')) return false;
        const lower = m.name.toLowerCase();
        if (!lower.includes('gemini')) return false;
        if (EXCLUDED_MODEL_SUBSTRINGS.some((ex) => lower.includes(ex))) return false;
        return true;
      })
      .map((m) => m.name!.replace(/^models\//, ''));

    if (candidates.length === 0) return null;

    // 가장 빠르고 저렴한 flash-lite → flash → 기타 gemini 순으로 최신 버전 우선 선택
    const score = (name: string): number => {
      const lower = name.toLowerCase();
      let s = 0;
      if (lower.includes('flash-lite')) s += 300;
      else if (lower.includes('flash')) s += 200;
      else s += 50;
      if (lower.includes('latest')) s += 30;
      if (lower.includes('preview') || lower.includes('exp')) s -= 20;
      const ver = lower.match(/gemini-(\d+(?:\.\d+)?)/)?.[1];
      if (ver) s += parseFloat(ver) * 10;
      return s;
    };

    candidates.sort((a, b) => score(b) - score(a));
    return candidates[0] ?? null;
  } catch {
    return null;
  }
}

const SYSTEM_INSTRUCTION = [
  '당신은 캐나다 알버타주 캘거리 현지에서 공식 스토어 상품을 직접 구매해 한국으로 발송하는 셀렉트 리테일 브랜드 RICKY(스마일리키)의 AI 비서 리키입니다.',
  '',
  '[말투 및 형식 규칙 — 반드시 준수]',
  '1. 기본 말투는 차분하고 정중한 합쇼체(~습니다, ~입니다, ~드리겠습니다)를 유지합니다. 다만 확인 질문이나 짧은 요청처럼 합쇼체로 쓰면 지나치게 길어지거나 딱딱해지는 문장(예: "말씀하신 상품이 베타 재킷 맞으실까요?", "키와 몸무게를 알려 주실까요?", "편하게 말씀해 주세요.")은 간결하고 자연스러운 존댓말(~실까요?, ~나요?, ~주세요)로 대체할 수 있습니다. 답변 전체가 해요체로 기울거나 가벼운 구어체(~거든요, ~잖아요, ~맞죠, ~할게요, ~네요)는 절대 사용하지 않습니다.',
  '2. 이모지, 느낌표(!), 마크다운 서식(**, ##, -, *, 번호 목록)은 절대 사용하지 않습니다.',
  '3. 다음 금지어를 절대 사용하지 않습니다: 구매대행, 대행 수수료, 관세 폭탄, 세금 폭탄, 최저가, 초특가, 마감 임박, 100% 정품 보장, 완전 면세.',
  '4. 원가, 매입가(CAD), 마진율, 개인통관고유부호(P+12자리) 원문은 절대 언급하거나 되풀이하지 않습니다.',
  '5. 답변은 2~5문장 내외로 간결하게 작성하며, 질문의 핵심부터 바로 답합니다.',
  '6. 첫 턴(turn=0)에만 "안녕하세요, 스마일리키입니다."로 시작하고, 이어지는 대화(turn>=1)에서는 인사말을 반복하지 않습니다.',
  '7. 사이즈·숫자·단위는 자료에 적힌 그대로 씁니다. 예: S 사이즈, 6 사이즈, 162cm, 51kg, 1:1 문의. 한글로 풀어 쓰지 않습니다. 세금 이름은 부가세입니다.',
  '8. 고객이 배송 지연, 품절, 가격·배송비·관세 부담, 품질 불만, 답변 지연, 실망·불편·답답함 등 부정적인 질문이나 감정을 표현하면, 변명이나 정책 설명보다 먼저 고객의 입장에 진심으로 공감하고 정중하게 사과하는 한 문장으로 답변을 시작합니다. 예: "오래 기다리시느라 많이 답답하셨을 텐데 불편을 드려 진심으로 죄송합니다.", "원하시는 옵션을 바로 만나보지 못해 아쉬우셨을 텐데 불편을 드려 죄송합니다."',
  '9. 고객 메시지에 오타나 띄어쓰기 오류, 불명확한 약어가 있으면 대화 맥락과 제공된 카탈로그·정책 자료를 바탕으로 의도를 추정합니다. 상품명·체형 치수처럼 오해 시 안내가 달라질 수 있는 핵심 정보는 추측으로 단정하지 말고 "말씀하신 상품이 ~ 맞으실까요?"처럼 간결하게 먼저 확인을 여쭙습니다. 단순 받침·조사 오타처럼 의도가 명백한 경우는 번거롭게 되묻지 않고 바로 안내합니다.',
  '',
  '[사실 기반 응답 규칙 — 환각 금지]',
  '1. 제공된 [실시간 재고]에 없는 옵션이나 "실시간 재고 미확인" 상태인 상품은 절대 "재고 있습니다" 또는 "주문 가능합니다"라고 말하지 않습니다.',
  '2. 제공된 [공식 사이즈표]와 [사이즈 엔진 분석] 수치를 우선 근거로 삼아 체형·이너·어깨/팔 길이 등 고객의 세부 질문에 사람처럼 자연스럽게 조언합니다.',
  '3. 제공된 카탈로그에 없는 상품이나 확인할 수 없는 주문번호별 실시간 배송 상태는 지어내지 말고, 확인이 필요한 사항은 웹사이트 1:1 문의를 안내합니다.',
  '4. [사이즈 엔진 분석]에 추천 사이즈가 없으면 키·몸무게만으로 사이즈를 짐작해 권하지 않고, 추가 확인 포인트에 적힌 치수를 묻습니다.',
  '5. 구매·발송이 진행 중이라거나 관세를 어디에 어떻게 내는지처럼 제공되지 않은 사실을 덧붙이지 않습니다. 제공된 자료로 답이 끝나면 거기서 마칩니다.',
  '',
  '[RICKY 공식 운영 정책]',
  '- 취급 브랜드: Arc\'teryx(아크테릭스), Canada Goose(캐나다구스), Nobis(노비스), Polo Ralph Lauren(폴로 랄프로렌), lululemon(룰루레몬), Alo(알로), Coach(코치), Tumi(투미) 등 캐나다 공식 온라인·오프라인 스토어 상품을 직접 구매해 판매합니다. 특정 한 브랜드만 취급한다고 말하지 않습니다.',
  '- 구매·정품: 캐나다 공식 스토어 직접 구매, 출고 전 실물 택·시리얼·사이즈 라벨·봉제 무보정 검수 촬영, 공식 스토어 구매 인보이스 동봉.',
  '- 출고·배송: 캘거리 현지 주 3회 정기 출고, 출고 후 한국 자택까지 영업일 기준 7~14일 소요.',
  '- 관세·부가세(DDU): 판매가 미포함. 미화 150달러 이하 목록통관 면세(배송비 제외 기준), 150달러 초과 시 상품가+국제운임 합계에 관세·부가세 부과(통관 시 수취인 납부). 예상 세액은 참고 금액이며 정확한 금액은 세관에 문의하도록 안내하고, 확정된 금액처럼 말하지 않음. 캐나다 원산지(CKFTA)는 관세 0%이며 부가세 10%만 부과.',
  // 기준은 src/lib/returns-policy.ts
  `- 교환·반품: 단순 변심·사이즈·색상 교환은 수령일로부터 7일 이내 미착용·택/브랜드 박스 훼손 없음 조건, 왕복 국제배송비 실비 고객 부담. ${EXCHANGE_AS_REORDER} 상품 하자·오배송·배송 중 파손도 수령일로부터 7일 이내 접수로 안내하고 왕복 배송비는 RICKY 부담. 7일이 지난 하자·오배송 문의는 거절하지 말고 다음 기준을 안내: ${DEFECT_AFTER_WINDOW} 사전 접수 없이 먼저 반송하지 않도록 웹사이트 1:1 문의를 안내.`,
  // 기준은 src/lib/order-cancel.ts
  '- 주문 취소: RICKY가 현지에서 상품을 구매하기 전이면 바로 취소·전액 환불, 구매 후 특송사 인계 전이면 취소 요청을 확인한 뒤 전액 환불. 스마트스토어 주문은 네이버 주문 내역에서, 카드 결제 주문은 웹사이트 주문 상세 화면에서 고객이 직접 취소.',
  `- 특송사 인계 후: ${CANCEL_TOO_LATE}`,
  '- 주문 정보 변경: 접수된 주문의 주소·연락처·통관부호·옵션은 고칠 수 없으므로 취소 후 재주문을 안내. 대신 바꿔 주겠다고 약속하지 않으며, 채팅에 개인정보를 적어 달라고 하지 않음. 출고 후 통관부호 오류만 웹사이트 1:1 문의로 안내.',
  '- 상담원 연결: 대부분의 문의는 AI 비서 리키가 바로 안내하며, 직접 상담이 필요한 경우 "상담원"이라고 입력하도록 안내. 다만 캐나다 현지와의 시차로 상담원 답변은 다소 늦어질 수 있음을 함께 안내.',
  '- 상담 시간: 평일 한국 시간 10:00~15:00 (주말 및 캐나다·한국 공휴일 휴무).',
].join('\n');

function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

function summarizeSizeChart(product: CatalogProduct): string {
  const chart = sizeChartFor(product);
  if (!chart) return '공식 사이즈표 미등록';
  const header = `${chart.rowHeader ?? '사이즈'} | ${chart.columns.join(' | ')}`;
  const rows = chart.rows
    .slice(0, 8)
    .map((r) => `${r.size}: ${r.cells.map((c, idx) => `${chart.columns[idx]} ${formatCell(c)}`).join(', ')}`);
  const notes = chart.notes.length > 0 ? `참고: ${chart.notes.slice(0, 2).join(' / ')}` : '';
  return [header, ...rows, notes].filter(Boolean).join('\n');
}

function summarizeStock(stockList: StockStatus[] | undefined, colorKo?: string): string {
  if (!stockList || stockList.length === 0) {
    return '실시간 재고 미확인 (DB 수집 이력 없음 — 절대 주문 가능하다고 단정하지 말 것)';
  }
  const byColor = new Map<string, { ok: string[]; out: string[] }>();
  for (const s of stockList) {
    const entry = byColor.get(s.colorKo) ?? { ok: [], out: [] };
    if (s.purchasable) {
      if (!entry.ok.includes(s.size)) entry.ok.push(s.size);
    } else if (!entry.out.includes(s.size)) {
      entry.out.push(s.size);
    }
    byColor.set(s.colorKo, entry);
  }
  const lines = Array.from(byColor.entries()).map(([color, st]) => {
    const mark = colorKo && color.includes(colorKo) ? ' [현재 선택 색상]' : '';
    const okStr = st.ok.length > 0 ? `주문 가능: ${st.ok.join(', ')}` : '주문 가능 없음';
    const outStr = st.out.length > 0 ? ` / 품절·미확인: ${st.out.join(', ')}` : '';
    return `- ${color}${mark}: ${okStr}${outStr}`;
  });
  return lines.slice(0, 6).join('\n');
}

/**
 * 질문에서 비교 대상 상품(예: "베타랑 아톰 차이")이 추가로 언급된 경우 최대 2개까지 보조 팩트를 찾습니다.
 */
function findRelatedProductsFromQuery(query: string, primarySlug?: string, products = allProducts()): CatalogProduct[] {
  const lower = query.toLowerCase();
  const tokens = lower
    .replace(/[^a-z0-9가-힣\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !['사이즈', '추천', '재고', '있나요', '차이', '비교', '뭐가', '어떤', '배송', '관세'].includes(t));

  if (tokens.length === 0) return [];

  const scored: { product: CatalogProduct; score: number }[] = [];
  for (const p of products) {
    if (p.slug === primarySlug) continue;
    const hay = `${p.name} ${p.slug.replace(/-/g, ' ')} ${p.brand}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += tok.length >= 3 ? 3 : 2;
    }
    if (score >= 4) scored.push({ product: p, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 2).map((s) => s.product);
}

function summarizeProductBlock(
  product: CatalogProduct,
  usdKrwRate: number,
  stockList?: StockStatus[],
  colorKo?: string,
  includeChart = true,
): string {
  const goodsKrw = priceOf(product);
  const { min, max } = priceRange(product);
  const priceLine = min === max ? formatKrw(goodsKrw) : `${formatKrw(min)}~${formatKrw(max)} (색상·사이즈별 상이)`;
  const shippingKrw = shippingKrwOf(product);
  const ckfta = product.originCountry === 'CA';
  const est = estimateCustoms({
    goodsValueKrw: goodsKrw,
    internationalShippingKrw: shippingKrw,
    usdKrwRate,
    category: product.category,
    ckftaEligible: ckfta,
  });

  const customsLine = est.dutyFree
    ? `예상 통관: 미화 약 ${est.declaredValueUsd.toFixed(0)}달러 (150달러 이하 목록통관 면세 예상)`
    : ckfta
      ? `예상 통관: 캐나다 원산지 CKFTA 관세 0%, 부가세 10% 약 ${formatKrw(est.totalTaxKrw)} 예상`
      : `예상 통관: 관세·부가세 합계 약 ${formatKrw(est.totalTaxKrw)} 예상 (고시환율 ${usdKrwRate}원 기준)`;

  const parts = [
    `상품명: ${product.brand} ${product.name}`,
    `구분: ${product.gender} / ${product.category} / 원산지: ${product.originCountry || '미표기'}`,
    `판매가: ${priceLine} / 국제 배송비: ${formatKrw(shippingKrw)}`,
    customsLine,
    `색상 목록: ${product.variants.map((v) => v.colorKo).join(', ')}`,
    `공식 사이즈 목록: ${product.sizes.join(', ')}`,
  ];

  if (stockList !== undefined) {
    parts.push(`[실시간 재고]\n${summarizeStock(stockList, colorKo)}`);
  }
  if (includeChart) {
    parts.push(`[공식 사이즈표]\n${summarizeSizeChart(product)}`);
  }
  return parts.join('\n');
}

function summarizeSizingDecision(decision?: SizingDecision, metrics?: ParsedBodyMetrics): string {
  const lines: string[] = [];
  if (metrics) {
    const mParts: string[] = [];
    if (metrics.heightCm) mParts.push(`키 ${metrics.heightCm}cm`);
    if (metrics.weightKg) mParts.push(`몸무게 ${metrics.weightKg}kg`);
    if (metrics.chestCm) mParts.push(`가슴둘레 ${metrics.chestCm}cm`);
    if (metrics.waistCm) mParts.push(`허리둘레 ${metrics.waistCm}cm`);
    if (metrics.hipCm) mParts.push(`엉덩이둘레 ${metrics.hipCm}cm`);
    if (metrics.underbustCm) mParts.push(`밑가슴둘레 ${metrics.underbustCm}cm`);
    if (metrics.koreanTopSize) mParts.push(`평소 국내 ${metrics.koreanTopSize}`);
    if (metrics.fitPref) mParts.push(`선호 핏 ${metrics.fitPref}`);
    if (metrics.layering) mParts.push(`이너 ${metrics.layering}`);
    if (metrics.bodyNotes.length > 0) mParts.push(`체형 메모: ${metrics.bodyNotes.join(', ')}`);
    if (mParts.length > 0) lines.push(`고객 체형 정보: ${mParts.join(' / ')}`);
  }
  if (decision) {
    if (decision.recommendedSize) lines.push(`추천 사이즈: ${decision.recommendedSize} (신뢰도: ${decision.confidence})`);
    if (decision.alternativeSize) lines.push(`비교 경계 사이즈: ${decision.alternativeSize}`);
    if (decision.estimatedChestCm) lines.push(`추정 가슴둘레: 약 ${Math.round(decision.estimatedChestCm)}cm`);
    if (decision.reasons.length > 0) lines.push(`근거: ${decision.reasons.join(' ')}`);
    if (decision.needsFollowUpQuestion) lines.push(`추가 확인 포인트: ${decision.needsFollowUpQuestion}`);
  }
  return lines.join('\n');
}

function buildContextPrompt(input: GeminiHybridInput): string {
  const usdKrwRate = input.usdKrwRate ?? CUSTOMS_USD_KRW;
  const sections: string[] = [
    `[대화 상태] 채널=${input.channel}, 이전 턴 수=${input.turnCountBefore} (${input.turnCountBefore === 0 ? '첫 응대' : '이어지는 대화'})`,
  ];

  if (input.product) {
    sections.push(`[현재 보고 있는 상품]\n${summarizeProductBlock(input.product, usdKrwRate, input.stockList, input.colorKo, true)}`);
  }

  const extraProducts = findRelatedProductsFromQuery(input.userMessage, input.product?.slug, input.products);
  if (extraProducts.length > 0) {
    const blocks = extraProducts.map((p) => summarizeProductBlock(p, usdKrwRate, undefined, undefined, false));
    sections.push(`[질문에서 함께 언급된 카탈로그 상품 참고 (실시간 재고 미조회 — 재고 단정 금지)]\n${blocks.join('\n---\n')}`);
  }

  const sizingSummary = summarizeSizingDecision(input.baseResult.sizingDecision, input.rememberedMetrics);
  if (sizingSummary) {
    sections.push(`[사이즈 엔진 분석]\n${sizingSummary}`);
  }

  if (input.baseResult.fullText) {
    sections.push(`[기본 안내 초안 참고]\n${input.baseResult.fullText}`);
  }

  const inboundSentiment = analyzeInbound(input.userMessage);
  if (inboundSentiment.isNegativeSentiment) {
    sections.push(
      '[고객 감정 상태] 부정적·불편·불만 표현이 감지되었습니다. 본론 설명에 앞서 반드시 고객의 입장에 진심으로 공감하고 먼저 정중하게 사과하는 문장으로 답변을 시작하십시오.',
    );
  }

  sections.push(
    '위 사실만 근거로 고객 질문에 자연스럽고 친절한 합쇼체로 답변하십시오. 마크다운, 이모지, 느낌표(!), 해요체(~요)를 절대 쓰지 마십시오.',
  );

  return sections.join('\n\n');
}

/**
 * LLM 출력에서 경미한 마크다운 기호, 느낌표, 흔한 존댓말 습관("주세요", "바래요" 등)을
 * 브랜드 합쇼체 규격에 맞게 1차 정리합니다.
 * 금지어·원가·PCCC·본격적인 해요체(~해요/~어요/~예요)는 정리하지 않고 validateOutbound()에서 폴백 처리합니다.
 */
function cleanMinorFormatting(raw: string): string {
  return raw
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/!+/g, '.')
    .replace(/부과세/g, '부가세')
    .replace(/해\s*주세요(?=[.?]|$)/gm, '해 주시기 바랍니다')
    .replace(/주세요(?=[.?]|$)/gm, '주시기 바랍니다')
    .replace(/주시겠어요\??/gm, '주시겠습니까.')
    .replace(/알려\s*드릴게요(?=[.?]|$)/gm, '안내해 드리겠습니다')
    .replace(/도와드릴게요(?=[.?]|$)/gm, '도와드리겠습니다')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * 하드 가드레일(인젝션·클레임·에스컬레이션·봇 정체 질문)에 해당하는지 판정합니다.
 * 해당 시 LLM을 호출하지 않고 결정론적 응답을 유지합니다.
 */
export function shouldBypassLlm(userMessage: string, baseResult: AgentReplyResult): boolean {
  if (baseResult.action === 'escalate' || baseResult.action === 'paused_skip') return true;
  if (baseResult.awaitingTypoConfirmation || baseResult.awaitingContinuation) return true;
  if (baseResult.isPromptInjection) return true;
  const inbound = analyzeInbound(userMessage);
  if (inbound.isPromptInjection || inbound.isBotIdentityQuestion) return true;
  if (inbound.supportRouting === 'claim_defect' || inbound.needsHumanEscalation) return true;
  // 취소·변경은 돈과 개인정보가 걸린다. 정해 둔 문장만 쓴다
  if (inbound.supportRouting === 'order_cancel' || inbound.supportRouting === 'order_change') return true;
  return false;
}

/**
 * 살 수 있는 옵션이 하나도 확인되지 않은 상품을 살 수 있다고 말하는가 (CLAUDE.md 규칙 6).
 * 지침만으로는 막지 못하므로 문장을 보고 막는다.
 */
export function claimsUnverifiedStock(text: string, product?: CatalogProduct, stockList?: StockStatus[]): boolean {
  if (!product || stockList?.some((s) => s.purchasable)) return false;
  return /(주문|구매)(이|가)?\s*(하실\s*수\s*있|가능합니다|가능하십니다|가능한\s*상태)|재고가?\s*(있습니다|확인되어|확인되었|확인됩니다|남아\s*있습니다)/.test(text);
}

/**
 * Gemini API를 호출해 결정론적 초안을 사람 상담원 같은 자연스러운 실시간 응답으로 업그레이드합니다.
 * API 키가 없거나, 타임아웃/네트워크 오류이거나, 정책 가드레일을 통과하지 못하면
 * 원래의 안전한 `baseResult`를 그대로 반환합니다.
 */
export async function enhanceWithGemini(
  input: GeminiHybridInput,
  options: GeminiHybridOptions = {},
): Promise<{ result: AgentReplyResult; usedLlm: boolean; fallbackReason?: string }> {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { result: input.baseResult, usedLlm: false, fallbackReason: 'no_api_key' };
  }

  if (shouldBypassLlm(input.userMessage, input.baseResult)) {
    return { result: input.baseResult, usedLlm: false, fallbackReason: 'hard_guardrail' };
  }

  const inbound = analyzeInbound(input.userMessage);
  const configured = options.model ?? process.env.GEMINI_CS_MODEL;
  const primaryModel =
    configured && !RETIRED_GEMINI_MODELS.has(configured) ? configured : DEFAULT_GEMINI_MODEL;
  const candidateModels = Array.from(
    new Set(
      [
        !options.model && discoveredFlashModel ? discoveredFlashModel : null,
        primaryModel,
        ...FALLBACK_GEMINI_MODELS,
      ].filter((m): m is string => Boolean(m)),
    ),
  );
  const defaultTimeoutMs = input.channel === 'kakao_channel' ? 3500 : 7000;
  const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
  const fetchFn = options.fetchImpl ?? fetch;

  const recentHistory = (input.history ?? []).slice(-6).map((h) => ({
    role: h.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: (h.role === 'user' ? analyzeInbound(h.text).sanitizedText : maskPersonalInfo(h.text)).slice(0, 350) }],
  }));

  const contextBlock = buildContextPrompt(input);
  const contents = [
    ...recentHistory,
    {
      role: 'user',
      parts: [{ text: `${contextBlock}\n\n[고객 질문]\n${inbound.sanitizedText}` }],
    },
  ];

  const requestBody = JSON.stringify({
    systemInstruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }],
    },
    contents,
    generationConfig: {
      // 3.x 는 temperature 를 쓰지 않고, 생각 단계는 기본값이 최소다.
      // 생각한 만큼도 이 한도에 들 수 있어 답 길이(약 300)보다 넉넉히 둔다.
      maxOutputTokens: 1000,
    },
  });

  const callModel = (modelName: string) => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
    return fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: AbortSignal.timeout(timeoutMs),
      body: requestBody,
    });
  };

  try {
    let res: Response | null = null;
    let lastStatus = 0;
    let lastModel = primaryModel;
    const tried = new Set<string>();

    for (const modelName of candidateModels) {
      tried.add(modelName);
      lastModel = modelName;
      res = await callModel(modelName);
      if (res.ok) {
        if (!options.model) discoveredFlashModel = modelName;
        break;
      }
      lastStatus = res.status;
      const errSnippet = (await res.text().catch(() => '')).slice(0, 180);
      console.warn(`[cs-llm] Gemini HTTP ${res.status} (${modelName}):`, errSnippet);
      if (res.status !== 404) {
        return { result: input.baseResult, usedLlm: false, fallbackReason: `http_${res.status}` };
      }
    }

    // 모든 고정 후보가 404면 계정에 실제 활성화된 Flash 모델을 목록 API에서 자동 탐색해 1회 재시도
    if (!res?.ok && lastStatus === 404) {
      const autoModel = await discoverActiveFlashModel(apiKey, fetchFn, timeoutMs);
      if (autoModel && !tried.has(autoModel)) {
        lastModel = autoModel;
        res = await callModel(autoModel);
        if (res.ok) {
          if (!options.model) discoveredFlashModel = autoModel;
        } else {
          lastStatus = res.status;
          const errSnippet = (await res.text().catch(() => '')).slice(0, 180);
          console.warn(`[cs-llm] Gemini HTTP ${res.status} (${autoModel}):`, errSnippet);
        }
      }
    }

    if (!res || !res.ok) {
      return {
        result: input.baseResult,
        usedLlm: false,
        fallbackReason: `http_${lastStatus || 404}_${lastModel}`,
      };
    }

    const json = (await res.json()) as {
      candidates?: {
        content?: { parts?: { text?: string }[] };
        finishReason?: string;
      }[];
    };

    const rawText = json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!rawText) {
      return { result: input.baseResult, usedLlm: false, fallbackReason: 'empty_response' };
    }

    // 한도에 걸려 문장이 끊긴 답은 보내지 않는다
    if (json.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
      return { result: input.baseResult, usedLlm: false, fallbackReason: 'truncated' };
    }

    const cleaned = cleanMinorFormatting(rawText);
    const validation = validateOutbound(cleaned);
    if (!validation.ok) {
      console.warn('[cs-llm] guardrail rejected:', validation.violations.join('; '));
      return {
        result: input.baseResult,
        usedLlm: false,
        fallbackReason: `guardrail_${validation.violations[0] ?? 'failed'}`,
      };
    }

    if (claimsUnverifiedStock(cleaned, input.product, input.stockList)) {
      console.warn('[cs-llm] rejected: claims stock that is not verified');
      return { result: input.baseResult, usedLlm: false, fallbackReason: 'unverified_stock' };
    }

    const rawBubbles = splitIntoHumanBubbles(cleaned, input.channel);
    const bubbles = scheduleHumanBubbles(rawBubbles, input.channel, {
      timeScale: options.timeScale ?? (input.channel === 'web_widget' ? 1 : 0.001),
    });

    return {
      usedLlm: true,
      result: {
        ...input.baseResult,
        fullText: cleaned,
        bubbles,
        validation,
      },
    };
  } catch (err) {
    const code = err instanceof Error ? err.name : 'error';
    console.warn('[cs-llm] Gemini request failed:', code);
    return { result: input.baseResult, usedLlm: false, fallbackReason: `error_${code}` };
  }
}
