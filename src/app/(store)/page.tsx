import Image from 'next/image';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Container } from '@/components/layout/container';
import { BrandIndex } from '@/components/store/brand-index';
import { ProductSection } from '@/components/store/product-section';
import { precomputeViews, HOME_GRID_MAX } from '@/lib/product-section-view';
import { homeSectionView } from './home-section-action';
import { storeProducts } from '@/lib/store-catalog.server';
import {
  brandIndex,
  categoryTabs,
  mixedByBrand,
  toCardProps,
  type CatalogProduct,
} from '@/lib/catalog';

/**
 * 홈 (DESIGN.md §4 Home, 2026-12-23 개편).
 *
 *   1. 첫 화면   — 한 문장과 상품 사진 두 장. 사진은 지금 팔고 있는 상품이다
 *   2. 브랜드    — 이름과 수량
 *   3. 전체 상품  — 그냥 둘러보기
 *   4. 주문하신 뒤에는 — 매입부터 교환까지, 약속이 아니라 절차로
 *
 * 순서가 곧 논지다. 물건을 먼저 보여주고, 신뢰는 마지막에 증명한다.
 *
 * 영상 첫 화면(`video-hero.tsx`)과 추천 타일(`brand-bento.tsx` + `lib/home-bento.ts`)은
 * 홈에서 내렸지만 지우지 않았다. 되살리려면 import 해서 한 줄을 넣으면 된다.
 */

/** 첫 화면 사진. 품절이면 뒤의 상품이 대신 선다 — 살 수 없는 옷을 문 앞에 걸지 않는다 */
const HERO_SLUGS = [
  'canada-goose-sterling-puffer-coat-men',
  'arcteryx-altira-insulated-cropped-jacket-women',
];

function heroPair(stocked: CatalogProduct[]): CatalogProduct[] {
  const picked = HERO_SLUGS.flatMap((slug) => stocked.find((p) => p.slug === slug) ?? []);
  const spare = stocked.filter((p) => p.category === 'outerwear' && !picked.includes(p));
  return [...picked, ...spare].slice(0, 2);
}

const AFTER_ORDER = [
  {
    title: '직접 구매',
    lines: [
      '캐나다 공식 온라인·오프라인 스토어에서 직접 구매합니다.',
      '모든 상품은 공식 구매 인보이스를 함께 보내 드립니다.',
    ],
    href: '/guide/inspection#sourcing',
    link: '구매 경로',
  },
  {
    title: '실물 검수',
    lines: [
      '출고 전 택·시리얼·사이즈 라벨과 봉제 상태를 확인합니다.',
      '보정 없는 실물 검수 사진을 그대로 기록해 드립니다.',
    ],
    href: '/guide/inspection#photos',
    link: '검수 기준',
  },
  {
    title: '영업일 7~14일',
    lines: [
      '캘거리에서 주 3회 출고해 영업일 기준 7~14일 걸립니다.',
      '배송 중 파손이나 분실은 RICKY가 전액 책임집니다.',
    ],
    href: '/policy/shipping',
    link: '배송 안내',
  },
  {
    title: 'US$150 이하 면세',
    lines: [
      '미화 150달러를 넘으면 통관 시 관세·부가세가 부과됩니다.',
      '예상 세액은 결제 전 화면에서 미리 확인하실 수 있습니다.',
    ],
    href: '/guide/customs',
    link: '관세 계산',
  },
  {
    title: '교환·반품',
    lines: [
      '수령 후 7일 이내 교환·반품을 신청하실 수 있습니다.',
      '하자나 오배송은 RICKY가 왕복 배송비를 부담합니다.',
    ],
    href: '/policy/returns',
    link: '상세 안내',
  },
];

/** 글 안의 이동 링크. 버튼이 아니라 밑줄 하나로 둔다 */
const TEXT_LINK =
  'relative whitespace-nowrap border-b border-outline pb-0.5 font-medium text-ink transition-colors ' +
  "duration-[var(--motion-quick)] hover:border-ink after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']";

const SECTION = 'pt-20 lg:pt-28';

/** 공식몰 재고 색인이 5분 캐시라 홈도 5분마다 다시 그린다 */
export const revalidate = 300;

