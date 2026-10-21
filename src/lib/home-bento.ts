import type { BentoTile } from '@/components/store/brand-bento';

/**
 * 홈 브랜드 관문 타일.
 *
 * **지금은 어느 화면에서도 쓰지 않는다** (2026-08-31 운영자 요청 — 홈에서 내렸다).
 * 지우지 않고 여기 세워 둔다: 브랜드 관문은 DESIGN.md §4가 규격을 가진 홈의 단위이고,
 * 사진·대체텍스트·CTA 문구를 다시 쓰는 것이 이 파일을 남겨 두는 것보다 비싸다.
 *
 * 되살리는 법 — 원하는 화면에서:
 *
 *     import { BrandBento } from '@/components/store/brand-bento';
 *     import { HOME_BRAND_TILES } from '@/lib/home-bento';
 *     …
 *     <BrandBento tiles={HOME_BRAND_TILES} />
 *
 * 사진은 전부 임시본이다 — `public/images/gateways/ATTRIBUTION.md` 참조.
 */
export const HOME_BRAND_TILES: BentoTile[] = [
  {
    href: '/products/arcteryx-alpha-jacket-men',
    imageUrl: '/images/gateways/bento-arcteryx-v2.jpg',
    imageAlt: '눈보라가 치는 설산에서 아크테릭스 알파 재킷을 입고 있는 등반가',
    label: "Arc'teryx Alpha Jacket",
    count: '궁극의 고어텍스 프로',
    cta: '알파 재킷 보기',
    feature: true,
  },
  {
    href: '/products/coach-brooklyn-shoulder-bag-28-women',
    imageUrl: '/images/gateways/bento-coach-v2.jpg',
    imageAlt: '미니멀한 가죽 가방이 놓인 모던한 일상 공간',
    label: 'Coach Brooklyn 28',
    count: '변하지 않는 클래식',
    cta: '브루클린 백 보기',
  },
  {
    href: '/products/polo-cable-knit-cotton-cardigan-men',
    imageUrl: '/images/gateways/bento-polo-v2.jpg',
    imageAlt: '폴로 랄프 로렌 카멜색 케이블 니트 가디건을 입은 남자',
    label: 'Polo Cable-Knit',
    count: '시그니처 코튼 가디건',
    cta: '케이블 니트 보기',
  },
];
