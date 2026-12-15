import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { CsAgentCore, type AgentReplyResult } from './agent-core';
import { MessageDebouncer } from './debouncer';

export type SentTalkTalkMessage = {
  userId: string;
  text: string;
  sentAtMs: number;
};

export type NaverQnaItem = {
  questionId: string;
  productId: string;
  question: string;
  answered: boolean;
  createDate: string;
};

export type QnaDraftRecord = {
  questionId: string;
  productId: string;
  question: string;
  draftReply: string;
  status: 'pending_approval' | 'sent' | 'escalated';
};

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 실제 HTTP 엔드포인트를 띄워 네이버 톡톡 웹훅 + 카카오 오픈빌더 스킬(콜백) 서버를 검증합니다.
 */
export function createCsWebhookServer(options: {
  agent: CsAgentCore;
  debounceMs?: number;
  maxWaitMs?: number;
  onTalkTalkSend: (msg: SentTalkTalkMessage) => void | Promise<void>;
  onKakaoCallback?: (callbackUrl: string, payload: unknown) => void | Promise<void>;
}) {
  const debouncer = new MessageDebouncer(options.debounceMs ?? 60, options.maxWaitMs ?? 180, async (sessionKey, combinedText) => {
    const [, userId] = sessionKey.split(':');
    if (!userId) return;

    // 디바운스 대기 중 운영자가 echo로 개입했을 수 있으므로 재확인
    if (options.agent.isBotPaused('naver_talktalk', userId)) return;

    const result = options.agent.handleMessage({
      channel: 'naver_talktalk',
      userId,
      text: combinedText,
    });

    if (result.action === 'paused_skip') return;

    for (const bubble of result.bubbles) {
      await sleep(bubble.delayMs);
      // 말풍선 분할 발송 도중에도 상담원이 개입하면 즉시 중단
      if (result.action !== 'escalate' && options.agent.isBotPaused('naver_talktalk', userId)) {
        break;
      }
      await options.onTalkTalkSend({
        userId,
        text: bubble.text,
        sentAtMs: Date.now(),
      });
    }
  });

  const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (req.method === 'POST' && req.url === '/webhook/talktalk') {
        const body = await readJsonBody(req);
        const event = String(body.event ?? '');
        const userId = String(body.user ?? '');

        // 네이버 톡톡 타임아웃 방지를 위해 즉시 200 OK 응답
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));

        if (!userId) return;

        if (event === 'open') {
          const opts = body.options as { inflow?: string; product?: { no?: string } } | undefined;
          if (opts?.inflow === 'product' && opts.product?.no) {
            options.agent.bindSmartStoreProduct('naver_talktalk', userId, String(opts.product.no));
          }
          return;
        }

        if (event === 'echo') {
          // 파트너센터에서 상담원이 직접 답장 → 대기 중인 디바운스 취소 + 봇 잠금
          debouncer.cancel(`naver_talktalk:${userId}`);
          options.agent.pauseBotForSession('naver_talktalk', userId, '톡톡 파트너센터 상담원 직접 개입(echo)');
          return;
        }

        if (event === 'send') {
          const textContent = body.textContent as { text?: string } | undefined;
          const text = textContent?.text?.trim();
          if (text && !options.agent.isBotPaused('naver_talktalk', userId)) {
            debouncer.enqueue(`naver_talktalk:${userId}`, text);
          }
        }
        return;
      }

      if (req.method === 'POST' && req.url === '/webhook/kakao') {
        const body = await readJsonBody(req);
        const userReq = body.userRequest as {
          utterance?: string;
          user?: { id?: string };
          callbackUrl?: string;
        } | undefined;

        const userId = userReq?.user?.id ?? 'anonymous';
        const utterance = userReq?.utterance ?? '';
        const callbackUrl = userReq?.callbackUrl;

        // 5초 타임아웃 제약 준수: 콜백 URL이 있으면 즉시 자연스러운 1차 응답 반환 후 비동기 콜백
        if (callbackUrl) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              version: '2.0',
              useCallback: true,
              data: {
                text: '잠시만 기다려 주십시오. 상품 정보와 재고를 확인해 드리겠습니다.',
              },
            }),
          );

          void (async () => {
            const result = options.agent.handleMessage({
              channel: 'kakao_channel',
              userId,
              text: utterance,
            });
            if (result.action === 'paused_skip') return;
            const waitMs = result.bubbles[0]?.delayMs ?? 0;
            await sleep(waitMs);
            const payload = {
              version: '2.0',
              template: {
                outputs: result.bubbles.map((b) => ({
                  simpleText: { text: b.text },
                })),
              },
            };
            if (options.onKakaoCallback) {
              await options.onKakaoCallback(callbackUrl, payload);
            } else {
              await fetch(callbackUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
              });
            }
          })();
          return;
        }

        // 콜백 미사용 테스트/폴백 동기 응답
        const result = options.agent.handleMessage({
          channel: 'kakao_channel',
          userId,
          text: utterance,
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            version: '2.0',
            template: {
              outputs: result.bubbles.map((b) => ({ simpleText: { text: b.text } })),
            },
          }),
        );
        return;
      }

      res.writeHead(404);
      res.end('Not Found');
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
    }
  });

  return { server, debouncer };
}

