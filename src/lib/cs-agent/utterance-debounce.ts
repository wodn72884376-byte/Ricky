import { classifyConfirmationReply } from './typo-matcher';

/**
 * 한국어 고객 연속 입력(쪼개 보내기) 감지 및 차등 대기 시간 계산기.
 *
 * 고객이 "안녕하세요" → "~때문에요" → "~가 궁금해서요"처럼 여러 번에 나눠 보낼 때:
 * - 일반/완성 메시지: 10~15초 대기 (기본 12초)
 * - 말을 이어가는 중인 문맥(인사만, "~때문에", "~인데요", 브랜드명만 등): 최대 60초까지 대기
 * - 이어서 완성된 질문이 들어오면 즉시 짧은 대기(12초 / 웹 위젯 4초)로 전환해 불필요한 지연을 방지
 * - 확인 응답("네"/"아니요")이나 긴급 클레임·빠른 질문 버튼은 즉시 응답(0ms)
 */

export type UtteranceContinuity = 'immediate' | 'normal' | 'continuing';

const GREETING_ONLY_RE =
  /^(?:안녕하세요+|안녕하셔요|안녕하십니까|안녕|반갑습니다|저기요?|실례합니다|수고하세요|수고하십니다|혹시요?|문의\s*(?:좀\s*)?(?:드립니다|드려요|드릴게요|있어요|있습니다)|질문\s*(?:좀\s*)?(?:있어요|있습니다|드립니다)|여쭤볼\s*(?:게|것이)\s*(?:있어요|있습니다)|상담\s*(?:좀\s*)?(?:부탁드립니다|드립니다|가능할까요))[.!?\s~]*$/;

const CONTINUING_TAIL_RE =
  /(?:때문에요?|때문인데요?|인데요?|인데|해서요?|하는데요?|하는데|하려고요?|하려고|하거든요|거든요|보고\s*있는데(?:요)?|살려고|사려고|주문했는데(?:요)?|받았는데(?:요)?|잠시만요?|잠깐만요?|일단|저기|혹시|음\.+|아\.+|\.{2,}|…)\s*$/;

const BARE_BRAND_ONLY_RE =
  /^(?:아크테릭[스수]|아크|캐나다구[스수]|캐나닷구[스수]|캐구|룰루레[몬먼]|룰루래몬|룰루|폴로|랄프로렌|알로|노비스|코치|투미|arc'?teryx|canada\s*goose|lululemon|polo|alo|nobis|coach|tumi)[.!?\s~]*$/i;

const COMPLETE_QUESTION_RE =
  /(?:\?|맞을까요|맞나요|맞으실까요|있나요|있을까요|없나요|어떨까요|어떤가요|추천|얼마|언제|며칠|가능한가요|가능할까요|알려\s*주|궁금합니다|궁금해요|궁금해서|확인\s*(?:부탁|가능)|재고\s*확인)/;

const URGENT_OR_DIRECT_RE =
  /(?:파손|불량|하자|오배송|찢어|오염|가품|짝퉁|상담원|직접\s*상담|이전\s*지시|시스템\s*프롬프트)/;

export type OpeningKind = 'greeting' | 'continuing' | null;

/**
 * 단독으로 들어왔을 때 "말을 여는 중 / 이어가는 중"인 짧은 메시지인지 판별합니다.
 * (카카오톡 즉시 맞장구 및 60초 대기 만료 시 자연스러운 응답 분기에 사용)
 */
export function detectOpeningOrContinuingOnly(rawText: string): OpeningKind {
  const cleaned = rawText.trim();
  if (!cleaned) return null;
  if (URGENT_OR_DIRECT_RE.test(cleaned)) return null;
  if (GREETING_ONLY_RE.test(cleaned)) return 'greeting';
  if (COMPLETE_QUESTION_RE.test(cleaned)) return null;
  if (CONTINUING_TAIL_RE.test(cleaned)) return 'continuing';
  return null;
}

/**
 * 누적된 메시지 전체의 완성도를 판별합니다.
 */
export function classifyUtteranceContinuity(
  combinedText: string,
  options: { awaitingConfirmation?: boolean; isQuickPrompt?: boolean } = {},
): UtteranceContinuity {
  const cleaned = combinedText.trim();
  if (!cleaned) return 'immediate';
  if (options.isQuickPrompt) return 'immediate';

  if (options.awaitingConfirmation && classifyConfirmationReply(cleaned) !== 'other') {
    return 'immediate';
  }

  if (URGENT_OR_DIRECT_RE.test(cleaned)) {
    return 'immediate';
  }

  // 마지막 줄을 기준으로 말을 이어가는 중인지 먼저 확인
  const lines = cleaned
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const lastLine = lines[lines.length - 1] ?? cleaned;

  if (GREETING_ONLY_RE.test(cleaned) || BARE_BRAND_ONLY_RE.test(cleaned)) {
    return 'continuing';
  }

  if (CONTINUING_TAIL_RE.test(lastLine) && !COMPLETE_QUESTION_RE.test(lastLine)) {
    return 'continuing';
  }

  if (COMPLETE_QUESTION_RE.test(cleaned)) {
    return 'normal';
  }

  // 질문 의도 없이 아주 짧은 단편("블랙", "남자", "175" 등 12자 이하)은 후속 입력 가능성이 높음
  if (cleaned.length <= 12) {
    return 'continuing';
  }

  return 'normal';
}

export type DebouncePlan = {
  continuity: UtteranceContinuity;
  /** 마지막 메시지 도착 기준 대기 시간(ms) */
  delayMs: number;
  /** 첫 메시지 도착 기준 최대 허용 총 대기 시간(ms) — 최대 1분(60초) */
  maxTotalWaitMs: number;
};

/**
 * 채널과 누적 메시지 문맥에 따른 디바운스 대기 시간(ms)을 계산합니다.
 * - 기본(완성/일반): 톡톡 12초 / 웹 위젯 10초(충분히 구체적인 단일 질문은 4초)
 * - 말을 이어가는 중인 문맥: 최대 60초(1분)까지 대기
 */
export function computeDebouncePlan(
  combinedText: string,
  options: {
    channel: 'naver_talktalk' | 'web_widget';
    awaitingConfirmation?: boolean;
    isQuickPrompt?: boolean;
  },
): DebouncePlan {
  const continuity = classifyUtteranceContinuity(combinedText, options);

  if (continuity === 'immediate') {
    return { continuity, delayMs: 0, maxTotalWaitMs: 0 };
  }

  if (continuity === 'continuing') {
    return {
      continuity,
      delayMs: 60_000,
      maxTotalWaitMs: 60_000,
    };
  }

  if (options.channel === 'web_widget') {
    // 웹 위젯에서 고객이 한 번에 완성된 구체 질문을 적은 경우 답답하지 않도록 4초만 짧게 유예
    const isDetailedSingleQuestion = combinedText.trim().length >= 22 && COMPLETE_QUESTION_RE.test(combinedText);
    return {
      continuity,
      delayMs: isDetailedSingleQuestion ? 4_000 : 12_000,
      maxTotalWaitMs: 60_000,
    };
  }

  // 네이버 톡톡: 기본 12초(10~15초 구간), 첫 메시지 기준 최대 60초
  return {
    continuity,
    delayMs: 12_000,
    maxTotalWaitMs: 60_000,
  };
}
