'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Container } from './container';
import { PRIMARY_NAV, brandHref, type Gender } from '@/lib/nav';
import type { BrandEntry, CategoryCount, MenuBrand } from '@/lib/catalog';
import { cn } from '@/lib/utils/cn';

/**
 * 헤더 메뉴 + 펼침 패널 (docs/IA.md §2).
 *
 * 성별 패널은 `코치 가방` 까지 한 번에 닿게 하고, Brands 패널은 어떤 브랜드가 몇 점 있는지 보여 준다.
 *
 * **패널 내용은 서버가 카탈로그를 보고 만든다.** 상품이 없는 브랜드·카테고리를 띄우면
 * 눌렀을 때 빈 목록이 나온다 (DESIGN.md §12-8).
 *
 * 패널은 그림자 없이 하단 1px 보더로만 지면과 분리한다 (DESIGN.md §6).
 */
export type GenderMenus = Record<Gender, MenuBrand[]>;
export type BrandsMenu = { brands: BrandEntry[]; categories: CategoryCount[] };

/** 메뉴 밖으로 나간 뒤 패널을 닫기까지의 유예. 항목 사이를 비스듬히 지날 때 닫히지 않게 한다 */
const CLOSE_GRACE_MS = 200;

export function MegaMenu({
  activeKey,
  menus,
  brandsMenu,
}: {
  activeKey?: string;
  menus: GenderMenus;
  brandsMenu: BrandsMenu;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelId = useId();

  // Esc로 닫고, 바깥을 누르면 닫는다.
  useEffect(() => {
    if (!openKey) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpenKey(null);
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpenKey(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [openKey]);

  function open(key: string) {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpenKey(key);
  }
  function closeSoon() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpenKey(null), CLOSE_GRACE_MS);
  }
  const close = () => setOpenKey(null);

  const entry = PRIMARY_NAV.find((n) => n.key === openKey);

  return (
    <div
      ref={wrapRef}
      onMouseLeave={closeSoon}
      onBlur={(e) => {
        // 키보드로 메뉴를 벗어나면 닫는다
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <nav aria-label="카테고리" className="flex items-center gap-7">
        {PRIMARY_NAV.map((item) => {
          const isOpen = openKey === item.key;
          /*
            트리거는 **링크다.** 버튼으로 두고 클릭에 토글을 걸면, 마우스 사용자는
            호버로 이미 열린 패널을 클릭으로 닫게 된다 — 눌러도 아무 일이 없어 보인다.
            여기서 클릭은 목록으로 가는 동작이고, 패널은 호버·포커스로 연다.
            (이 줄은 lg 이상에서만 보인다. 터치 환경은 왼쪽 시트를 쓴다.)
          */
          return (
            <Link
              key={item.key}
              href={item.href}
              onMouseEnter={() => (item.menu ? open(item.key) : closeSoon())}
              onFocus={() => (item.menu ? open(item.key) : close())}
              onClick={close}
              aria-current={activeKey === item.key ? 'page' : undefined}
              aria-expanded={item.menu ? isOpen : undefined}
              aria-haspopup={item.menu ? 'true' : undefined}
              aria-controls={isOpen && item.menu ? panelId : undefined}
              className="group flex h-[68px] items-center text-body font-medium text-ink"
            >
              {/* 호버는 밑줄로 알린다. 굵기나 크기를 바꾸면 옆 글자가 밀리거나 튄다 */}
              <span
                className={cn(
                  'bg-[linear-gradient(currentColor,currentColor)] bg-[position:0_100%] bg-no-repeat py-1',
                  'transition-[background-size] duration-[var(--motion-cut)] ease-out group-hover:bg-[length:100%_1px]',
                  isOpen || activeKey === item.key ? 'bg-[length:100%_1px]' : 'bg-[length:0_1px]',
                )}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>

      {entry?.menu && (
        <div
          /* 메뉴를 옮기면 새로 만들어 등장 모션이 다시 돈다 — 내용만 갈리면 바뀐 줄 모른다 */
          key={entry.key}
          id={panelId}
          onMouseEnter={() => open(entry.key)}
          aria-label={`${entry.label} 메뉴`}
          role="group"
          className="absolute inset-x-0 top-full z-[var(--z-dropdown)] max-h-[calc(100svh-var(--h-header))] animate-panel-in overflow-y-auto border-b border-outline bg-paper"
        >
          <Container className="pb-12 pt-8">
            {entry.menu === 'gender' ? (
              <GenderPanel gender={entry.gender} brands={menus[entry.gender]} onNavigate={close} />
            ) : (
              <BrandsPanel {...brandsMenu} onNavigate={close} />
            )}
          </Container>
        </div>
      )}
    </div>
  );
}

function GenderPanel({ gender, brands, onNavigate }: { gender: Gender; brands: MenuBrand[]; onNavigate: () => void }) {
  return (
    <div className="grid grid-cols-4 gap-x-8 gap-y-8">
      {brands.map((brand) => (
        <div key={brand.slug}>
          <Link
            href={brandHref(brand.slug, gender)}
            onClick={onNavigate}
            className="flex min-h-11 w-max items-center text-subhead text-ink hover:underline"
          >
            {brand.label}
          </Link>
          <ul className="flex flex-wrap gap-x-5">
            {/* `전체` 는 브랜드 이름이 이미 그 링크다 */}
            {brand.categories.filter((c) => c.value !== null).map((cat) => (
              <li key={cat.label}>
                <Link
                  href={brandHref(brand.slug, gender, cat.value)}
                  onClick={onNavigate}
                  className="flex min-h-11 items-center text-product text-muted-text hover:text-ink hover:underline"
                >
                  {cat.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function BrandsPanel({ brands, categories, onNavigate }: BrandsMenu & { onNavigate: () => void }) {
  const [shown, setShown] = useState(brands[0]);

  return (
    <div className="grid grid-cols-[2fr_1fr_320px] gap-8">
      <div>
        <h2 className="text-meta text-muted-text">브랜드</h2>
        <ul className="mt-2 grid grid-flow-col grid-cols-2 grid-rows-[repeat(5,auto)] gap-x-8">
          {brands.map((b) => (
            <li key={b.slug}>
              <Link
                href={brandHref(b.slug)}
                onClick={onNavigate}
                onMouseEnter={() => setShown(b)}
                onFocus={() => setShown(b)}
                className="flex min-h-11 w-max items-center gap-2 text-subhead text-ink hover:underline"
              >
                {b.label}
                <Count n={b.count} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h2 className="text-meta text-muted-text">종류</h2>
        <ul className="mt-2">
          {categories.map((c) => (
            <li key={c.value}>
              <Link
                href={`/shop?category=${c.value}`}
                onClick={onNavigate}
                className="flex min-h-11 w-max items-center gap-2 text-product text-ink hover:underline"
              >
                {c.label}
                <Count n={c.count} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {shown && (
        <div className="relative isolate aspect-[4/3] self-start overflow-hidden bg-plate">
          <Image
            key={shown.slug}
            src={shown.imageUrl}
            alt=""
            fill
            sizes="320px"
            className="animate-panel-in object-cover object-[50%_20%] mix-blend-multiply"
          />
        </div>
      )}
    </div>
  );
}

function Count({ n }: { n: number }) {
  return (
    <span data-numeric className="text-meta text-muted-text">
      {n}
      <span className="sr-only">개</span>
    </span>
  );
}