export default async function Home() {
  // 품절 색상은 빼고, 전부 품절인 상품은 SOLD OUT 으로 맨 뒤에 둔다 (`stock-visibility.ts`)
  const stocked = await storeProducts();
  const tabs = categoryTabs(stocked);
  const brands = brandIndex(stocked);
  const hero = heroPair(stocked.filter((p) => !p.soldOut));
  /*
    브랜드를 번갈아 놓고(카탈로그 순서 그대로면 첫 화면이 아크테릭스뿐이다), 탭마다 추천순
    앞부분만 클라이언트로 넘긴다 (2026-12-19). 다른 정렬은 `homeSectionView` 로 받아 온다.
  */
  const section = precomputeViews(mixedByBrand(stocked).map(toCardProps), tabs, HOME_GRID_MAX);

  return (
    <>
      <section
        className="grid grid-cols-[1.25fr_1fr] lg:h-[calc(100svh-var(--h-chrome-desktop))] lg:max-h-[860px] lg:min-h-[560px]
                   lg:grid-cols-[4fr_4.6fr_3.4fr]"
      >
        <div
          className="order-last col-span-2 flex flex-col justify-end px-[var(--gutter-mobile)] pt-6 md:px-[var(--gutter-tablet)]
                     lg:order-first lg:col-span-1 lg:px-[var(--gutter-desktop)] lg:py-10"
        >
          <h1 className="text-display font-medium text-ink break-keep">
            캐나다 현지 공식 스토어,
            <br />
            RICKY가 직접 전합니다
          </h1>
          <p className="mt-3 max-w-[34ch] text-body text-muted-text break-keep lg:mt-5">
            아크테릭스, 캐나다구스, 룰루레몬 등 {brands.length}개{'\u00a0'}브랜드.
            <span className="block">실물 검수 사진과 구매 인보이스를 함께 드립니다.</span>
          </p>
          <div className="mt-5 flex gap-2 lg:mt-8 lg:gap-3">
            <ButtonLink href="/shop?gender=women" className="flex-1 lg:flex-none">
              Women&rsquo;s
            </ButtonLink>
            <ButtonLink href="/shop?gender=men" className="flex-1 lg:flex-none">
              Men&rsquo;s
            </ButtonLink>
          </div>
        </div>
        {hero.map((p, i) => (
          <Link
            key={p.slug}
            href={`/products/${p.slug}`}
            className="relative isolate block h-[50svh] overflow-hidden bg-plate lg:h-auto"
          >
            <Image
              src={p.variants[0]!.detailImages[0] ?? p.variants[0]!.cardImage}
              alt={`${p.brand} ${p.name} ${p.variants[0]!.colorKo}`}
              fill
              priority
              sizes={i === 0 ? '(max-width: 1023px) 56vw, 39vw' : '(max-width: 1023px) 44vw, 29vw'}
              className="object-cover object-top"
            />
          </Link>
        ))}
      </section>
      <Container className="hidden pt-3 lg:block">
        <p className="pl-[33.4%] text-meta text-muted-text">
          {hero.map((p) => `${p.brand} ${p.name}`).join(', ')}
        </p>
      </Container>

      {/* 헤더의 Brands 가 여기로 온다. 스티키 헤더에 제목이 가리지 않게 띄운다 */}
      <Container as="section" className={SECTION}>
        <h2 id="brands" className="mb-5 scroll-mt-24 text-headline font-medium text-ink lg:mb-7">
          브랜드
        </h2>
        <BrandIndex brands={brands} />
      </Container>

      <Container as="section" className={SECTION}>
        <div className="mb-2 flex items-baseline justify-between gap-5">
          <h2 className="text-headline font-medium text-ink">전체 상품</h2>
          <Link href="/shop" className={TEXT_LINK}>
            <span data-numeric>{stocked.length}</span>개 모두 보기
          </Link>
        </div>
        <ProductSection
          products={section.products}
          views={section.views}
          loadView={homeSectionView}
          tabs={tabs}
          preview
        />
        <div className="mt-12 flex justify-center">
          <ButtonLink href="/shop" chevron>
            상품 더 보기
          </ButtonLink>
        </div>
      </Container>

      <Container as="section" className={SECTION}>
        <div className="grid gap-6 lg:grid-cols-[4fr_8fr] lg:gap-8">
          <div>
            <h2 className="text-headline font-medium text-ink">주문하신 뒤에는</h2>
            <p className="mt-3 max-w-[28ch] text-body text-muted-text">
              현지 구매부터 도착까지 정해진 순서대로 진행합니다.
            </p>
          </div>
          <dl className="border-b border-outline">
            {AFTER_ORDER.map((row) => (
              <div
                key={row.title}
                className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-2 border-t border-outline py-5
                           lg:grid-cols-[200px_1fr_auto] lg:gap-x-8"
              >
                <dt className="text-editorial text-ink">{row.title}</dt>
                <dd className="col-span-2 row-start-2 text-body text-ink break-keep lg:col-span-1 lg:row-start-auto">
                  {row.lines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </dd>
                <dd className="col-start-2 row-start-1 text-label lg:col-start-auto lg:row-start-auto">
                  <Link href={row.href} className={TEXT_LINK}>
                    {row.link}
                  </Link>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Container>
    </>
  );
}
