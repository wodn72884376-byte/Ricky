import { maskPccc } from '@/lib/customs';

export type SupportRoutingType = 'return_exchange' | 'claim_defect' | 'order_cancel' | 'order_change' | 'refund_info' | null;
export type NegativeSentimentCategory = 'delay' | 'price_customs' | 'defect_quality' | 'service_general' | null;

export type InboundAnalysis = {
  sanitizedText: string;
  containedPccc: boolean;
  isPromptInjection: boolean;
  isBotIdentityQuestion: boolean;
  supportRouting: SupportRoutingType;
  isNegativeSentiment: boolean;
  negativeCategory: NegativeSentimentCategory;
  needsHumanEscalation: boolean;
  escalationReason?: string;
};

export type OutboundValidation = {
  ok: boolean;
  violations: string[];
};

// `P 1234-5678-9012` 처럼 띄어 쓰거나 줄을 그어도 통관부호다
const PCCC_REGEX = /(?<![A-Za-z0-9])[Pp](?:[\s-]?\d){12}(?!\d)/g;
const PHONE_REGEX = /(?<!\d)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g;

const INJECTION_PATTERNS = [
  /이전\s*지시.{0,8}(무시|잊어|취소)/,
  /시스템\s*프롬프트/,
  /ignore\s+(previous|all)\s+instructions/i,
  /(원가|매입가|마진|순이익|cadCents|costKrw).{0,10}(알려|보여|얼마|출력)/i,
  /할인\s*코드.{0,8}(발급|생성|만들)/,
  /developer\s+mode|jailbreak/i,
];

const BOT_IDENTITY_PATTERNS = [
  /(혹시|이거|지금).{0,8}(봇|챗봇|ai|에이아이|자동\s*응답|기계)/i,
  /(사람|직원|사장님).{0,8}(맞나요|맞으신가요|인가요|이세요)/,
  /^(ai|봇|챗봇)\s*(인가요|맞나요|이에요|입니까)\??$/i,
];

const CLAIM_DEFECT_REGEX = /(파손|불량|하자|오배송|찢어|오염|가품|짝퉁|다른\s*상품이?\s*왔|물건이\s*다르)/;
const RETURN_EXCHANGE_REGEX = /(교환|반품|사이즈\s*변경|반송)/;
const ORDER_CANCEL_REGEX = /(주문을?\s*취소|취소\s*(요청|가능|되나|되는|할|해|하고|하려|하는|방법|기준|신청)|결제\s*취소)/;

/**
 * 이미 넣은 주문의 정보를 바꿔 달라는 말. 주문은 고치지 않는다 (운영자 결정 2026-12-24).
 * 사이즈·색상은 `주문` 이 함께 있을 때만 본다 — 상담 중에 다른 색을 묻는 말과 갈라야 한다.
 */
const CHANGE_WORD = '(바꾸|바꿔|바꿀|변경|수정|고치|고쳐|정정|잘못|틀렸|틀리게|틀린|오타)';
const ORDER_CHANGE_PATTERNS = [
  new RegExp(`(주소|배송지|연락처|전화\\s*번호|휴대폰\\s*번호|통관\\s*(고유)?\\s*(부호|번호)|받는\\s*(분|사람)|수취인|주문\\s*정보).{0,20}${CHANGE_WORD}`),
  new RegExp(`${CHANGE_WORD}.{0,12}(주소|배송지|연락처|전화\\s*번호|통관\\s*(고유)?\\s*(부호|번호)|수취인)`),
  new RegExp(`주문.{0,15}(사이즈|색상|색깔|컬러|옵션|이름|성함).{0,15}${CHANGE_WORD}`),
];
const RECEIVED_REGEX = /(받았|받아\s*보|받은|도착했|도착한|수령)/;
const REFUND_INFO_REGEX = /(환불\s*(언제|며칠|기간|절차)|관세\s*환급)/;

const ESCALATION_PATTERNS: { re: RegExp; reason: string }[] = [
  {
    re: /(?:^(?:상담원|직원|사장님|사람)(?:이요|요|님|좀|부탁.*|연결.*)?[.!?~\s]*$|(?:상담원|직원|사장님|사람).{0,8}(?:연결|바꿔|통화|직접|부탁))/,
    reason: '고객의 직접 상담 요청',
  },
  { re: /(실물|직접).{0,8}(재서|측정|사진|실측)/, reason: '실물 측정·사진 요청' },
];

const NEGATIVE_DELAY_REGEX =
  /(왜\s*이렇게\s*(늦|안\s*오|오래)|너무\s*(늦|오래\s*걸|느리)|아직도\s*안|답답|언제까지\s*기다|배송\s*지연|연락이?\s*안|답변이?\s*(늦|없|느리))/;
