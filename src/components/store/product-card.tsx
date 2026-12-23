import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils/cn';
import { PriceBlock } from './price-block';

/**
 * 카탈로그의 기본 단위. 세로 리듬은 사진 → 브랜드 → 상품명 → 가격 → 컬러칩이다 (DESIGN.md §12-2).
 *
 * 관세 각주는 목록에서 뺐다(2026-08-28 운영자 요청) — 세액은 상세·장바구니·결제에서 보여준다.
 *
 * **마우스를 올리면 두 번째 사진으로 바뀐다.** 확대하지 않고, 화살표도 두지 않는다 (2026-12-23).
 * 목록에서 알고 싶은 것은 "다른 각도는 어떤가" 하나이고, 나머지 컷은 상세에 있다.
 * 전부 CSS 라 상태가 없다 — 카드 수십 장이 자바스크립트를 들고 있지 않는다.
 *
 * 사진은 `plate` 위에 곱하기로 얹는다. 브랜드마다 흰색·회색으로 다른 배경이 같은 회색 판에
 * 놓인 것처럼 이어진다.
 *
 * **링크는 카드당 하나다.** 상품명이 진짜 `<a>`이고 그 의사요소가 카드 전체를 덮는다.
 */

export type ProductCardAvailability =
  /** 판매 중 */
  | 'available'
  /** 공급처 재고가 신선도 임계를 넘겼다. 상품은 여전히 존재한다 (§14) */
  | 'checking'
  /** 공급처 out_of_stock */
  | 'sold_out';

/** 카드에 다는 컬러칩. `hex`가 null이면 색을 지어내지 않고 칩을 그리지 않는다 */
export type ColorChip = { label: string; hex: string | null };

export type ProductCardProps = {
  /**
   * 목록에서 React key로 쓴다. 카드 자체는 이 값을 쓰지 않는다 —
   * 찜 버튼이 사라지면서 카드 안에서 식별자가 필요한 곳이 없어졌다 (2026-08-28).
   */
  id?: string;
  href: string;
  imageUrl: string;
  /** 마우스를 올리면 나오는 두 번째 사진 */
  hoverUrl?: string;
  /** 사진이 무엇인지 설명한다. "상품 이미지" 같은 껍데기 문구를 쓰지 않는다 */
  imageAlt: string;
  brand: string;
  name: string;
  priceKrw: number;
  compareAtKrw?: number;
  /** 이 상품에 있는 색상들. 상품명 아래 동그란 칩으로 놓는다 */
  colors?: ColorChip[];
  availability?: ProductCardAvailability;
  /** 최근 30일 안에 등록한 상품 (src/lib/new-products.ts) */
  isNew?: boolean;
  /** 목록 첫 화면의 카드에만 true. LCP 이미지를 미루지 않는다 */
  priority?: boolean;
  /** 우리 착용 컷. 있어도 `useModelShot` 일 때만 쓴다 — 어느 칸에 놓을지는 그리드가 정한다 */
  modelShot?: { src: string; alt: string; hoverUrl: string };
  useModelShot?: boolean;
  /** 그리드 첫 상품을 2×2 로 크게 놓는다 (홈) */
  lead?: boolean;
  className?: string;
};

const STATUS_CAPTION: Record<Exclude<ProductCardAvailability, 'available'>, string> = {
  checking: '재고를 확인하고 있습니다',
  sold_out: '현재 품절로 재입고를 기다리고 있습니다',
};

const SIZES = '(max-width: 768px) 50vw, (max-width: 1024px) 33vw, (max-width: 1536px) 25vw, 20vw';
const LEAD_SIZES = '(max-width: 768px) 100vw, (max-width: 1024px) 66vw, 50vw';

