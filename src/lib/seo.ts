import type { Metadata } from 'next';
import type { CatalogProduct, CatalogVariant } from '@/lib/catalog';
import { formatKrw } from '@/lib/money';

/**
 * 상품·브랜드 페이지의 검색·공유 메타데이터 (2026-12-23, 네이버 서치어드바이저 점검).
 *
 * 전에는 상품 페이지가 사이트 공통 설명과 공통 공유 카드(og:url `/`)를 물려받아
 * 200여 개 상품이 검색 결과에서 같은 문장으로 보였고, 상품 링크를 공유해도 첫 화면 카드가 떴다.
 *
 * 문장은 상품 데이터로만 만든다 — 지어낸 수식어를 넣지 않는다.
 * 가격은 고객 화면에 보이는 원화 판매가뿐이다. 원가·환율은 넣지 않는다 (CLAUDE.md 규칙 1).
 *
 * Next 는 `openGraph` 를 통째로 덮어쓰므로 siteName·locale 을 여기서 다시 적는다.
 */

const GENDER_KO: Record<CatalogProduct['gender'], string> = {
  men: '남성',
  women: '여성',
  unisex: '공용',
  kids: '아동',
};

/**
 * 공유 카드 사진. 카카오톡 미리보기가 webp 를 읽지 못하는 경우가 있어 Netlify 이미지 CDN 으로 jpg 변환한다
 * (메일 템플릿과 같은 경로, `src/lib/email/layout.ts`).
 */
export function ogImagePath(path: string): string {
  return `/.netlify/images?url=${encodeURIComponent(path)}&w=1200&fm=jpg&q=80`;
}

export function productTitle(p: CatalogProduct): string {
  return `${p.brand} ${p.name} ${GENDER_KO[p.gender]}`;
}

/** 색상마다 값이 다르면 가장 낮은 값 + "부터" */
export function productPriceText(p: CatalogProduct): string {
  const prices = p.variants.map((v) => v.priceKrw ?? p.priceKrw);
  const min = Math.min(...prices);
  return new Set(prices).size > 1 ? `${formatKrw(min)}부터` : formatKrw(min);
}

export function productDescription(p: CatalogProduct): string {
  return (
    `${p.brand} ${p.name}(${GENDER_KO[p.gender]}). 캐나다 공식 온라인 및 오프라인 스토어에서 직접 매입해 한국으로 보냅니다. ` +
    `판매가 ${productPriceText(p)}, 국제 배송비 별도.`
  );
}

export function productMetadata(p: CatalogProduct, variant: CatalogVariant | undefined): Metadata {
  const url = `/products/${p.slug}`;
  const title = productTitle(p);
  const description = productDescription(p);
  const image = (variant ?? p.variants[0])?.cardImage;
  return {
    title,
    description,
    // ?color= 로 열려도 대표 주소는 하나 — 색상 주소를 중복 페이지로 보지 않게
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      siteName: 'RICKY',
      locale: 'ko_KR',
      title: `${title} — RICKY`,
      description,
      url,
      ...(image ? { images: [{ url: ogImagePath(image), alt: title }] } : {}),
    },
  };
}

export function brandMetadata(slug: string, label: string): Metadata {
  const url = `/brands/${slug}`;
  const description = `${label} 상품을 캐나다 공식 온라인 및 오프라인 스토어에서 직접 매입해 한국으로 보냅니다. 원화 판매가로 결제하고, 검수 사진과 구매 인보이스를 함께 드립니다.`;
  return {
    title: label,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      siteName: 'RICKY',
      locale: 'ko_KR',
      title: `${label} — RICKY`,
      description,
      url,
      // openGraph 를 덮어쓰면 사이트 기본 카드(app/opengraph-image)도 빠진다 — 다시 단다
      images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: `${label} — RICKY` }],
    },
  };
}
