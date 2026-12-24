'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * 카드에 마우스를 올리면 나오는 두 번째 사진.
 *
 * **올렸을 때 받는다.** 투명하게 깔아 두기만 해도 브라우저는 화면 안의 사진으로 보고 전부
 * 받는다 — PC 목록이 보지도 않을 사진 스무 장을 매번 받고 있었다 (2026-12-23 실측, 사진의 절반).
 * 다 받은 뒤에 나타난다. 그전에 보이면 회색 판이 첫 사진을 덮는다.
 */
export function HoverCut({ src, sizes }: { src: string; sizes: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // 카드 전체를 덮는 링크가 마우스를 받으므로 이 상자가 아니라 카드에 건다
    const card = ref.current?.closest('article');
    if (!card) return;
    const want = () => setWanted(true);
    card.addEventListener('mouseenter', want, { once: true });
    return () => card.removeEventListener('mouseenter', want);
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        'absolute inset-0 isolate bg-plate opacity-0 transition-opacity duration-[var(--motion-cut)] ease-out',
        '[@media(hover:none)]:hidden',
        loaded && 'group-hover:opacity-100',
      )}
    >
      {wanted && (
        <Image
          src={src}
          alt=""
          fill
          sizes={sizes}
          onLoad={() => setLoaded(true)}
          className="object-cover mix-blend-multiply"
        />
      )}
    </div>
  );
}
