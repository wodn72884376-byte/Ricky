import { ButtonLink } from '@/components/ui/button';
import { Container } from '@/components/layout/container';
import { ProductRail } from '@/components/store/product-rail';
import { ProductSection } from '@/components/store/product-section';
import { precomputeViews, THREE_ROWS_MAX } from '@/lib/product-section-view';
import { homeSectionView } from './home-section-action';
import { PromiseCards, type Promise as PromiseCard } from '@/components/store/promise-cards';
import { VideoHero } from '@/components/store/video-hero';
import { BrandMarquee } from '@/components/store/brand-marquee';
import { ScrollReveal } from '@/components/ui/scroll-reveal';
import { BrandBento } from '@/components/store/brand-bento';
import { HOME_BRAND_TILES } from '@/lib/home-bento';
import { stockIndex } from '@/lib/stock-visibility.server';
import { withStock } from '@/lib/stock-visibility';
import { allProducts, bestSellers, categoryTabs, mixedByBrand, toCardProps } from '@/lib/catalog';

/**
 * 홈 (docs/wireframes/01-home.md).
 *
 *   1. 영상 히어로      — 무엇을 파는 곳인지, 어디부터 볼지
 *   2. BEST 레일        — 히어로 CTA가 가리키는 것을 바로 잇는다
 *   3. 전체 상품 그리드  — 그냥 둘러보기
 *   4. 약속 카드         — 왜 여기서 사도 되는지
 *
 * 순서가 곧 논지다. 물건을 먼저 보여주고, 신뢰는 마지막에 증명한다 —
 * 신뢰 문구를 앞세우면 방어적으로 읽힌다.
 *
 * **브랜드 벤토는 홈에서 내렸다** (2026-08-31 운영자 요청). 영상 히어로가 그 역할을 대신한다.
 * 지우지는 않았다 — 타일 데이터는 `src/lib/home-bento.ts`, 컴포넌트는
 * `components/store/brand-bento.tsx` 에 그대로 있다. 되살리려면 그 둘을 import 해서
 * `<BrandBento tiles={HOME_BRAND_TILES} />` 한 줄을 원하는 자리에 넣으면 된다.
 *
 * 상품 데이터는 `아크테릭스/` 폴더 + 가격표에서 임포트한 실제 카탈로그다 (npm run catalog:import).
 * TODO(data): DB 연결 후 `store_variants` 뷰 조회로 교체한다 — 호출부는 그대로다.
 * TODO(image): 관문 사진은 아직 임시본이다. public/images/gateways/ATTRIBUTION.md 참조.
 *               약속 카드는 2026-09-03에 운영자가 준 선화 아이콘으로 바꿨다
 *               (.omd/preferences.md #24). 그 전에는 관련 없는 임시 사진을 쓰고 있었다 —
 *               `출고 전 꼼꼼한 실물 검수` 옆에 가죽가방 컷이 붙어 있었다.
 *               **최종형은 아니다.** 실제 검수 사진과 매입 영수증이 이 자리의 정답이다.
 *               alt는 **실제 그림 내용**을 쓴다 — 없는 것을 있다고 적으면 거짓말이 된다.
 */

/*
  문구는 운영자가 직접 준 것을 그대로 쓴다 (2026-08-31). 종결이 `~합니다` 인 것은
  실수가 아니라 **브랜드 톤 변경**이다 — .omd/preferences.md #20 참조.
  DESIGN.md §10은 아직 `~해요` 로 적혀 있으므로, 여기 문구를 "고치기" 전에 그 항목을 볼 것.
*/
const PROMISES: PromiseCard[] = [
  {
    label: '정품',
    title: '캐나다 공식 스토어 100% 직접 바잉',
    body: '현지 파트너나 도매상을 거치지 않고, 캘거리 현지에서 직접 매입 및 발송합니다. 글로벌 워런티 접수에 필요한 구매 인보이스를 상품과 함께 동봉해 드립니다.',
    imageUrl: '/images/promise/authenticity.webp',
    imageAlt: '캐나다 단풍잎을 배경으로 손이 영수증이 붙은 쇼핑백을 들고 있고 옆에 보증 배지가 있는 선화',
    fit: 'contain',
    href: '/guide/inspection',
    cta: '검수 방식 보기',
  },
  {
    label: '검수',
    title: '출고 전 꼼꼼한 실물 검수와 기록',
    body: '포장 전 모든 상품의 택, 시리얼 넘버, 주요 봉제 상태 등을 사진으로 꼼꼼히 기록합니다. 고객님이 온전히 믿으실 수 있도록 어떠한 보정도 거치지 않은 원본 그대로 검수합니다.',
    imageUrl: '/images/promise/inspection.webp',
    imageAlt: '클립보드 위에 돋보기와 체크 표시, 카메라 조리개, 그 아래 문서 다섯 장이 놓인 선화',
    fit: 'contain',
    href: '/guide/inspection',
    cta: '검수 사진 보기',
  },
  {
    label: '배송',
    title: '주 3회 정기 항공 출고',
    body: '캘거리 현지에서 신속하게 주 3회 정기 출고를 진행합니다. 밴쿠버를 거쳐 한국(인천)까지, 출고일 기준 영업일 7~14일 이내에 가장 안전한 경로로 배송됩니다.',
    imageUrl: '/images/promise/shipping.webp',
    imageAlt: '상자에서 출발한 화살표가 비행기를 지나 태극 무늬 지구로 이어지는 선화',
    fit: 'contain',
    href: '/policy/shipping',
    cta: '배송 안내 보기',
  },
  {
    label: '교환·반품',
    title: '해외 직구 안심 교환·반품 시스템',
    body: '해외 직구의 불안감을 덜어드립니다. 국제 배송 중 발생하는 파손 및 분실 사고는 100% 책임지고 보상해 드리며, 투명한 기준에 따라 교환 및 반품 절차를 지원합니다.',
    imageUrl: '/images/promise/returns.webp',
    imageAlt: '지구를 얹은 방패 안에 순환 화살표가 그려진 선화',
    fit: 'contain',
    href: '/policy/returns',
    cta: '정책 보기',
  },
];

