/**
 * 브랜드 로고 (흑백). 홈 마퀴와 브랜드 페이지 히어로가 함께 쓴다.
 * 원본과 출처는 `public/images/brands/README.md`.
 *
 * `h` 는 마퀴에서의 시각 높이(px)다. 로고마다 글자 굵기와 여백이 달라서 같은 높이로 두면
 * Coach 는 무겁고 Ralph Lauren 은 사라진다 — 눈으로 맞춘 값이다.
 * 다른 자리에서는 이 값에 배수를 곱해 쓴다 — 로고끼리의 균형이 그대로 유지된다.
 */
export type BrandLogo = {
  slug: string;
  name: string;
  src: string;
  /** 원본 픽셀 크기. next/image 의 width/height 로만 쓴다 */
  width: number;
  height: number;
  /** 마퀴 기준 시각 높이(px) */
  h: number;
};

export const BRAND_LOGOS: BrandLogo[] = [
  { slug: 'arcteryx', name: "Arc'teryx", src: '/images/brands/arcteryx.svg', width: 153, height: 25, h: 22 },
  { slug: 'lululemon', name: 'lululemon', src: '/images/brands/lululemon.svg', width: 33, height: 33, h: 34 },
  { slug: 'coach', name: 'Coach', src: '/images/brands/coach.svg', width: 252, height: 28, h: 20 },
  { slug: 'polo', name: 'Polo Ralph Lauren', src: '/images/brands/polo-ralph-lauren.svg', width: 350, height: 25, h: 15 },
  { slug: 'tommy', name: 'Tommy Hilfiger', src: '/images/brands/tommy-hilfiger.svg', width: 567, height: 32, h: 14 },
  { slug: 'canada-goose', name: 'Canada Goose', src: '/images/brands/canada-goose.svg', width: 244, height: 20, h: 17 },
  { slug: 'nobis', name: 'Nobis', src: '/images/brands/nobis.png', width: 899, height: 316, h: 28 },
  { slug: 'alo', name: 'Alo Yoga', src: '/images/brands/alo.svg', width: 71, height: 48, h: 30 },
  { slug: 'tumi', name: 'TUMI', src: '/images/brands/tumi.png', width: 338, height: 89, h: 22 },
];

export function brandLogo(slug: string): BrandLogo | undefined {
  return BRAND_LOGOS.find((logo) => logo.slug === slug);
}