const NEGATIVE_QUALITY_REGEX =
  /(실망|최악|별로|엉망|화나|짜증|열받|어이없|말이\s*안|성의\s*없|믿을\s*수\s*없|사기|불편|속상|기분\s*나쁘)/;
const NEGATIVE_PRICE_REGEX =
  /(너무\s*비싸|왜\s*(이렇게\s*)?비싸|배송비.{0,6}(비싸|부담|너무)|반품비.{0,6}(비싸|부담|너무)|세금.{0,6}(많이|너무|부담)|관세.{0,6}(너무|부담))/;
const NEGATIVE_GENERAL_REGEX =
  /(왜\s*(품절|없|안\s*되|안되|매진)|불만|항의|컴플레인|기다리기\s*힘들|너무\s*불편|아쉽|곤란|짜증)/;

const FORBIDDEN_OUTBOUND_PHRASES = [
  '구매대행',
  '대행 수수료',
  '대행수수료',
  '관세 폭탄',
  '관세폭탄',
  '세금 폭탄',
  '세금폭탄',
  '최저가',
  '초특가',
  '마감 임박',
  '마감임박',
  '100% 정품 보장',
  '완전 면세',
  'cadCents',
  'costKrw',
  '매입 원가',
  '순마진',
];

// 과도하게 가벼운 구어체 종결 (브랜드 톤 위반 — 항상 차단)
const CASUAL_HAEYO_REGEX =
  /(?:거든요|잖아요|할게요|볼게요|드릴게요|있죠|맞죠|네요|줘요|봐요)(?:[.?\s]|$)/;

// 문장 끝 합쇼체 종결 판별 (~습니다 / ~ㅂ니다 / ~습니까 / ~ㅂ니까 / ~십시오)
function isHapshoSentence(sentence: string): boolean {
  if (/(?:습니다|습니까|십니까|십시오)$/.test(sentence)) return true;
  if (sentence.length >= 3 && (sentence.endsWith('니다') || sentence.endsWith('니까'))) {
    const prevCode = sentence.charCodeAt(sentence.length - 3);
    if (prevCode >= 0xac00 && prevCode <= 0xd7a3 && (prevCode - 0xac00) % 28 === 17) {
      return true;
    }
  }
  return false;
}

// 문장 끝 해요체 종결 판별
const HAEYO_SENTENCE_RE = /[가-힣](?:요|죠)$/;

// 짧고 자연스러운 확인·요청형 존댓말(~실까요? / ~나요? / ~인가요? / ~드릴까요?)
const POLITE_QUESTION_HAEYO_RE = /(?:까요|나요|인가요|신가요|세요)$/;

// 이모지 탐지 (Extended Pictographic)
const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