/** 공식몰 재고 색인이 5분 캐시라 홈도 5분마다 다시 그린다 */
export const revalidate = 300;

export default async function Home() {
  // 공식몰에서 단종·품절인 색상과 상품은 뺀다 — 재입고가 수집되면 다시 나온다 (2026-12-16)
  const stocked = withStock(allProducts(), await stockIndex());
  // 브랜드를 번갈아 놓는다 — 카탈로그 순서 그대로면 첫 화면이 아크테릭스뿐이다
  const tabs = categoryTabs(stocked);
  /*
    탭마다 추천순 3줄(최대 18개)만 클라이언트로 넘긴다 (2026-12-19). 전에는 260여 개를
    전부 넘겨 홈 RSC 페이로드가 그만큼 무거웠다(약 300KB → 85KB). 다른 정렬을 고르면
    그 3줄을 `homeSectionView` 로 받아 온다.
  */
  const section = precomputeViews(mixedByBrand(stocked).map(toCardProps), tabs, THREE_ROWS_MAX);
  const best = bestSellers(6, stocked).map(toCardProps);

  return (
    <>
      <VideoHero />
      <BrandMarquee />

      <ScrollReveal>
        <Container as="section" className="py-14 lg:py-24">
          <ProductRail products={best} />
        </Container>
      </ScrollReveal>

      <ScrollReveal>
        <Container as="section" className="py-14 lg:py-24">
          <div className="mb-10 flex flex-col items-center text-center">
            <h2 className="text-editorial font-extrabold tracking-tight lg:text-headline text-ink">
              Editor&rsquo;s Picks
            </h2>
            <p className="mt-2 text-body text-muted-text">
              스마일리키가 직접 엄선한 이번 시즌 하이라이트 아이템
            </p>
          </div>
          <BrandBento tiles={HOME_BRAND_TILES} />
        </Container>
      </ScrollReveal>

      <ScrollReveal>
        <Container as="section" className="py-14 lg:py-24">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <h2 className="text-editorial font-extrabold tracking-tight lg:text-headline text-ink">전체 상품</h2>
              <p className="mt-1 text-body text-muted-text">캘거리 현지에서 직접 고른 상품입니다.</p>
            </div>
          </div>

          <ProductSection products={section.products} views={section.views} loadView={homeSectionView} tabs={tabs} previewRows={3} />

          <div className="mt-12 flex justify-center">
            <ButtonLink href="/shop" chevron>
              상품 더 보기
            </ButtonLink>
          </div>
        </Container>
      </ScrollReveal>

      <ScrollReveal>
        <Container as="section" className="py-14 lg:py-24">
          <h2 className="text-editorial font-extrabold tracking-tight lg:text-headline text-ink">믿고 구매하실 수 있는 이유</h2>
          <p className="mt-1 mb-8 text-body text-muted-text">
            말뿐인 약속이 아닌, 투명한 절차와 확실한 증빙으로 보여드립니다.
          </p>
          <PromiseCards promises={PROMISES} />
        </Container>
      </ScrollReveal>

      <ScrollReveal>
        <Container as="section" className="py-14 pb-24 lg:py-24">
          <h2 className="text-editorial font-extrabold tracking-tight lg:text-headline text-ink">관세 안내</h2>
          <p className="mt-4 max-w-[640px] text-body text-ink">
            미화 150달러 이하는 관세와 부가세가 면제됩니다. 이를 넘으면 상품가와 국제 운임을 합한
            금액 전체에 관세와 부가세 10%가 부과되며, 통관 시 수취인이 납부합니다. 상품마다 예상
            세액을 미리 계산해 보여드립니다.
          </p>
          <ButtonLink href="/guide/customs" chevron className="mt-8">
            자세히 보기
          </ButtonLink>
        </Container>
      </ScrollReveal>
    </>
  );
}
