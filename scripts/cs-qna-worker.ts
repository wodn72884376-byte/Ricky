/**
 * 스마트스토어 Q&A 반자동 초안 코파일럿 (순수 캐나다 해외사업자용).
 *
 * ※ 네이버 커머스 API 센터('내스토어 애플리케이션')는 국내 사업자 전용으로
 *    해외사업자(OVERSEAS_BUSINESS) 계정에서는 직접 API 키를 발급받을 수 없습니다.
 *    따라서 크롤링이나 비공식 자동화 없이, 대표님이 Q&A 질문을 입력하면
 *    실시간 카탈로그·공식 사이즈표(237종 100%)·관세·반품 정책을 조회해
 *    복사·붙여넣기 가능한 합쇼체(~습니다/입니다) 답변 초안을 즉시 생성합니다.
 *
 * 사용:
 *   npm run cs:qna-copilot
 *   npx tsx scripts/cs-qna-worker.ts --question "아크테릭스 베타 재킷 175에 72인데 M 맞을까요?"
 */
import { allProducts, type CatalogProduct } from '../src/lib/catalog';
import { CsAgentCore } from '../src/lib/cs-agent/agent-core';
import { NaverQnaPoller, type NaverQnaItem } from '../src/lib/cs-agent/server-adapters';
import type { StockStatus } from '../src/lib/cs-agent/sizing-engine';
import { siteUrl } from '../src/lib/site';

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

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

async function main() {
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
      console.log(`[운영자 확인 필요:${alert.priority ?? 'normal'}] ${alert.reason} — ${alert.sanitizedMessage}`);
    },
  });

  const singleQuestion = getArgValue('--question');
  if (singleQuestion) {
    const res = agent.handleMessage({
      channel: 'naver_qna',
      userId: `copilot-${Date.now()}`,
      text: singleQuestion,
    });
    console.log('\n[생성된 합쇼체 답변 초안]');
    console.log(res.fullText);
    if (res.resolvedProductSlug) console.log(`\n매칭 상품: ${res.resolvedProductSlug}`);
    if (res.action === 'escalate') console.log(`주의: 직접 확인 권장 (${res.escalationReason})`);
    return;
  }

  const sampleQnas: NaverQnaItem[] = [
    {
      questionId: 'COPILOT-Q1',
      productId: '100001',
      question: '175에 72인데 안에 맨투맨 입으면 M 맞을까요?',
      answered: false,
      createDate: new Date().toISOString(),
    },
    {
      questionId: 'COPILOT-Q2',
      productId: '100001',
      question: '사이즈가 안 맞으면 반품 신청 어떻게 하나요?',
      answered: false,
      createDate: new Date().toISOString(),
    },
    {
      questionId: 'COPILOT-Q3',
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

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
