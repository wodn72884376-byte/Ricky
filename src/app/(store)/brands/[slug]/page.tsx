import Image from 'next/image';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Container } from '@/components/layout/container';
import { PagedProductGrid } from '@/components/store/paged-product-grid';
import { LinkedFilterBar } from '@/components/store/linked-filter-bar';
import { EmptyResult, EmptyState } from '@/components/ui/states';
import { ButtonLink } from '@/components/ui/button';
import { brandLogo } from '@/lib/brand-logos';
import { brandMetadata } from '@/lib/seo';
import { BRAND_COLUMNS, GENDER_LABEL, parseGender } from '@/lib/nav';
import { soldOutLast } from '@/lib/product-section-view';
import { storeProducts } from '@/lib/store-catalog.server';
import { byBrand, categoryTabs, filterGender, genderTabs, mixedByGender, toCardProps } from '@/lib/catalog';
import type { SortKey } from '@/components/store/product-filter-bar';

/**
 * 브랜드 목록 (docs/wireframes/02-brands-slug.md).
 *
 * 필터·정렬은 **URL 검색 파라미터**로 다룬다. 서버에서 걸러 렌더하므로
 * 공유·뒤로가기·SEO가 살아 있고, 상품이 많아져도 클라이언트로 다 내려보내지 않는다.
 *
 * TODO(data): DB 연결 후 `store_variants` 뷰 조회로 교체한다 —
 *             `product_variants` 직접 조회는 원가 노출이다 (PROJECT.md §3.1).
 */

export function generateStaticParams() {
  return BRAND_COLUMNS.map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps<'/brands/[slug]'>) {
  const { slug } = await params;
  const brand = BRAND_COLUMNS.find((b) => b.slug === slug);
  return brand ? brandMetadata(brand.slug, brand.label) : { title: '브랜드를 찾을 수 없습니다' };
}

function sortProducts<T extends { priceKrw: number; compareAtKrw?: number; arrivedAt: string }>(
  items: T[],
  sort: SortKey,
): T[] {
  const rate = (p: T) => (p.compareAtKrw ? 1 - p.priceKrw / p.compareAtKrw : 0);
  switch (sort) {
    case 'price_low':
      return [...items].sort((a, b) => a.priceKrw - b.priceKrw);
    case 'price_high':
      return [...items].sort((a, b) => b.priceKrw - a.priceKrw);
    case 'discount':
      return [...items].sort((a, b) => rate(b) - rate(a));
    case 'newest':
      return [...items].sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt));
    default:
      return items;
  }
}

export default async function BrandPage({ params, searchParams }: PageProps<'/brands/[slug]'>) {
  const { slug } = await params;
  const brand = BRAND_COLUMNS.find((b) => b.slug === slug);
  if (!brand) notFound();

  const sp = await searchParams;
  const category = typeof sp.category === 'string' ? sp.category : null;
  const sort = (typeof sp.sort === 'string' ? sp.sort : 'recommended') as SortKey;
  // 메가 메뉴가 `?gender=`를 달고 들어온다. unisex는 양쪽에 모두 나온다.
  const gender = parseGender(sp.gender);

  const logo = brandLogo(slug);
  // 품절 색상은 빼고, 전부 품절인 상품은 SOLD OUT 으로 맨 뒤에 둔다 (`stock-visibility.ts`)
  const allInBrand = await storeProducts(byBrand(slug));
  // `전체` 에서는 성별을 번갈아 놓는다 — 카탈로그 순서는 성별 덩어리다 (2026-12-15)
  const brandProducts = gender ? filterGender(allInBrand, gender) : mixedByGender(allInBrand);
  const inBrand = brandProducts.map(toCardProps);
  const filtered = category ? inBrand.filter((p) => p.category === category) : inBrand;
  const visible = soldOutLast(sortProducts(filtered, sort));

  return (
    <>
      {/*
        히어로는 사진이 아니라 브랜드 로고다 (운영자 요청 2026-10-06).
        사진은 세 브랜드에만 있어서 나머지 다섯은 히어로 없이 시작했다 — 로고는 여덟 곳 모두 있다.
        로고 크기는 마퀴와 같은 시각 높이(`h`)에 배수를 곱한다. 로고끼리의 균형을 다시 맞추지 않아도 된다.
        로고가 곧 브랜드명이므로 h1 이 로고를 감싸고, alt 가 제목 텍스트가 된다.
      */}
      {logo && (
        <Container as="section">
          <h1 className="flex h-[28vh] min-h-[200px] w-full items-center justify-center lg:h-[34vh] lg:min-h-[260px]">
            <Image
              src={logo.src}
              alt={brand.label}
              width={logo.width}
              height={logo.height}
              unoptimized
              priority
              style={{ '--logo-h': `${logo.h}px` } as React.CSSProperties}
              className="h-[calc(var(--logo-h)*2.2)] w-auto max-w-[80%] object-contain lg:max-w-[56%] lg:h-[calc(var(--logo-h)*3.4)]"
            />
          </h1>
        </Container>
      )}

      <Container as="section" className="py-10 lg:py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            {!logo && <h1 className="text-headline font-medium">{brand.label}</h1>}
            {gender && (
              <p className="text-meta text-muted-text">
                {GENDER_LABEL[gender]}
              </p>
            )}
          </div>
          {brandProducts.length > 0 && (
            <p data-numeric className="text-body text-muted-text">
              {visible.length}개
            </p>
          )}
        </div>

        {/*
          아직 한 점도 매입하지 않은 브랜드는 필터를 걸 대상이 없다.
          "조건에 맞는 상품이 없어요"는 필터를 조정하라는 뜻이라 여기서는 거짓말이 된다.
        */}
        {brandProducts.length === 0 ? (
          <EmptyState
            className="border-t border-outline"
            /* 라틴 표기 뒤 조사는 한글 발음을 따라가므로 라벨에 조사를 직접 붙이지 않는다 —
               `Nobis은`이 되지 않도록 항상 `상품은`을 사이에 둔다 */
            message={
              gender
                ? `${brand.label} ${GENDER_LABEL[gender]} 상품은 현재 준비 중입니다.`
                : `${brand.label} 상품은 현재 준비 중입니다. 입고가 시작되면 이곳에서 확인하실 수 있습니다.`
            }
            action={
              <ButtonLink href="/brands/arcteryx" chevron>
                판매 중인 상품 보기
              </ButtonLink>
            }
          />
        ) : (
          <>
            {/* useSearchParams를 쓰므로 Suspense가 필요하다 (Next 16 정적 렌더 규칙) */}
            <Suspense fallback={<div className="mb-10 h-12 border-y border-outline" />}>
              <LinkedFilterBar
                tabs={categoryTabs(brandProducts)}
                basePath={`/brands/${slug}`}
                genders={genderTabs(allInBrand)}
              />
            </Suspense>

            {visible.length === 0 ? (
              <div className="flex flex-col items-start gap-6">
                <EmptyResult message="이 조건에 맞는 상품이 없습니다." />
                <ButtonLink href={`/brands/${slug}`} chevron>
                  전체 보기
                </ButtonLink>
              </div>
            ) : (
              // key 가 바뀌면 필터·정렬을 바꾼 것이다 — 다시 처음 20개부터
              <PagedProductGrid
              key={`${gender}-${category}-${sort}`}
              listKey={`${slug}-${gender}-${category}-${sort}`}
              products={visible}
            />
            )}
          </>
        )}
      </Container>
    </>
  );
}
