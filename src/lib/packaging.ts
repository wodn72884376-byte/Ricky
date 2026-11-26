/**
 * 상품 상세의 '포장' 섹션 — 브랜드 공식 패키지를 그대로 보내는 경우만 싣는다.
 *
 * 지금은 캐나다구스뿐이다. 캐나다 공식몰 PDP 의 PACKAGING 탭(2026-11-15 확인):
 *   "Your Canada Goose order is packed in our signature black gift box …
 *    Please note, this excludes accessory and footwear orders, which are delivered in their
 *    own signature packaging."
 * 그래서 **액세서리·신발은 뺀다** — 그 상품은 기프트 박스로 오지 않는다.
 *
 * 이 문구는 RICKY 가 한국 고객에게 하는 약속이다. 공식몰이 RICKY 에게 보내는 포장을
 * 옮겨 적은 것만으로는 성립하지 않는다 — 운영자가 "기프트 박스째, 가먼트백도 함께 보낸다"고
 * 확인했다(2026-11-15). 출고 방식이 바뀌면(부피무게를 줄이려 박스를 빼는 등) 여기부터 고친다.
 *
 * 확인 방법: 카탈로그 캐나다구스 26개 중 25개는 확장 캡처의 상세 구획에서 같은 문구를 확인했다.
 * Freestyle Crew Vest 는 카탈로그 주소가 사이트 이전 전 주소(`/ca/en/pr/…`)라 캡처에 탭이 없었다 —
 * 문구가 상품별이 아니라 주문 단위 정책이고 아우터이므로 같은 대상으로 본다.
 */
import type { CatalogProduct } from '@/lib/catalog';

export type Packaging = {
  /** 고객 대면 본문 — `~합니다` (preferences.md #20) */
  body: string;
  images: { src: string; alt: string; width: number; height: number }[];
  source: { label: string; url: string; checked: string };
};

/** 공식 패키지 대상이 아닌 카테고리. 카탈로그에는 신발이 아직 없지만 공식몰 예외 그대로 둔다 */
const EXCLUDED_CATEGORIES = new Set(['accessory', 'footwear', 'shoes']);

/**
 * 공식몰 원본이 248×372 다(Shopify 원본 크기 — `width=1440` 을 줘도 키워 주지 않는다).
 * 화면에서도 이 크기를 넘기지 않는다. 키우면 흐려진다.
 */
const CANADA_GOOSE: Packaging = {
  body:
    '캐나다구스 공식 스토어에서 받은 블랙 기프트 박스와 로고 가먼트백을 그대로 함께 보내드립니다. ' +
    '검수를 위해 출고 전에 한 번 열어 실물을 확인한 뒤 다시 담습니다.',
  images: [
    { src: '/images/packaging/canada-goose/gift-box.jpg', alt: '캐나다구스 블랙 기프트 박스', width: 248, height: 372 },
    { src: '/images/packaging/canada-goose/garment-bag.jpg', alt: '캐나다구스 로고 가먼트백', width: 248, height: 372 },
  ],
  source: {
    label: '캐나다구스 캐나다 공식몰',
    url: 'https://www.canadagoose.com/en-ca/',
    checked: '2026-11-15',
  },
};

export function packagingFor(product: Pick<CatalogProduct, 'brandSlug' | 'category'>): Packaging | null {
  if (EXCLUDED_CATEGORIES.has(product.category)) return null;
  if (product.brandSlug === 'canada-goose') return CANADA_GOOSE;
  return null;
}