/**
 * 네이버 스마트스토어 Q&A 폴링 워커 (중복 답변 방지 Idempotency + 초안 승인/자동 발송 모드 지원).
 */
export class NaverQnaPoller {
  private processedIds = new Set<string>();
  public drafts: QnaDraftRecord[] = [];
  public postedAnswers: { questionId: string; commentContent: string }[] = [];

  constructor(
    private readonly agent: CsAgentCore,
    private readonly mode: 'draft_approval' | 'auto_reply',
    private readonly naverClient: {
      fetchUnansweredQnas: () => Promise<NaverQnaItem[]>;
      postAnswer: (questionId: string, commentContent: string) => Promise<void>;
    },
  ) {}

  async pollOnce(): Promise<{ processed: number; results: AgentReplyResult[] }> {
    const items = await this.naverClient.fetchUnansweredQnas();
    const results: AgentReplyResult[] = [];
    let processed = 0;

    for (const item of items) {
      if (item.answered || this.processedIds.has(item.questionId)) {
        continue;
      }
      this.processedIds.add(item.questionId);
      processed += 1;

      const res = this.agent.handleMessage({
        channel: 'naver_qna',
        userId: `qna-${item.questionId}`,
        text: item.question,
        explicitNaverProductNo: item.productId,
      });
      results.push(res);

      if (res.action === 'escalate') {
        this.drafts.push({
          questionId: item.questionId,
          productId: item.productId,
          question: item.question,
          draftReply: res.fullText,
          status: 'escalated',
        });
        continue;
      }

      if (this.mode === 'draft_approval') {
        this.drafts.push({
          questionId: item.questionId,
          productId: item.productId,
          question: item.question,
          draftReply: res.fullText,
          status: 'pending_approval',
        });
      } else {
        await this.naverClient.postAnswer(item.questionId, res.fullText);
        this.postedAnswers.push({ questionId: item.questionId, commentContent: res.fullText });
        this.drafts.push({
          questionId: item.questionId,
          productId: item.productId,
          question: item.question,
          draftReply: res.fullText,
          status: 'sent',
        });
      }
    }

    return { processed, results };
  }

  async approveDraft(questionId: string): Promise<boolean> {
    const draft = this.drafts.find((d) => d.questionId === questionId && d.status === 'pending_approval');
    if (!draft) return false;
    await this.naverClient.postAnswer(draft.questionId, draft.draftReply);
    draft.status = 'sent';
    this.postedAnswers.push({ questionId: draft.questionId, commentContent: draft.draftReply });
    return true;
  }
}

/**
 * 네이버 커머스 API 클라이언트 래퍼:
 * - OAuth2 토큰 3시간 캐싱 (남은 시간 30분 미만 시 사전 갱신)
 * - 401 GW.AUTHN 수신 시 1회 자동 재발급 재시도
 * - 기본 2 RPS 제한 준수 (호출 간 최소 간격 보장)
 */
export class RateLimitedNaverClient {
  private cachedToken?: { accessToken: string; expiresAtMs: number };
  private lastRequestAtMs = 0;

  constructor(
    private readonly issueToken: () => Promise<{ accessToken: string; expiresInSec: number }>,
    private readonly minIntervalMs = 550,
  ) {}

  async getAccessToken(forceRefresh = false): Promise<string> {
    const now = Date.now();
    // 남은 유효시간이 30분(1800초) 이상이면 캐시된 토큰 재사용
    if (!forceRefresh && this.cachedToken && this.cachedToken.expiresAtMs - now > 30 * 60 * 1000) {
      return this.cachedToken.accessToken;
    }
    const issued = await this.issueToken();
    this.cachedToken = {
      accessToken: issued.accessToken,
      expiresAtMs: now + issued.expiresInSec * 1000,
    };
    return this.cachedToken.accessToken;
  }

  async execute<T>(call: (accessToken: string) => Promise<{ status: number; data: T }>): Promise<T> {
    await this.pace();
    let token = await this.getAccessToken(false);
    let res = await call(token);

    // 401 GW.AUTHN → 토큰 만료 Fallback 1회 재시도
    if (res.status === 401) {
      await this.pace();
      token = await this.getAccessToken(true);
      res = await call(token);
    }

    if (res.status >= 400) {
      throw new Error(`Naver Commerce API error: HTTP ${res.status}`);
    }
    return res.data;
  }

  private async pace(): Promise<void> {
    const elapsed = Date.now() - this.lastRequestAtMs;
    if (elapsed < this.minIntervalMs) {
      await sleep(this.minIntervalMs - elapsed);
    }
    this.lastRequestAtMs = Date.now();
  }
}
