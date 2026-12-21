/**
 * 네이버 톡톡 챗봇 API 웹훅 서버 (순수 캐나다 해외사업자 1순위 채널).
 *
 * - 해외사업자 계정으로 네이버 톡톡 파트너센터 검수(`사용중`) 완료 후
 *   [개발자 도구 > 챗봇 API 설정]에 `/webhook/talktalk` (HTTPS)을 등록해 사용합니다.
 * - 지원 이벤트: `open`(스마트스토어 상품 유입), `send`(6초 디바운싱·말풍선 분할),
 *   `echo`(대표님 파트너센터 직접 개입 시 즉시 6시간 봇 자동 정지).
 * - 로컬 점검: `npx tsx scripts/cs-talktalk-server.ts --dry-run`
 */
import { allProducts, type CatalogProduct } from '../src/lib/catalog';
import { CsAgentCore } from '../src/lib/cs-agent/agent-core';
import { createCsWebhookServer } from '../src/lib/cs-agent/server-adapters';
import type { StockStatus } from '../src/lib/cs-agent/sizing-engine';
import { siteUrl } from '../src/lib/site';

const PORT = Number(process.env.CS_SERVER_PORT || 8787);
const SEND_TOKEN = process.env.NAVER_TALKTALK_SEND_TOKEN;
const DRY_RUN = process.argv.includes('--dry-run');

function defaultStockProvider(product: CatalogProduct): StockStatus[] {
  const colorKo = product.variants[0]?.colorKo ?? '블랙';
  return product.sizes.map((size) => ({
    size,
    colorKo,
    purchasable: true,
    checkedWithinFreshnessWindow: true,
    supplierCheckedAt: new Date().toISOString(),
  }));
}

async function sendTalkTalkReply(userId: string, text: string): Promise<void> {
  if (DRY_RUN || !SEND_TOKEN) {
    console.log(`[톡톡 DRY 발송 → ${userId}] ${text}`);
    return;
  }
  const res = await fetch('https://gw.talk.naver.com/chatbot/v1/event', {
    method: 'POST',
    headers: {
      Authorization: SEND_TOKEN,
      'Content-Type': 'application/json;charset=UTF-8',
    },
    body: JSON.stringify({
      event: 'send',
      user: userId,
      textContent: { text },
    }),
  });
  if (!res.ok) {
    console.error(`[톡톡 발송 실패] HTTP ${res.status}: ${await res.text()}`);
  }
}

async function sendTelegramAlert(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
}

function main() {
  const products = allProducts();
  const naverProductMap = new Map<string, { slug: string; colorKo?: string }>();
  // 실서비스에서는 Supabase `cs_naver_product_map` 테이블에서 로드한다.
  const sampleArc = products.find((p) => p.brandSlug === 'arcteryx' && p.gender === 'men');
  if (sampleArc) {
    naverProductMap.set('100001', { slug: sampleArc.slug, colorKo: sampleArc.variants[0]?.colorKo });
  }

  const agent = new CsAgentCore({
    naverProductMap,
    fitProfiles: new Map(),
    stockProvider: defaultStockProvider,
    orderCache: [],
    usdKrwRate: 1400,
    siteBaseUrl: siteUrl(),
    timeScale: DRY_RUN ? 0.05 : 1,
    onOperatorAlert: (alert) => {
      const msg = `[스마일리키 ${alert.priority === 'urgent' ? '긴급 클레임' : '상담원 확인'}] ${alert.reason}\n채널: ${alert.channel} / 유저: ${alert.userId}\n내용: ${alert.sanitizedMessage}`;
      console.log(msg);
      void sendTelegramAlert(msg);
    },
  });

  const { server } = createCsWebhookServer({
    agent,
    debounceMs: DRY_RUN ? 500 : 6000,
    maxWaitMs: DRY_RUN ? 1500 : 18000,
    onTalkTalkSend: async (msg) => {
      await sendTalkTalkReply(msg.userId, msg.text);
    },
  });

  server.listen(PORT, () => {
    console.log(
      `[RICKY CS] 네이버 톡톡 웹훅 서버 실행 중: http://0.0.0.0:${PORT}/webhook/talktalk` +
        (DRY_RUN || !SEND_TOKEN ? ' (DRY-RUN 모드)' : ' (실발송 모드)'),
    );
  });
}

main();
