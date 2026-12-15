import Image from 'next/image';
import { DETAIL_PAGES } from '@/lib/detail-pages.generated';

/**
 * 상세페이지 이미지 — 스마트스토어용 상세 스튜디오에서 실제 모델 착용 컷으로 만든 것.
 *
 * `상세이미지/scripts/export.py --web` 이 가격·배송·관세·FAQ·교환 섹션을 빼고 860px webp 로
 * 잘라 둔다. 가격은 구매 패널이 실시간으로 보여 주므로 이미지에 굳혀 두지 않는다.
 * 위 갤러리는 공식 사진 그대로다 — 이 섹션이 우리 착용 컷을 싣는다.
 *
 * 컷 사이에 간격을 두지 않는다. 한 장의 긴 페이지를 높이 제한 때문에 나눈 것이다.
 */
export function ProductDetailPage({ slug, name }: { slug: string; name: string }) {
  const images = DETAIL_PAGES[slug];
  if (!images?.length) return null;
  return (
    <section className="mt-20 border-t border-outline pt-10">
      <h2 className="sr-only">상품 상세</h2>
      <div className="mx-auto max-w-[860px]">
        {images.map((img, i) => (
          <Image
            key={img.src}
            src={img.src}
            width={img.w}
            height={img.h}
            alt={i === 0 ? `${name} 상세` : ''}
            sizes="(min-width: 900px) 860px, 100vw"
            className="block h-auto w-full"
            unoptimized
          />
        ))}
      </div>
    </section>
  );
}
