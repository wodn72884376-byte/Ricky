export type CsChannel = 'naver_qna' | 'naver_inquiry' | 'naver_talktalk' | 'kakao_channel' | 'web_widget';

export type ScheduledBubble = {
  text: string;
  delayMs: number;
};

/**
 * 문장을 한국어 종결 경계(마침표/물음표) 단위로 분리합니다.
 */
export function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned.match(/[^.?]+[.?.]?/g) ?? [cleaned];
  return parts.map((p) => p.trim()).filter(Boolean);
}

/**
 * 모바일 채팅 화면(카카오톡·웹 위젯·네이버 톡톡)에서 한눈에 읽히도록
 * 인사말·핵심 안내·재고/후속 질문 단위로 자연스러운 줄바꿈을 넣습니다.
 */
export function formatReadableKorean(sentences: string[]): string {
  if (sentences.length <= 1) return sentences[0] ?? '';

  const GREETING_RE = /^안녕하세요/;
  const SECTION_BREAK_RE = /^(?:현재\s|다만\s|참고로\s|추가로\s|반송|통관|교환|결제\s*후|정확한\s*확인)/;
  const CLOSING_RE = /(?:알려\s*주시겠습니까|알려\s*주실까요|맞으실까요|안내해\s*드릴까요|말씀해\s*주십시오|말씀해\s*주세요|남겨\s*주십시오|남겨\s*주시기\s*바랍니다|이용해\s*주시기\s*바랍니다|확인해\s*보시기\s*바랍니다)[.?]?$/;

  let out = sentences[0]!;
  for (let i = 1; i < sentences.length; i++) {
    const prev = sentences[i - 1]!;
    const curr = sentences[i]!;
    const isLast = i === sentences.length - 1;

    const needsBlankLine =
      GREETING_RE.test(prev) ||
      SECTION_BREAK_RE.test(curr) ||
      (isLast && sentences.length >= 3 && CLOSING_RE.test(curr));

    out += needsBlankLine ? `\n\n${curr}` : `\n${curr}`;
  }
  return out;
}

const LEADING_GREETING_RE = /^안녕하세요,\s*스마일리키입니다\.?\s*/;

/**
 * 첫 응대(turn 0) 말풍선에서 "안녕하세요, 스마일리키입니다."가 항상 제일 첫 줄에 오고,
 * 그 아래 AI 비서 고지, 그 아래 본문이 이어지도록 정리합니다.
 */
export function formatFirstTurnWithAiNotice(firstBubbleText: string, aiNotice: string): string {
  const trimmed = firstBubbleText.trim();
  const body = LEADING_GREETING_RE.test(trimmed) ? trimmed.replace(LEADING_GREETING_RE, '').trim() : trimmed;
  return body
    ? `안녕하세요, 스마일리키입니다.\n\n${aiNotice}\n\n${body}`
    : `안녕하세요, 스마일리키입니다.\n\n${aiNotice}`;
}

/**
 * 채널 특성에 맞게 자연스러운 말풍선으로 분할합니다.
 * - Q&A / 고객문의: 단정한 문단 줄바꿈
 * - 네이버 톡톡 / 웹 위젯: 사람처럼 1~2문장씩 최대 3개 말풍선 (각 ~115자 내외)
 * - 카카오톡 채널: 500자 제한 준수 (안전 마진 450자 이내) + 모바일 가독성 줄바꿈
 */
export function splitIntoHumanBubbles(text: string, channel: CsChannel): string[] {
  const normalized = text.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const sentences = splitSentences(normalized);

  if (channel === 'naver_qna' || channel === 'naver_inquiry') {
    return [formatReadableKorean(sentences)];
  }

  if (channel === 'kakao_channel') {
    const MAX_KAKAO = 450;
    const groups: string[][] = [];
    let current: string[] = [];
    for (const s of sentences) {
      if (current.length === 0) {
        current = [s];
      } else if (formatReadableKorean([...current, s]).length <= MAX_KAKAO) {
        current.push(s);
      } else {
        groups.push(current);
        current = [s];
      }
    }
    if (current.length > 0) groups.push(current);
    // 혹시 단일 문장이 450자를 넘으면 어절(공백) 단위로 안전 분할
    return groups.flatMap((g) => splitLongByWords(formatReadableKorean(g), MAX_KAKAO));
  }

  // naver_talktalk / web_widget: 1~2문장씩 묶되 최대 3개 말풍선으로 자연스럽게 분배
  const MAX_TT_BUBBLE = 115;
  const groups: string[][] = [];
  let current: string[] = [];
  for (const s of sentences) {
    if (current.length === 0) {
      current = [s];
    } else if (formatReadableKorean([...current, s]).length <= MAX_TT_BUBBLE && groups.length < 2) {
      current.push(s);
    } else if (groups.length < 2) {
      groups.push(current);
      current = [s];
    } else {
      current.push(s);
    }
  }
  if (current.length > 0) groups.push(current);
  return groups.map(formatReadableKorean);
}

function splitLongByWords(text: string, maxLen: number): string[] {
  if (text.length <= maxLen) return [text];
  const words = text.split(' ');
  const out: string[] = [];
  let buf = '';
  for (const w of words) {
    if (!buf) {
      buf = w;
    } else if (buf.length + 1 + w.length <= maxLen) {
      buf = `${buf} ${w}`;
    } else {
      out.push(buf);
      buf = w;
    }
  }
  if (buf) out.push(buf);
  return out;
}

/**
 * 사람처럼 읽고 치는 시간을 시뮬레이션한 발송 지연을 계산합니다.
 * 테스트 환경에서는 scale(예: 0.001)로 축소해 빠르게 검증할 수 있습니다.
 */
export function scheduleHumanBubbles(
  bubbles: string[],
  channel: CsChannel,
  options: { timeScale?: number; deterministicJitter?: number } = {},
): ScheduledBubble[] {
  const scale = options.timeScale ?? 1;
  const jitter = options.deterministicJitter ?? 0.5; // 0..1

  if (channel === 'naver_qna' || channel === 'naver_inquiry') {
    // 3분 ~ 12분 랜덤 지연 (자동 발송 모드 기준)
    const ms = Math.round((180_000 + jitter * 540_000) * scale);
    return bubbles.map((text) => ({ text, delayMs: ms }));
  }

  if (channel === 'kakao_channel') {
    // 콜백 응답은 1차 대기 응답 후 6~12초 뒤 일괄 전송 (콜백은 1회 POST)
    const ms = Math.round((6_000 + jitter * 6_000) * scale);
    return bubbles.map((text, idx) => ({ text, delayMs: idx === 0 ? ms : 0 }));
  }

  if (channel === 'web_widget') {
    // 자사 웹사이트 위젯: 빠른 체감 응답(0.35초 내외)과 자연스러운 순차 표시
    return bubbles.map((text, idx) => ({
      text,
      delayMs: Math.round((idx === 0 ? 350 : 280) * scale),
    }));
  }

  // naver_talktalk: 첫 말풍선 8~16초, 이후 말풍선 2.5~4초 간격
  return bubbles.map((text, idx) => {
    if (idx === 0) {
      const typingMs = Math.min(8_000, text.length * 60);
      const base = 7_500 + typingMs * 0.6 + jitter * 2_500;
      return { text, delayMs: Math.round(base * scale) };
    }
    const followUp = 2_500 + Math.min(1_500, text.length * 15) * jitter;
    return { text, delayMs: Math.round(followUp * scale) };
  });
}