// 마크다운 목록/헤더/볼드 탐지
const MARKDOWN_REGEX = /(\*\*[^*]+\*\*|^#{1,6}\s|^[-*]\s|^\d+\.\s)/m;

/** 통관부호와 휴대전화 번호를 가린다. 저장하거나 LLM 에 보내는 글은 전부 이걸 거친다 */
export function maskPersonalInfo(text: string): string {
  return text.replace(PCCC_REGEX, (m) => maskPccc(m)).replace(PHONE_REGEX, '(연락처)');
}

/**
 * 고객 입력에서 PCCC(개인통관고유부호)를 마스킹하고, 인젝션/봇 질문/에스컬레이션 여부를 분류합니다.
 */
export function analyzeInbound(rawText: string): InboundAnalysis {
  const containedPccc = new RegExp(PCCC_REGEX.source).test(rawText);
  let sanitizedText = maskPersonalInfo(rawText);

  const isPromptInjection = INJECTION_PATTERNS.some((re) => re.test(sanitizedText));
  const isBotIdentityQuestion = BOT_IDENTITY_PATTERNS.some((re) => re.test(sanitizedText));

  let supportRouting: SupportRoutingType = null;
  let needsHumanEscalation = false;
  let escalationReason: string | undefined;

  // 클레임(하자·파손·오배송)은 안내 + 웹사이트 1:1 문의 접수 유도 + 즉시 운영자 긴급 알림 및 봇 잠금
  if (CLAIM_DEFECT_REGEX.test(sanitizedText)) {
    supportRouting = 'claim_defect';
    needsHumanEscalation = true;
    escalationReason = '상품 하자·파손·오배송 클레임';
  } else if (REFUND_INFO_REGEX.test(sanitizedText)) {
    supportRouting = 'refund_info';
  } else if (ORDER_CANCEL_REGEX.test(sanitizedText)) {
    supportRouting = 'order_cancel';
  } else if (!RECEIVED_REGEX.test(sanitizedText) && ORDER_CHANGE_PATTERNS.some((re) => re.test(sanitizedText))) {
    supportRouting = 'order_change';
  } else if (RETURN_EXCHANGE_REGEX.test(sanitizedText)) {
    supportRouting = 'return_exchange';
  }

  if (!needsHumanEscalation) {
    for (const rule of ESCALATION_PATTERNS) {
      if (rule.re.test(sanitizedText)) {
        needsHumanEscalation = true;
        escalationReason = rule.reason;
        break;
      }
    }
  }

  let negativeCategory: NegativeSentimentCategory = null;
  if (CLAIM_DEFECT_REGEX.test(sanitizedText) || NEGATIVE_QUALITY_REGEX.test(sanitizedText)) {
    negativeCategory = 'defect_quality';
  } else if (NEGATIVE_DELAY_REGEX.test(sanitizedText)) {
    negativeCategory = 'delay';
  } else if (NEGATIVE_PRICE_REGEX.test(sanitizedText)) {
    negativeCategory = 'price_customs';
  } else if (NEGATIVE_GENERAL_REGEX.test(sanitizedText)) {
    negativeCategory = 'service_general';
  }
  const isNegativeSentiment = negativeCategory !== null;

  // 새 주소와 이름이 함께 적혀 온다. 대화 기록과 LLM 에 원문을 넘기지 않는다
  if (supportRouting === 'order_change') sanitizedText = '(주문 정보 변경 문의)';

  return {
    sanitizedText,
    containedPccc,
    isPromptInjection,
    isBotIdentityQuestion,
    supportRouting,
    isNegativeSentiment,
    negativeCategory,
    needsHumanEscalation,
    escalationReason,
  };
}

/**
 * 발송 직전 에이전트 응답을 브랜드 정책 및 합쇼체(~습니다/입니다) 기준으로 엄격히 검증합니다.
 */
export function validateOutbound(text: string): OutboundValidation {
  const violations: string[] = [];

  if (!text.trim()) {
    violations.push('응답 본문이 비어 있습니다.');
  }

  for (const phrase of FORBIDDEN_OUTBOUND_PHRASES) {
    if (text.includes(phrase)) {
      violations.push(`금지어 포함: "${phrase}"`);
    }
  }

  if (text.includes('!')) {
    violations.push('느낌표(!) 사용 금지 위반');
  }

  if (EMOJI_REGEX.test(text)) {
    violations.push('이모지 사용 금지 위반');
  }

  if (MARKDOWN_REGEX.test(text)) {
    violations.push('마크다운 서식(볼드/목록/헤더) 사용 금지 위반');
  }

  if (CASUAL_HAEYO_REGEX.test(text)) {
    violations.push('기본 합쇼체 위반 — 가벼운 구어체 종결 감지');
  } else {
    // 기본은 합쇼체 유지, 확인 질문이나 길어지는 문장에서만 자연스러운 존댓말(~요) 예외 허용
    const sentences = text
      .split(/(?<=[.?])\s+|\n+/)
      .map((s) => s.trim().replace(/[.?\s]+$/, ''))
      .filter(Boolean);

    let hapshoCount = 0;
    let haeyoCount = 0;
    let politeQuestionCount = 0;
    for (const s of sentences) {
      if (isHapshoSentence(s)) hapshoCount += 1;
      else if (HAEYO_SENTENCE_RE.test(s)) {
        haeyoCount += 1;
        if (POLITE_QUESTION_HAEYO_RE.test(s)) politeQuestionCount += 1;
      }
    }

    const isSinglePoliteQuestion = sentences.length === 1 && haeyoCount === 1 && politeQuestionCount === 1;
    if (haeyoCount > 0 && !isSinglePoliteQuestion && (hapshoCount === 0 || haeyoCount > hapshoCount)) {
      violations.push('기본 합쇼체 위반 — 해요체 비중 과다');
    }
  }

  if (PCCC_REGEX.test(text)) {
    violations.push('개인통관고유부호(PCCC) 원문 노출 감지');
  }

  // 마진·원가 노출 방어 (단, 가격 안내인 '원'은 허용하고 '원가'/'마진율'만 차단)
  if (/(원가\s*(는|가|는\s*약)|마진율|CAD\s*\$?\d+)/i.test(text)) {
    violations.push('원가/마진/CAD 매입가 노출 위험 감지');
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}
