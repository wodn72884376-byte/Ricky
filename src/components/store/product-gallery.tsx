'use client';

import Image, { getImageProps } from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from '@/components/ui/icons';

/**
 * 상품 사진 (DESIGN.md §8 Image Behavior, 2026-12-23).
 *
 * 넓은 화면은 두 줄로 크게 세워 두고 전부 보인다 — 구매 패널이 옆에서 따라온다.
 * 좁은 화면은 한 장씩 옆으로 넘기고 몇 번째인지 숫자로 알린다.
 *
 * 누르면 전체 화면에서 원본 비율로 본다. 마우스를 올렸을 때 확대하지 않는다 — 옆 사진을
 * 보러 지나가는 동안에도 사진이 부풀었다.
 */

// 원본이 이미 q80 webp 다. 기본 75 로 다시 굽으면 옷감 그라데이션에 띠가 생긴다
const QUALITY = 90;
const SIZES = '(max-width: 1023px) 100vw, (min-width: 1800px) 26vw, 36vw';

const unique = (images: string[]) => [...new Set(images)];

/** 색상에 마우스를 올렸을 때 첫 두 장을 미리 받는다. 갤러리와 같은 파일이 골라지도록 설정을 공유한다 */
export function preloadGallery(images: string[]) {
  for (const src of unique(images).slice(0, 2)) {
    const { props } = getImageProps({ src, alt: '', fill: true, sizes: SIZES, quality: QUALITY });
    const img = new window.Image();
    img.sizes = props.sizes ?? '';
    img.srcset = props.srcSet ?? '';
    img.src = props.src;
  }
}

export function ProductGallery({ images, alt }: { images: string[]; alt: string }) {
  const cuts = unique(images); // 카탈로그가 같은 뷰를 두 파일로 받은 적이 있다
  const track = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);

  if (cuts.length === 0) return <div className="aspect-[4/5] w-full bg-plate" />;

  return (
    <div className="relative">
      <ul
        ref={track}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="scrollbar-hide flex snap-x snap-mandatory overflow-x-auto lg:grid lg:grid-cols-2 lg:gap-1
                   lg:overflow-visible min-[1800px]:grid-cols-3"
      >
        {cuts.map((src, i) => (
          <li key={src} className="w-full shrink-0 snap-start">
            <button
              type="button"
              onClick={() => setZoom(i)}
              aria-label={`사진 ${i + 1} 크게 보기`}
              className="relative isolate block aspect-[4/5] w-full !cursor-zoom-in overflow-hidden bg-plate active:!transform-none lg:aspect-[3/4]"
            >
              <Image
                src={src}
                alt={i === 0 ? alt : `${alt} 컷 ${i + 1}`}
                fill
                sizes={SIZES}
                quality={QUALITY}
                priority={i < 2}
                className="object-cover mix-blend-multiply"
              />
            </button>
          </li>
        ))}
      </ul>

      {cuts.length > 1 && (
        <span
          data-numeric
          aria-hidden="true"
          className="absolute bottom-3 right-3 rounded-inverted bg-paper px-2.5 py-1 text-meta text-ink lg:hidden"
        >
          {Math.min(at, cuts.length - 1) + 1} / {cuts.length}
        </span>
      )}

      {zoom !== null && (
        <Viewer cuts={cuts} alt={alt} index={zoom} onMove={setZoom} onClose={() => setZoom(null)} />
      )}
    </div>
  );
}

/** 전체 화면 사진. 네이티브 `<dialog>` 라 Esc·포커스를 브라우저가 챙긴다 */
function Viewer({
  cuts,
  alt,
  index,
  onMove,
  onClose,
}: {
  cuts: string[];
  alt: string;
  index: number;
  onMove: (i: number) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const step = (d: number) => onMove((index + d + cuts.length) % cuts.length);
  const control = 'absolute z-[var(--z-raised)] flex size-11 items-center justify-center bg-paper text-ink';

  return (
    <dialog
      ref={ref}
      aria-label="상품 사진"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1);
        if (e.key === 'ArrowLeft') step(-1);
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-paper"
    >
      <button type="button" autoFocus onClick={onClose} className={`${control} right-4 top-4`}>
        <span className="sr-only">닫기</span>
        <span aria-hidden="true" className="relative block size-5">
          <span className="absolute inset-x-0 top-1/2 h-px rotate-45 bg-ink" />
          <span className="absolute inset-x-0 top-1/2 h-px -rotate-45 bg-ink" />
        </span>
      </button>
      <button type="button" onClick={onClose} tabIndex={-1} aria-hidden="true" className="absolute inset-0 !cursor-zoom-out active:!transform-none">
        <Image
          key={cuts[index]}
          src={cuts[index]!}
          alt=""
          fill
          sizes="100vw"
          quality={QUALITY}
          className="object-contain"
        />
      </button>
      <p className="sr-only" aria-live="polite">{`${alt} 사진 ${index + 1} / ${cuts.length}`}</p>
      {cuts.length > 1 && (
        <>
          <button type="button" onClick={() => step(-1)} className={`${control} left-4 top-1/2 -mt-5`}>
            <span className="sr-only">이전 사진</span>
            <ChevronRight className="rotate-180" />
          </button>
          <button type="button" onClick={() => step(1)} className={`${control} right-4 top-1/2 -mt-5`}>
            <span className="sr-only">다음 사진</span>
            <ChevronRight />
          </button>
        </>
      )}
    </dialog>
  );
}
