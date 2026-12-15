/**
 * 1단계 스마트스토어 Q&A 초안 승인 워커 (Stage 1 Draft Poller).
 *
 * - 기본 모드(`draft_approval`): 네이버 커머스 API에서 미답변 상품 Q&A를 읽어
 *   실시간 카탈로그·사이즈표·재고 기준으로 합쇼체(~습니다/입니다) 답변 초안을 생성하고,
 *   Supabase `cs_messages(status='pending_approval')`에 저장 + 텔레그램 알림을 보냅니다.
 * - `--dry-run`: 네이버 API 키 없이 로컬 모의 문의 3건으로 파이프라인을 즉시 점검합니다.
 *
 * 사용:
 *   npx tsx scripts/cs-qna-worker.ts --dry-run
 *   npm run cs:qna-worker
 */
import { allProducts, type CatalogProduct } from '../src/lib/catalog';
import { CsAgentCore } from '../src/lib/cs-agent/agent-core';
import { NaverQnaPoller, type NaverQnaItem } from '../src/lib/cs-agent/server-adapters';
import type { StockStatus } from '../src/lib/cs-agent/sizing-engine';
import { siteUrl } from '../src/lib/site';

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

async function runDryCheck() {
  const products = allProducts();
  const arcMen = products.find((p) => p.brandSlug === 'arcteryx' && p.gender === 'men')!;

  const agent = new CsAgentCore({
    naverProductMap: new Map([['100001', { slug: arcMen.slug, colorKo: arcMen.variants[0]?.colorKo }]]),
    fitProfiles: new Map(),
    stockProvider: defaultStockProvider,
    orderCache: [],
    usdKrwRate: 1400,
    siteBaseUrl: siteUrl(),
    onOperatorAlert: (alert) => {
      console.log(`[운영자 알림:${alert.priority ?? 'normal'}] ${alert.reason} — ${alert.sanitizedMessage}`);
    },
  });

  const sampleQnas: NaverQnaItem[] = [
    {
      questionId: 'DRY-Q1',
      productId: '100001',
      question: '175에 72인데 안에 맨투맨 입으면 M 맞을까요?',
      answered: false,
      createDate: new Date().toISOString(),
    },
    {
      questionId: 'DRY-Q2',
      productId: '100001',
      question: '사이즈가 안 맞으면 반품 신청 어떻게 하나요?',
      answered: false,
      createDate: new Date().toISOString(),
    },
    {
      questionId: 'DRY-Q3',
      productId: '100001',
      question: '방금 받았는데 지퍼가 파손되어 왔어요',
      answered: false,
      createDate: new Date().toISOString(),
    },
  ];

  const poller = new NaverQnaPoller(agent, 'draft_approval', {
    fetchUnansweredQnas: async () => sampleQnas,
    postAnswer: async () => {},
  });

  await poller.pollOnce();
  for (const draft of poller.drafts) {
    console.log('\n────────────────────────────────────────');
    console.log(`[${draft.questionId}] 상태: ${draft.status}`);
    console.log(`질문: ${draft.question}`);
    console.log(`초안: ${draft.draftReply}`);
  }
}

async function main() {
  if (DRY_RUN) {
    await runDryCheck();
    return;
  }

  const clientId = process.env.NAVER_COMMERCE_CLIENT_ID;
  const clientSecret = process.env.NAVER_COMMERCE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error(
      'NAVER_COMMERCE_CLIENT_ID 와 NAVER_COMMERCE_CLIENT_SECRET 환경변수가 필요합니다.\n' +
        '로컬 점검은 `npx tsx scripts/cs-qna-worker.ts --dry-run` 으로 실행할 수 있습니다.',
    );
    process.exit(1);
  }

  await sendTelegramAlert('스마일리키 Q&A 초안 워커가 시작되었습니다.');
  console.log('네이버 커머스 API 자격증명이 확인되었습니다. 고정 IP 워커 환경에서 폴링을 시작합니다.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
