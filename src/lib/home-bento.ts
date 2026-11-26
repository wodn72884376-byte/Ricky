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
export const HOME_BRAND_TILES: BentoTile[] = [
  {
    href: '/products/arcteryx-alpha-jacket-men',
    imageUrl: '/images/gateways/bento-arcteryx-v3.jpg',
    imageAlt: '노출 콘크리트 벽 앞에서 검은 아크테릭스 하드쉘 재킷에 브라운 와이드 팬츠를 입고 선 남자',
    label: "Arc'teryx Alpha Jacket",
    count: '궁극의 고어텍스 프로',
    cta: '알파 재킷 보기',
    feature: true,
  },
  {
    href: '/products/polo-cable-knit-cotton-cardigan-men',
    imageUrl: '/images/gateways/bento-polo-v3.jpg',
    imageAlt: '엘리베이터 거울 앞에서 크림색 폴로 랄프 로렌 케이블 니트에 청바지를 입고 셀카를 찍는 여자',
    label: 'Polo Cable-Knit',
    count: '시그니처 코튼 가디건',
    cta: '케이블 니트 보기',
  },
];
