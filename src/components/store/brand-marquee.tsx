import Image from 'next/image';
import Link from 'next/link';
import { BRAND_LOGOS } from '@/lib/brand-logos';
import { brandHref } from '@/lib/nav';

/**
 * 홈 히어로 아래 브랜드 로고 마퀴.
 *
 * **전부 검정 한 톤이다** (운영자 결정 2026-10-06). 각 사 컬러 로고를 그대로 두면
 * 흑백 지면에 색이 여덟 개 생긴다 (DESIGN.md §2). 원본과 출처는
 * `public/images/brands/README.md`.
 *
 * 로고 목록과 로고별 시각 높이는 `lib/brand-logos.ts` 에 있다 (브랜드 페이지 히어로와 공유).
 *
 * JS 없이 CSS 애니메이션으로 돈다. 같은 줄을 두 번 이어 붙이고 -50% 만큼 흘려서
 * 이음매 없이 반복한다. 두 번째 줄은 스크린리더에 다시 읽히지 않게 `aria-hidden`.
 * `prefers-reduced-motion` 이면 멈추고 첫 줄만 가로 스크롤로 보인다 (globals.css).
 */
function Track({ hidden }: { hidden?: boolean }) {
  return (
    <ul
      aria-hidden={hidden || undefined}
      className="brand-marquee__track flex shrink-0 items-center gap-16 pr-16 md:gap-24 md:pr-24"
    >
      {BRAND_LOGOS.map((logo) => (
        <li key={logo.slug} className="shrink-0">
          <Link
            href={brandHref(logo.slug)}
            tabIndex={hidden ? -1 : undefined}
            className="flex h-[var(--size-tap-min)] items-center opacity-80 transition-opacity duration-[var(--motion-quick)] hover:opacity-100"
          >
            <Image
              src={logo.src}
              alt={hidden ? '' : logo.name}
              width={logo.width}
              height={logo.height}
              unoptimized
              style={{ '--logo-h': `${logo.h}px` } as React.CSSProperties}
              className="h-[calc(var(--logo-h)*0.8)] w-auto md:h-[var(--logo-h)]"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function BrandMarquee() {
  return (
    <section aria-label="취급 브랜드" className="brand-marquee overflow-hidden border-b border-outline py-6 md:py-8">
      <div className="brand-marquee__rail flex w-max">
        <Track />
        <Track hidden />
      </div>
    </section>
  );
}
