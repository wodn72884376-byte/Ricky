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
 * 사진은 운영자가 준 생성 이미지다(2026-11-07, Gemini). v2 이전 임시본의 출처는
 * `public/images/gateways/ATTRIBUTION.md`.
 */
/*
 * Editor's Picks — 우리 모델 착용컷(2026-12-14 운영자 요청, 2026-12-15 알로 어콜레이드 쿼터집·폴로 케이블 폴로 스웨터로 교체). 이전 생성 이미지 타일(알파 재킷 남성·
 * 케이블 니트 가디건 남성)은 여성 모델컷이 없는 상품이라 같은 브랜드의 여성 상품으로 바꿨다.
 * 원본: 운영자 PC `Downloads/모델착용/여자`, 4:5 로 잘라 webp 로 줄였다.
 */
export const HOME_BRAND_TILES: BentoTile[] = [
  {
    href: '/products/alo-accolade-1-4-zip-pullover-women',
    imageUrl: '/images/gateways/pick-alo-accolade-quarter-zip-women.webp',
    imageAlt: '거리의 베이지 벽에 기대어 회색 알로 어콜레이드 쿼터집 풀오버에 검은 레깅스를 입고 웃는 여자',
    label: 'Alo Accolade 1/4 Zip',
    count: '스탠드칼라 쿼터집 풀오버',
    cta: '어콜레이드 보기',
    feature: true,
  },
  {
    href: '/products/polo-cable-knit-wool-cashmere-polo-sweater-women',
    imageUrl: '/images/gateways/pick-polo-cable-polo-sweater-women.webp',
    imageAlt: '창가 방에서 크림색 폴로 랄프 로렌 케이블 니트 폴로 스웨터를 입은 여자',
    label: 'Polo Cable-Knit Polo',
    count: '울 캐시미어 폴로 스웨터',
    cta: '폴로 스웨터 보기',
  },
];
