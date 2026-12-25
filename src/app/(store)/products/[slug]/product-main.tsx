'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CsChatWidget } from '@/components/store/cs-chat-widget';
import { preloadGallery, ProductGallery } from '@/components/store/product-gallery';
import { NaverPayButton } from '@/components/store/naver-pay-button';
import { WishButton } from '@/components/store/wish-button';
import { Button } from '@/components/ui/button';
import { add } from '@/lib/cart-store';
import { openCart } from '@/lib/cart-sheet-store';
import { buyPath } from '@/lib/checkout-buy';
import { formatKrw } from '@/lib/money';
import { brandHref, type Gender } from '@/lib/nav';
import { selectColor, useColorIndex } from '@/lib/use-color-index';
import { cn } from '@/lib/utils/cn';
import type { CatalogProduct } from '@/lib/catalog';
import type { StockCell } from '@/app/api/stock/[slug]/route';

/**
 * 상품 상세의 첫 화면 — 왼쪽 사진, 오른쪽 구매 패널.
 *
 * 색상을 고르면 사진·가격·예상 세액이 **서버를 다시 거치지 않고** 바뀐다 (`useColorIndex`).
 * 색상별 금액은 서버가 미리 계산해 `colors` 로 넘긴다 — 계산은 `src/lib` 의 순수 함수가 한다.
 *
 * 결제 경로는 둘이다 (2026-12-20 운영자 결정):
 *   - `결제하기` — 카드 결제(Stripe). 여기서 고른 색상·사이즈 그대로 상품 하나를 결제한다.
 *     Stripe 키가 없으면(`stripeEnabled` false) 버튼을 그리지 않는다.
 *   - N Pay — 이 상품의 스마트스토어 페이지를 새 탭으로 연다. 저쪽에서 옵션을 다시 고르므로
 *     여기서 고른 값은 참고용이고, 화면은 그 사실을 숨기지 않는다(`handoffNote`).
 *
 * 장바구니는 남는다. 결제는 상품 하나씩 일어나지만, 배송비가 상품마다 정해져 있어서
 * 담아 두면 총액을 미리 알 수 있다 — 담는 것과 결제하는 것을 분리한 셈이다.
 */
type PriceView = {
  priceKrw: number;
  /** 국내 정발가 대비 할인율(%). 정발가보다 비싸거나 모르면 null */
  discount: number | null;
  /** 예상 세액 문장. 금액은 언제나 `예상` 이다 (§12-8) */
  taxNote: string;
};

/** 색상의 금액. 사이즈마다 다르면 `sizes` 가 있고, 고르기 전에는 살 수 있는 최저가를 `부터` 로 보여 준다 */
export type ColorView = PriceView & { sizes?: Record<string, PriceView> };

const GENDER_LABEL: Record<string, string> = { men: "Men's", women: "Women's", kids: 'Kids' };

/** 글 안의 컨트롤(찜·상담). 버튼 모양을 주지 않는다 — 구매 버튼과 다투지 않게 */
const QUIET = 'underline underline-offset-4 hover:decoration-2';
const ERROR_SIZE = '사이즈를 선택해 주시기 바랍니다.';

const NO_WISHES: Promise<string[]> = Promise.resolve([]);

