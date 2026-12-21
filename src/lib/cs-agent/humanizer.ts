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
 * 채널 특성에 맞게 자연스러운 말풍선으로 분할합니다.
 * - Q&A / 고객문의: 단정한 한 문단
 * - 네이버 톡톡: 사람처럼 1~2문장씩 최대 3개 말풍선 (각 ~110자 내외)
 * - 카카오톡 채널: 500자 제한 준수 (안전 마진 450자 이내)
 */
export function splitIntoHumanBubbles(text: string, channel: CsChannel): string[] {
  const normalized = text.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  if (channel === 'naver_qna' || channel === 'naver_inquiry') {
    return [normalized];
  }

  const sentences = splitSentences(normalized);

  if (channel === 'kakao_channel') {
    const MAX_KAKAO = 450;
    const bubbles: string[] = [];
    let current = '';
    for (const s of sentences) {
      if (!current) {
        current = s;
      } else if (current.length + 1 + s.length <= MAX_KAKAO) {
        current = `${current} ${s}`;
      } else {
        bubbles.push(current);
        current = s;
      }
    }
    if (current) bubbles.push(current);
    // 혹시 단일 문장이 450자를 넘으면 어절(공백) 단위로 안전 분할
    return bubbles.flatMap((b) => splitLongByWords(b, MAX_KAKAO));
  }

  // naver_talktalk: 1~2문장씩 묶되 최대 3개 말풍선으로 자연스럽게 분배
  const MAX_TT_BUBBLE = 115;
  const bubbles: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= MAX_TT_BUBBLE && bubbles.length < 2) {
      current = `${current} ${s}`;
    } else if (bubbles.length < 2) {
      bubbles.push(current);
      current = s;
    } else {
      current = `${current} ${s}`;
    }
  }
  if (current) bubbles.push(current);
  return bubbles;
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
