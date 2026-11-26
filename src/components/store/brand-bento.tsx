import Image from 'next/image';
import { ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/utils/cn';

/**
 * 브랜드 벤토 그리드.
 *
 * 레퍼런스에서 가져온 것은 **비대칭 타일 배치**다. 어두운 지면·둥근 모서리·그라디언트
 * 오버레이는 가져오지 않았다 — 그건 시각 언어이고 이 브랜드의 것이 아니다 (DESIGN.md §7).
 *
 * 캡션은 사진 **위** 하단 스크림에 얹는다. §7의 "겹치지 않는다"에 대한 명시적 예외이며
 * DESIGN.md §4에 스크림 규격으로 기록돼 있다. 스크림은 장식 그라디언트가 아니라
 * 흰 글자의 대비를 확보하는 기능 장치다 — 그래서 불투명도 하한이 정해져 있다.
 *
 * **링크는 타일당 하나다.** CTA 버튼 하나만 진짜 `<a>`이고, 그 의사요소를 타일 전체로 늘려
 * 어디를 눌러도 같은 곳으로 가게 한다. 타일을 `<a>`로 감싸고 안에 버튼 링크를 또 넣으면
 * `<a>` 중첩이라 HTML이 무효가 되고 하이드레이션이 깨진다.
 */

export type BentoTile = {
  href: string;
  imageUrl: string;
  imageAlt: string;
  /** 라틴 브랜드 표기. 잡지 목차의 레지스터로 쓴다 (§3) */
  label: string;
  count?: string;
  cta: string;
  /** 큰 타일 하나가 리듬을 만든다. 나머지는 작게 */
  feature?: boolean;
};

export function BrandBento({ tiles }: { tiles: BentoTile[] }) {
  return (
    /*
     * 타일 폭은 개수와 상관없이 3열 기준(⅓)으로 둔다. 둘이면 2열로 늘리는 대신 ⅔ 폭에
     * 가운데 둔다 — 늘리면 4:5 사진이 한 화면을 넘는다 (2026-11-07 코치 타일을 뺄 때).
     */
    <div
      className={cn(
        'grid grid-cols-1 gap-12 lg:gap-10',
        tiles.length === 2 ? 'md:mx-auto md:w-2/3 md:grid-cols-2' : 'md:grid-cols-3',
      )}
    >
      {tiles.map((tile, i) => (
        <BentoCard key={tile.href} tile={tile} priority={i === 0} />
      ))}
    </div>
  );
}

function BentoCard({ tile, priority }: { tile: BentoTile; priority: boolean }) {
  return (
    <article className="group relative flex flex-col h-full">
      <div className="relative w-full overflow-hidden bg-skeleton aspect-[4/5]">
        <Image
          src={tile.imageUrl}
          alt={tile.imageAlt}
          fill
          sizes="(max-width: 768px) 100vw, 33vw"
          priority={priority}
          className="object-cover transition-transform duration-[var(--motion-standard)] ease-out group-hover:scale-[var(--scale-image-hover)]"
        />
      </div>

      <div className="flex flex-col flex-1 gap-2 mt-5 md:mt-6">
        <h3 className="font-bold text-ink text-[22px] lg:text-[26px] leading-tight">
          {tile.label}
        </h3>
        {tile.count && (
          <span className="text-[15px] text-muted-text">
            {tile.count}
          </span>
        )}
        {/* 타일 전체를 덮는 링크 처리. after 의사요소로 타일 전역 터치 확보 */}
        <ButtonLink
          href={tile.href}
          variant="ghost"
          size="md"
          chevron
          className="mt-auto self-start after:absolute after:inset-0 after:content-['']"
        >
          {tile.cta}
        </ButtonLink>
      </div>
    </article>
  );
}