export function ProductMain({
  product,
  colors,
  shippingKrw,
  initialVisible,
  wishedKeys = NO_WISHES,
  hasSizeChart = false,
  stripeEnabled = false,
}: {
  product: CatalogProduct;
  /** 카드 결제(Stripe)를 쓸 수 있는가 — 서버가 환경변수로 판정해 넘긴다 */
  stripeEnabled?: boolean;
  /** 색상 순서대로 */
  colors: ColorView[];
  shippingKrw: number;
  /** 서버가 아는, 보여 줄 색상 번호 (`visibleColours`). 첫 번째로 연다 */
  initialVisible: number[];
  /** 상세 아래에 사이즈표(`#size-guide`)가 있으면 사이즈 옆에 바로가기를 단다 */
  hasSizeChart?: boolean;
  /** 서버가 읽는 "이미 찜한" 색상·사이즈 조합(약속). 비로그인이면 빈 배열로 풀린다 */
  wishedKeys?: Promise<string[]>;
}) {
  const router = useRouter();
  const colorIndex = useColorIndex(product.variants.length, initialVisible[0] ?? 0);
  const sizeRef = useRef<HTMLFieldSetElement>(null);
  const actsRef = useRef<HTMLDivElement>(null);
  const [barOn, setBarOn] = useState(false);

  // 구매 버튼이 화면에 없을 때만 모바일 하단 담기 바를 올린다
  useEffect(() => {
    const acts = actsRef.current;
    if (!acts) return;
    const io = new IntersectionObserver(([e]) => setBarOn(!e!.isIntersecting));
    io.observe(acts);
    return () => io.disconnect();
  }, []);

  const [size, setSize] = useState<string | null>(
    product.sizes.length === 1 ? product.sizes[0]! : null,
  );
  const [error, setError] = useState<string | null>(null);

  const color = colors[colorIndex]!;
  const picked = size === null ? undefined : color.sizes?.[size];
  const view: PriceView = picked ?? color;
  const from = color.sizes && !picked ? '부터' : '';

  /*
   * 재고는 요청 시점에 읽는다.
   *
   * 이 페이지는 정적으로 생성된다 — 사진과 문구는 자주 바뀌지 않으니 그게 맞다.
   * 하지만 재고는 6시간마다 바뀌고, 신선도 게이트를 넘긴 값으로 팔면 안 된다
   * (PROJECT.md §6). 그래서 재고만 따로 가져온다.
   *
   * `null` 은 **아직 모른다**는 뜻이다. 모를 때 팔 수 있다고 하지 않는다.
   */
  const [stock, setStock] = useState<StockCell[] | null>(null);
  /** 공식몰에서 살 수 있는 색상 (2026-12-16). 서버 값은 5분 캐시라 재고와 함께 새로 받는다 */
  const [visible, setVisible] = useState(initialVisible);
  useEffect(() => {
    let alive = true;
    fetch(`/api/stock/${product.slug}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        setStock(j.cells ?? []);
        // 빈 목록은 전 색상 품절, null 은 못 읽은 것 — 둘 다 서버가 정한 대로 둔다
        const names: string[] = j.visibleColors ?? [];
        if (names.length > 0) {
          setVisible(product.variants.flatMap((v, i) => (names.includes(v.color) ? [i] : [])));
        }
      })
      .catch(() => { if (alive) setStock([]); });
    return () => { alive = false; };
  }, [product.slug, product.variants]);

  const variant = product.variants[colorIndex] ?? product.variants[0]!;
  /** 색상 칸에 그릴 번호. 보고 있는 색은 남긴다 — 단종된 색의 주소(`?color=`)로 들어온 경우다 */
  const shown = product.variants.flatMap((_, i) => (i === colorIndex || visible.includes(i) ? [i] : []));
  const variantPricing = new Set(shown.map((i) => colors[i]!.priceKrw)).size > 1;

  /*
    구매 경로. **색상 전용 주소가 있으면 그것이 이긴다** — 스마트스토어에 색상마다 상품을
    따로 등록한 경우이고, 그러면 고객이 여기서 고른 색을 저쪽에서 다시 고르지 않아도 된다.

    없으면 상품 주소로 떨어진다. 그때는 색상까지 다시 골라야 하므로 안내 문구가 달라진다 —
    "다시 안 골라도 된다"고 써 놓고 고르게 만들면 그게 제일 나쁘다.
  */
  const mine = stock?.filter((c) => c.color === variant.color) ?? [];

  /*
   * 화면에 그릴 사이즈 — 공식몰 표기 그대로다 (운영자 결정 2026-12-14).
   *
   * 카탈로그 사이즈는 공식몰 수집 결과에서 온다(scripts/official-sizes.mjs). 예전에는 재고 기록의
   * 사이즈를 뒤에 덧붙였는데, DB 에 남은 옛 옵션(룰루레몬의 손으로 넣은 XS–XL, 화면 읽기가
   * 주워 온 `7`·`11`)까지 고객 화면에 나왔다. 재고는 판매 가능 여부만 말한다.
   */
  const sizes = product.sizes;
  /**
   * 이 색상에서 살 수 있는 사이즈. **아직 모르면 null 이다.**
   *
   * 판단은 **상품 단위**로 한다.
   *   기록이 하나도 없다 → 모른다. 게시 전이거나 한 번도 수집이 안 된 것이지 품절이
   *                       아니다. 이걸 품절로 그리면 게시 전 상품이 전부 '재입고 대기'다.
   *   기록이 있다        → 수집이 돌았다는 뜻이므로 **거기 없는 칸은 품절로 본다.**
   *                       색상 하나가 통째로 빠진 경우도 같다 — 확인되지 않은 것을
   *                       팔 수 있다고 그리는 쪽이 더 나쁘다 (PROJECT.md §6).
   */
  const sellable =
    stock === null || stock.length === 0
      ? null
      : new Set(mine.filter((c) => c.purchasable).map((c) => c.size));

  const soldOut = (s: string) => sellable !== null && !sellable.has(s);
  /** 이 색상에 팔 수 있는 사이즈가 하나도 없다 */
  const allSoldOut = sellable !== null && sizes.every(soldOut);
  /** 다 읽었는데 기록이 없다 — 게시 전이거나 아직 확인하지 못했다. 품절로 그리지 않되 고르지도 못하게 한다 */
  const unknown = stock !== null && sellable === null;
  /** 살 수 없는 것은 담지도 못한다 (운영자 지적 2026-12-25). 읽는 중에는 담을 수 있고, 장바구니가 다시 확인한다 */
  const blocked = unknown || allSoldOut || (size !== null && soldOut(size));

  const buyUrl = variant.smartstoreUrl ?? product.smartstoreUrl;
  const colorIsPicked = variant.smartstoreUrl !== null;
  const sizeIsPicked = sizes.length <= 1;

  /** 사이즈가 없으면 사이즈 칸을 화면 가운데로 데려와 거기서 알린다 */
  function needSize(): boolean {
    if (size || sizes.length === 0) return false;
    setError(ERROR_SIZE);
    sizeRef.current?.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    return true;
  }

  function addToCart() {
    if (blocked || needSize()) return;
    add(product.slug, size, variant.color, 1);
    setError(null);
    openCart({
      id: product.slug,
      size,
      color: variant.color,
      qty: 1,
      slug: product.slug,
      brand: product.brand,
      name: `${product.name} ${variant.colorKo}`,
      imageUrl: variant.cardImage,
      unitPriceKrw: view.priceKrw,
    });
  }

  /*
    카드 결제는 사이즈가 정해져야 한다 — 주문 하나가 옵션 하나다.
    재고가 확인된 칸만 누를 수 있다. 모르면(`stock === null`) 결제를 열지 않는다 (규칙 6).
  */
  const payBlocked = stock === null || blocked;
  function payNow() {
    if (needSize()) return;
    setError(null);
    router.push(buyPath(product.slug, colorIndex, size));
  }

  const gender = product.gender === 'unisex' ? null : (product.gender as Gender);
  const facts = [
    {
      label: '배송비',
      body: (
        <>
          <span data-numeric>{formatKrw(shippingKrw)}</span>, 상품별 개별 주문
        </>
      ),
    },
    { label: '도착', body: '주 3회 출고, 출고 후 영업일 7~14일', href: '/policy/shipping', link: '배송 안내' },
    { label: '관세·부가세', body: view.taxNote, href: '/guide/customs', link: '계산 방법' },
    { label: '교환·반품', body: '조건에 따라 가능합니다', href: '/policy/returns', link: '조건 보기' },
    { label: '시즌', body: '2026/FW' },
  ];

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12 lg:pr-[var(--gutter-desktop)]">
      {/* key — 색을 바꾸면 모바일에서 첫 장부터 다시 보인다 */}
      <ProductGallery
        key={colorIndex}
        images={variant.detailImages}
        alt={`${product.name} ${variant.colorKo}`}
      />

      {/* 구매 패널 — 스크롤해도 따라온다. 낮은 창에서는 패널이 화면보다 길 수 있어 안에서 넘긴다 */}
      <div className="px-[var(--gutter-mobile)] pt-5 md:px-[var(--gutter-tablet)] lg:sticky lg:top-[var(--h-header)] lg:max-h-[calc(100svh-var(--h-header))] lg:self-start lg:overflow-y-auto lg:px-1 lg:pb-8 lg:pt-9 lg:scrollbar-hide">
        <nav aria-label="위치" className="text-meta text-muted-text">
          <Link href={brandHref(product.brandSlug)} className="hover:text-ink hover:underline">
            {product.brand}
          </Link>
          {gender && (
            <>
              <span aria-hidden="true" className="mx-1.5">/</span>
              <Link href={brandHref(product.brandSlug, gender)} className="hover:text-ink hover:underline">
                {GENDER_LABEL[gender]}
              </Link>
            </>
          )}
        </nav>

        <h1 className="mt-1.5 text-[22px] font-medium leading-[1.3] text-ink lg:mt-3.5 lg:text-[28px]">
          {product.name}
        </h1>

        <p className="mt-2.5 flex flex-wrap items-baseline gap-x-2.5 text-[20px]">
          {view.discount && <span className="font-semibold text-sale">{view.discount}%</span>}
          <span data-numeric className="font-semibold text-ink">{formatKrw(view.priceKrw)}{from}</span>
          {/* 할인율을 쓰면 기준가를 함께 밝혀야 한다(표시광고법) — 취소선 정발가를 지우지 않는다 */}
          {view.discount && product.krRetailKrw && (
            <s data-numeric className="text-label text-muted-text">
              <span className="sr-only">국내 정발가 </span>
              {formatKrw(product.krRetailKrw)}
            </s>
          )}
        </p>
        {variantPricing && (
          <p className="mt-1 text-meta text-muted-text">
            선택하신 색상의 가격이며, 색상에 따라 금액이 다릅니다.
          </p>
        )}
        {color.sizes && (
          <p className="mt-1 text-meta text-muted-text">사이즈에 따라 금액이 다릅니다.</p>
        )}

        {/*
          단종·품절 색상은 뺀다 (운영자 요청 2026-12-16) — 재입고가 수집되면 다시 나온다.
          지금 보고 있는 색상은 남긴다. 번호는 카탈로그 전체 기준(`?color=i`)이다.
          자바스크립트가 없거나 새 탭으로 열 때를 위해 진짜 링크로 둔다.
        */}
        {product.variants.length > 1 && (
          <div className="mt-7">
            <p className="text-label text-ink">
              <span className="mr-2 text-muted-text">색상</span>
              <span className="font-medium">{variant.colorKo}</span>
            </p>
            <ul className="mt-2.5 flex flex-wrap gap-1.5">
              {shown.map((i) => {
                const v = product.variants[i]!;
                return (
                  <li key={v.sku}>
                    <a
                      href={`/products/${product.slug}?color=${i}`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        selectColor(i);
                      }}
                      onMouseEnter={() => preloadGallery(v.detailImages)}
                      onFocus={() => preloadGallery(v.detailImages)}
                      title={v.colorKo}
                      aria-current={i === colorIndex ? 'true' : undefined}
                      className={cn(
                        'relative isolate block h-[70px] w-14 overflow-hidden border-b-2 bg-plate transition-colors',
                        i === colorIndex ? 'border-ink' : 'border-transparent hover:border-outline-strong',
                      )}
                    >
                      <span className="sr-only">{v.colorKo}</span>
                      {/* 색 이름만으로는 무슨 색인지 모른다. 실제 상품 컷을 스와치로 쓴다. */}
                      <Image src={v.cardImage} alt="" fill sizes="56px" className="object-cover mix-blend-multiply" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <fieldset ref={sizeRef} className="mt-7">
          <legend className="flex w-full items-baseline justify-between text-label text-ink">
            <span>
              <span className="mr-2 text-muted-text">사이즈</span>
              <span className="font-medium">{size ?? '선택해 주십시오'}</span>
            </span>
            {hasSizeChart && (
              <a href="#size-guide" className={cn('py-1', QUIET)}>
                사이즈표
              </a>
            )}
          </legend>
          {/* 칸이 맞붙은 표다. 칸마다 테두리를 긋고 1px 씩 겹친다 — 빈칸에는 선이 남지 않는다 */}
          <div
            className={cn(
              'mt-2.5 grid grid-cols-4 pl-px pt-px',
              error ? '[&>*]:border-error' : '[&>*]:border-outline',
            )}
          >
            {sizes.map((s) => (
              <button
                key={s}
                type="button"
                disabled={unknown || soldOut(s)}
                onClick={() => { setSize(s); setError(null); }}
                aria-pressed={size === s}
                aria-label={soldOut(s) ? `${s} 품절` : unknown ? `${s} 재고 확인 중` : s}
                className={cn(
                  'flex h-12 items-center -ml-px -mt-px justify-center border px-1 text-product transition-colors',
                  size === s && !blocked ? 'bg-ink text-paper' : 'text-ink hover:bg-plate',
                  unknown && 'cursor-default text-[#767676] hover:bg-transparent',
                  soldOut(s) && 'cursor-default text-[#767676] line-through hover:bg-transparent',
                )}
              >
                {s}
              </button>
            ))}
          </div>
          {/*
            모를 때와 품절일 때를 다르게 적는다. 둘 다 '지금은 못 산다'지만
            고객이 할 일이 다르다 — 기다리면 되는가, 다른 사이즈를 고르면 되는가.
          */}
          <div className="min-h-7 pt-2 text-meta">
            {error ? (
              <p role="alert" className="text-error">{error}</p>
            ) : sellable === null ? (
              <p className="text-muted-text">재고를 확인하고 있습니다</p>
            ) : allSoldOut ? (
              <p className="text-muted-text">현재 품절로 재입고를 기다리고 있습니다</p>
            ) : size !== null && soldOut(size) ? (
              <p className="text-muted-text">이 색상은 {size} 사이즈가 품절입니다. 다른 사이즈를 선택해 주시기 바랍니다.</p>
            ) : null}
          </div>
        </fieldset>

        <div ref={actsRef} className="mt-2 grid grid-cols-2 gap-2">
          {/* 화면당 하나뿐인 반전 블랙 CTA (DESIGN.md §4) */}
          {stripeEnabled && (
            <Button variant="inverted" onClick={payNow} disabled={payBlocked}>
              결제하기
            </Button>
          )}

          {/* 담기는 결제 경로와 무관하다 — 담아 두고 총액을 볼 수 있다. 재고가 없거나 모르면 담지 못한다 */}
          <Button onClick={addToCart} disabled={blocked} className={stripeEnabled ? undefined : 'col-span-2'}>
            장바구니 담기
          </Button>

          {buyUrl ? (
            <div className="col-span-2">
              <NaverPayButton href={buyUrl} />
              {/*
                고른 값을 얼마나 들고 갈 수 있는지를 버튼 앞이 아니라 뒤에 적는다 —
                막는 게 아니라 알리는 것이므로 경고가 아니라 각주 위계다 (DESIGN.md §12-8).
              */}
              <p className="mt-2 text-meta text-muted-text">
                {handoffNote({ colorIsPicked, sizeIsPicked, colorKo: variant.colorKo, size })}
              </p>
            </div>
          ) : stripeEnabled ? null : (
            /* 살 수 있는 경로가 없으면 있는 척하지 않는다 (§12-8) */
            <div className="col-span-2 mt-2">
              <p className="text-product font-medium text-ink">현재 판매 준비 중인 상품입니다</p>
              <p className="mt-1 text-meta text-muted-text">
                상품 등록이 완료되는 대로 구매하실 수 있습니다. 별도 확인이 필요하신 경우{' '}
                <Link href="/support#inquiry" className="text-ink underline underline-offset-4">
                  1:1 문의
                </Link>
                를 이용해 주시기 바랍니다.
              </p>
            </div>
          )}
        </div>

        <div className="mt-2 flex flex-wrap gap-x-6 text-label text-ink">
          <WishButton
            slug={product.slug}
            color={variant.color}
            size={size}
            wishedKeys={wishedKeys}
            onNeedSize={needSize}
            className={QUIET}
          />
          <CsChatWidget
            mode="sheet"
            triggerClassName={QUIET}
            product={{
              slug: product.slug,
              brand: product.brand,
              name: product.name,
              colorKo: variant.colorKo,
              gender: product.gender,
              category: product.category,
              hasSizeChart,
            }}
          />
        </div>

        <dl className="mt-5 border-t border-outline">
          {facts.map((f) => (
            <div key={f.label} className="grid grid-cols-[88px_1fr] border-b border-outline py-3 text-label">
              <dt className="text-muted-text">{f.label}</dt>
              <dd className="text-ink">
                {f.body}
                {f.href && (
                  <Link href={f.href} className={cn('ml-2 whitespace-nowrap text-muted-text hover:text-ink', QUIET)}>
                    {f.link}
                  </Link>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {/* 모바일 하단 담기 바 — 구매 버튼이 화면 밖일 때만 */}
      <div
        data-buybar={barOn ? 'on' : 'off'}
        inert={!barOn}
        className={cn(
          'fixed inset-x-0 bottom-0 z-[var(--z-sticky)] grid grid-cols-[1fr_1.3fr] items-center gap-3 border-t border-outline bg-paper px-4 py-2',
          'transition-transform duration-[var(--motion-standard)] ease-out lg:hidden',
          barOn ? 'translate-y-0' : 'translate-y-full',
        )}
      >
        <p>
          <span data-numeric className="block text-product font-semibold text-ink">{formatKrw(view.priceKrw)}{from}</span>
          <span className="block text-meta text-muted-text">{size ? `${size} 선택됨` : '사이즈 선택 전'}</span>
        </p>
        <Button variant="inverted" onClick={addToCart} disabled={blocked}>장바구니 담기</Button>
      </div>
    </div>
  );
}

/**
 * 스마트스토어로 넘어갈 때 무엇이 들려 가고 무엇을 다시 골라야 하는지 한 문장으로 적는다.
 *
 * 네 경우가 다르고, **네 문장이 전부 사실이어야 한다.** 색상 전용 주소가 없는데
 * "바로 가요"라고 쓰면 고객은 색을 다시 고르면서 속았다고 느낀다 (DESIGN.md §12-8).
 *
 * 주소가 그 색상 페이지를 연다는 것까지만 말한다 — 옵션이 미리 선택된 채로 열리는지는
 * 스마트스토어 쪽 설정이라 우리가 보장할 수 없다.
 */
function handoffNote({
  colorIsPicked,
  sizeIsPicked,
  colorKo,
  size,
}: {
  colorIsPicked: boolean;
  sizeIsPicked: boolean;
  colorKo: string;
  size: string | null;
}): string {
  const head = '결제는 네이버 스마트스토어에서 진행됩니다.';

  if (colorIsPicked) {
    if (sizeIsPicked) return `${head} 선택하신 ${colorKo} 상품 페이지로 바로 이동합니다.`;
    return `${head} ${colorKo} 페이지로 이동하며, 사이즈만 스마트스토어에서 한 번 더 선택해 주시기 바랍니다${
      size ? ` (현재 선택: ${size})` : ''
    }.`;
  }

  const rest = sizeIsPicked ? '색상은' : '색상과 사이즈는';
  const picked = sizeIsPicked || !size ? colorKo : `${colorKo} · ${size}`;
  return `${head} ${rest} 스마트스토어에서 한 번 더 선택해 주시기 바랍니다 (현재 선택: ${picked}).`;
}