export function ProductCard({
  href,
  imageUrl,
  hoverUrl,
  imageAlt,
  modelShot,
  useModelShot = false,
  lead = false,
  brand,
  name,
  priceKrw,
  compareAtKrw,
  isNew = false,
  colors,
  availability = 'available',
  priority = false,
  className,
}: ProductCardProps) {
  const dimmed = availability === 'sold_out';
  const cut = useModelShot && modelShot ? modelShot : { src: imageUrl, alt: imageAlt, hoverUrl };

  return (
    <article
      className={cn('group relative', lead && 'col-span-2 flex flex-col md:row-span-2', className)}
    >
      {/*
        4:5 세로. 비율을 고정해야 열 수가 바뀌어도 그리드 리듬이 유지된다 (§5).
        큰 칸(lead)은 옆 두 줄의 높이를 채운다.
        품절이어도 이미지를 흐리거나 회색조로 만들지 않는다 — 상품은 여전히 존재한다 (§14).
      */}
      <div
        className={cn(
          'relative overflow-hidden bg-plate',
          lead ? 'aspect-[4/5] md:aspect-auto md:flex-1' : 'aspect-[4/5]',
        )}
      >
        <Cut src={cut.src} alt={cut.alt} lead={lead} priority={priority} />
        {cut.hoverUrl && (
          <Cut
            src={cut.hoverUrl}
            alt=""
            lead={lead}
            className="opacity-0 transition-opacity duration-[var(--motion-cut)] ease-out group-hover:opacity-100 [@media(hover:none)]:hidden"
          />
        )}
      </div>

      <div className="mt-3 flex flex-col gap-1.5">
        <div className="flex flex-col gap-0.5">
          {/*
            NEW 는 색이 아니라 굵기로만 말한다 — 세일 레드는 할인율 전용이다 (DESIGN.md §4 Sale Pill).
            사진 위에 얹지 않고 브랜드 줄 앞에 둔다. 스크린리더에는 '신상품'으로 읽힌다.
          */}
          <span className="flex items-center gap-2 text-meta text-muted-text">
            {isNew && (
              <span className="font-semibold text-ink">
                <span aria-hidden="true">NEW</span>
                <span className="sr-only">신상품</span>
              </span>
            )}
            {brand}
          </span>
          <h3 className={cn('text-product font-normal', dimmed ? 'text-muted-text' : 'text-ink')}>
            {/* 카드 전체를 덮는 유일한 링크 */}
            <Link
              href={href}
              className="after:absolute after:inset-0 after:content-[''] group-hover:underline"
            >
              {name}
            </Link>
          </h3>
        </div>

        <PriceBlock priceKrw={priceKrw} compareAtKrw={compareAtKrw} dimmed={dimmed} />

        {colors && colors.length > 0 && <ColorChips colors={colors} />}

        {availability !== 'available' && (
          <p className="text-meta text-muted-text">{STATUS_CAPTION[availability]}</p>
        )}
      </div>
    </article>
  );
}

/** 사진 한 장. 자기 판(`plate`)을 들고 있어야 두 번째 사진이 첫 사진을 완전히 가린다 */
function Cut({
  src,
  alt,
  lead,
  priority = false,
  className,
}: {
  src: string;
  alt: string;
  lead: boolean;
  priority?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('absolute inset-0 isolate bg-plate', className)}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes={lead ? LEAD_SIZES : SIZES}
        priority={priority}
        className="object-cover mix-blend-multiply"
      />
    </div>
  );
}

/**
 * 컬러칩. 색상 개수를 알리는 장치이지 색을 고르는 컨트롤이 아니다 —
 * 카드의 유일한 링크는 상품명이므로 여기에 두 번째 링크를 만들지 않는다.
 *
 * 아웃라인은 밝은 회색(`--color-outline`)이다. 흰색 칩이 지면에 묻히지 않게 하는 것이
 * 유일한 목적이므로 굵게 하거나 색을 넣지 않는다.
 */
function ColorChips({ colors }: { colors: ColorChip[] }) {
  const drawn = colors.filter((c) => c.hex !== null);
  if (drawn.length === 0) return null;

  // 여섯 개를 넘으면 줄이 접혀 카드 높이가 흔들린다. 나머지는 숫자로 알린다.
  const shown = drawn.slice(0, 6);
  const rest = drawn.length - shown.length;

  return (
    <ul className="flex items-center gap-1.5">
      {shown.map((c) => (
        <li key={c.label}>
          <span
            className="block size-3.5 rounded-full border border-outline"
            style={{ backgroundColor: c.hex! }}
            /* 칩 색은 근사값이다. 정확한 이름을 항상 함께 준다 */
            title={c.label}
          />
          <span className="sr-only">{c.label}</span>
        </li>
      ))}
      {rest > 0 && (
        <li data-numeric className="text-meta text-muted-text">
          +{rest}
        </li>
      )}
    </ul>
  );
}

/**
 * 스켈레톤은 최종 지오메트리를 그대로 따른다. 시머 금지 — 사진과 경쟁한다 (§14).
 * 가격 자리에는 블록을 두지 않고 `--`로 렌더한다.
 */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="aspect-[4/5] animate-skeleton bg-skeleton" />
      <div className="mt-3 flex flex-col gap-2">
        <div className="h-4 w-16 animate-skeleton bg-skeleton" />
        <div className="h-4 w-3/4 animate-skeleton bg-skeleton" />
        <span data-numeric className="text-meta font-semibold text-muted-text">
          --
        </span>
      </div>
    </div>
  );
}
