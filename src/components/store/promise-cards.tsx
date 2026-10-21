import Image from 'next/image';
import Link from 'next/link';
import { ChevronRight } from '@/components/ui/icons';

/**
 * 약속 카드 (100% 정품 · 주 3회 출고 · 검수 사진 · 교환·반품).
 *
 * 레퍼런스에서 가져온 것은 **카드 구조**다 — 배경 → 라벨 → 제목 → 설명 → 화살표 CTA.
 * 그라디언트와 파스텔, 필 배지는 가져오지 않았다 (DESIGN.md §7).
 *
 * 배경 자리에는 사진이 들어간다. 이 브랜드에서 신뢰는 그림이 아니라 검수 사진과
 * 영수증으로 증명한다 (PRODUCT.md 설계원칙 1). 그림보다 설득력도 강하다.
 */

export type Promise = {
  /** 라벨은 필 배지가 아니라 웨이트만으로 구분한다 (§4) */
  label: string;
  title: string;
  body: string;
  imageUrl: string;
  imageAlt: string;
  href: string;
  cta: string;
  /**
   * 그림을 어떻게 앉힐지.
   *
   * `cover`(기본) — 사진. 상자를 꽉 채우고 넘치는 부분은 잘린다.
   * `contain`     — 선화 아이콘. **자르면 안 되므로** 상자 안에 통째로 앉힌다.
   *                 흰 바탕 위 검은 선이라 배경을 칠하지 않고(§2), 호버 확대도 걸지 않는다.
   *
   * 한 섹션 안에서 둘을 섞지 않는다 — 그리드의 리듬이 깨진다 (§8 Image Behavior).
   */
  fit?: 'cover' | 'contain';
};

export function PromiseCards({ promises }: { promises: Promise[] }) {
  return (
    /*
      넓은 화면에서 네 장이 한 줄에 들어온다 (2026-09-01 운영자 요청).
      §5의 편집 그리드는 데스크톱 2열까지였지만, 이 카드들은 서로 읽는 순서가 없는
      **병렬 항목**이라 한 줄에 놓일 때 네 약속이 한 눈에 세어진다.

      4열은 `xl`(1440px)부터다. `lg`(1024px)에서 나누면 카드 폭이 220px로 떨어져
      22px 타이틀이 네 줄로 접힌다 — 1440px에서는 324px이라 두 줄에 들어온다.
    */
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2 xl:grid-cols-4">
      {promises.map((promise) => (
        <article key={promise.title} className="group flex flex-col rounded-2xl p-6 transition-all duration-500 ease-out hover:bg-black/[0.02] hover:shadow-[0_12px_40px_-12px_rgba(0,0,0,0.1)] hover:-translate-y-1.5">
          <Link href={promise.href} className="flex h-full flex-col">
            {promise.fit === 'contain' ? (
              /*
                선화 아이콘.

                **호버 확대를 걸지 않는다** (2026-09-03 운영자 요청). `overflow-hidden` 상자
                안에서 1.04배로 키우면 선 끝이 상자 밖으로 나가 잘린다 — 사진은 원래
                잘려 있어서 티가 안 나지만 선화는 가장자리가 곧 그림이다.
                §15-1의 호버 스케일은 "사진이 커서 쪽으로 기울어진다"는 규칙이고,
                여기 있는 것은 사진이 아니다.

                크기는 **고정 높이**다. 상자에 `aspect-ratio` 가 걸린 상태에서 자식에게
                퍼센트 높이를 주면 순환 참조가 된다 — 상자 높이는 비율로 정해지는데
                그 비율은 다시 내용 높이에 밀린다. 실제로 모바일에서 16:9 상자가
                350×239(=1.46)로 부풀었다. px 로 못박으면 그 고리가 끊긴다.
              */
              <div className="flex aspect-video w-full items-center justify-center bg-paper md:aspect-square">
                <Image
                  src={promise.imageUrl}
                  alt={promise.imageAlt}
                  width={900}
                  height={900}
                  sizes="(max-width: 768px) 60vw, (max-width: 1440px) 30vw, 15vw"
                  className="h-24 w-auto max-w-[70%] object-contain md:h-32"
                />
              </div>
            ) : (
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-skeleton">
                <Image
                  src={promise.imageUrl}
                  alt={promise.imageAlt}
                  fill
                  sizes="(max-width: 768px) 100vw, (max-width: 1440px) 50vw, 25vw"
                  className="object-cover transition-transform duration-[var(--motion-standard)] ease-out group-hover:scale-[var(--scale-image-hover)]"
                />
              </div>
            )}

            <div className="flex flex-1 flex-col gap-2 pt-4">
              <span className="text-meta font-bold text-muted-text">{promise.label}</span>
              <h3 className="text-editorial font-bold text-ink">{promise.title}</h3>
              <p className="text-body text-ink">{promise.body}</p>
              {/*
                `mt-auto` — 본문 길이가 카드마다 다르므로 CTA를 바닥에 붙여 한 줄 안에서
                높이를 맞춘다. 4열에서는 이게 없으면 화살표가 들쭉날쭉해진다.
              */}
              <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-cta font-bold text-ink transition-colors duration-300 group-hover:text-ink/70">
                {promise.cta}
                <span className="transition-transform duration-300 ease-out group-hover:translate-x-1.5">
                  <ChevronRight />
                </span>
              </span>
            </div>
          </Link>
        </article>
      ))}
    </div>
  );
}
