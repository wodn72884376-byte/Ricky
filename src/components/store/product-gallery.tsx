'use client';

import Image, { getImageProps } from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from '@/components/ui/icons';
import { cn } from '@/lib/utils/cn';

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
      // 개발 모드(StrictMode)는 effect 를 두 번 돌린다: showModal → close → showModal.
      // 가운데 close() 의 close 이벤트가 다시 열린 뒤에 도착해 뷰어를 바로 닫았다(2026-12-23).
      // 이벤트가 올 때 이미 다시 열려 있으면 진짜 닫힘이 아니다.
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1);
        if (e.key === 'ArrowLeft') step(-1);
      }}
      // 핀치·끌기를 브라우저 대신 뷰어가 받는다 — 안 막으면 핀치가 페이지 전체를 확대했다
      style={{ touchAction: 'none' }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-paper"
    >
      <button type="button" autoFocus onClick={onClose} className={`${control} right-4 top-4`}>
        <span className="sr-only">닫기</span>
        <span aria-hidden="true" className="relative block size-5">
          <span className="absolute inset-x-0 top-1/2 h-px rotate-45 bg-ink" />
          <span className="absolute inset-x-0 top-1/2 h-px -rotate-45 bg-ink" />
        </span>
      </button>
      <ZoomPane key={cuts[index]} src={cuts[index]!} onSwipe={step} />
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

/**
 * 뷰어 안의 사진 한 장 — 확대·이동·넘기기 (2026-12-23).
 *
 * 검수 사진과 택을 확대해 읽는 자리라(DESIGN.md §8) 손가락으로 키울 수 있어야 한다.
 *   - 누르기: 누른 자리를 중심으로 2.5배 ↔ 원래대로. (예전에는 누르면 닫혔다 — 닫기는 X · Esc)
 *   - 두 손가락: 1~4배 핀치
 *   - 확대 중 끌기: 사진 이동. 사진 밖으로는 못 나간다
 *   - 원래 크기에서 옆으로 밀기: 이전·다음 사진
 * 스프링·바운스 없이 250ms 로만 움직인다 — 증거 사진을 연출하지 않는다(§15-5).
 */
const ZOOM_TAP = 2.5;
const ZOOM_MAX = 4;
const SWIPE_PX = 50;
const TAP_PX = 8;

function ZoomPane({ src, onSwipe }: { src: string; onSwipe: (d: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [live, setLive] = useState(false); // 손가락이 닿아 있는 동안은 애니메이션 없이 따라온다
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef({ x: 0, y: 0, dist: 0, s: 1, vx: 0, vy: 0, moved: 0, multi: false });

  const clamp = (s: number, x: number, y: number) => {
    const el = box.current;
    if (!el || s <= 1) return { s: 1, x: 0, y: 0 };
    const mx = ((s - 1) * el.clientWidth) / 2;
    const my = ((s - 1) * el.clientHeight) / 2;
    return { s, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };
  const spread = () => {
    const [a, b] = [...pts.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  return (
    <div
      ref={box}
      aria-hidden="true"
      className={cn('absolute inset-0 overflow-hidden', view.s > 1 ? 'cursor-grab' : '!cursor-zoom-in')}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const st = start.current;
        if (pts.current.size === 1) Object.assign(st, { x: e.clientX, y: e.clientY, moved: 0, multi: false });
        if (pts.current.size === 2) Object.assign(st, { dist: spread(), s: view.s, multi: true });
        Object.assign(st, { vx: view.x, vy: view.y });
        setLive(true);
      }}
      onPointerMove={(e) => {
        if (!pts.current.has(e.pointerId)) return;
        pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const st = start.current;
        const dx = e.clientX - st.x;
        const dy = e.clientY - st.y;
        st.moved = Math.max(st.moved, Math.hypot(dx, dy));
        if (pts.current.size >= 2 && st.dist > 0) {
          const s = Math.max(1, Math.min(ZOOM_MAX, (st.s * spread()) / st.dist));
          setView((v) => clamp(s, v.x, v.y));
        } else if (view.s > 1) {
          setView(clamp(view.s, st.vx + dx, st.vy + dy));
        }
      }}
      onPointerUp={(e) => {
        pts.current.delete(e.pointerId);
        const st = start.current;
        if (pts.current.size > 0) {
          // 두 손가락 중 하나만 뗐다 — 남은 손가락으로 이어서 끌 수 있게 기준을 옮긴다
          const [p] = [...pts.current.values()];
          Object.assign(st, { x: p!.x, y: p!.y, vx: view.x, vy: view.y });
          return;
        }
        setLive(false);
        if (st.multi) return;
        const dx = e.clientX - st.x;
        const dy = e.clientY - st.y;
        if (st.moved < TAP_PX) {
          const el = box.current!;
          const r = el.getBoundingClientRect();
          if (view.s > 1) setView({ s: 1, x: 0, y: 0 });
          else {
            // 누른 점이 손가락 아래 그대로 있도록: t = (p − c)(1 − s)
            const px = e.clientX - (r.left + r.width / 2);
            const py = e.clientY - (r.top + r.height / 2);
            setView(clamp(ZOOM_TAP, px * (1 - ZOOM_TAP), py * (1 - ZOOM_TAP)));
          }
        } else if (view.s === 1 && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
          onSwipe(dx < 0 ? 1 : -1);
        }
      }}
      onPointerCancel={(e) => {
        pts.current.delete(e.pointerId);
        if (pts.current.size === 0) setLive(false);
      }}
    >
      <div
        className={cn('absolute inset-0', !live && 'transition-transform duration-[var(--motion-standard)] ease-out')}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
      >
        {/* 확대하면 화면 폭 기준 사진은 흐리다 — 확대한 순간부터 큰 파일로 바꿔 택·라벨 글자가 읽히게 한다 */}
        <Image src={src} alt="" fill sizes={view.s > 1 ? '300vw' : '100vw'} quality={QUALITY} draggable={false} className="select-none object-contain" />
      </div>
    </div>
  );
}
