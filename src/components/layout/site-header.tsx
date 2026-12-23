'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { useHiddenHeader } from '@/lib/use-hidden-header';
import { Container } from './container';
import { Bag, ChevronDown, Search } from '@/components/ui/icons';
import { RickyWordmark } from '@/components/ui/ricky-logo';
import { Sheet } from '@/components/ui/sheet';
import { AccountMenu } from './account-menu';
import { MegaMenu, type BrandsMenu, type GenderMenus } from './mega-menu';
import { SearchBar } from './search-bar';
import { LanguageSwitch } from './language-switch';
import { PRIMARY_NAV, brandHref } from '@/lib/nav';
import { getLines, getLinesOnServer, subscribe } from '@/lib/cart-store';
import { openCart } from '@/lib/cart-sheet-store';
import { cn } from '@/lib/utils/cn';

/**
 * 글로벌 헤더 — **한 줄**이다 (DESIGN.md §4 Navigation, 2026-12-23).
 *
 * 워드마크 · 메뉴 · 검색 · 아이콘. 브랜드는 `Brands` 패널과 홈의 브랜드 목록에 있다.
 * 내리면 숨고 올리면 돌아온다 — 사진을 보는 동안 지면을 차지하지 않는다.
 *
 * 높이(68 / 56px + 보더)는 `globals.css` 의 `--h-chrome-*` · `--h-header` 와 묶여 있다.
 */
export function SiteHeader({ menus, brandsMenu }: { menus: GenderMenus; brandsMenu: BrandsMenu }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);
  // 메뉴·계정·언어 패널이 펼쳐져 있으면 숨기지 않는다
  const isBusy = useCallback(() => !!ref.current?.querySelector('[aria-expanded="true"]'), []);
  const [hidden, setHidden] = useHiddenHeader(isBusy);

  return (
    <header
      ref={ref}
      // 숨은 헤더에 키보드 포커스가 들어오면 다시 보여 준다
      onFocusCapture={() => setHidden(false)}
      className={cn(
        'sticky top-0 z-[var(--z-sticky)] border-b border-outline bg-paper',
        'transition-transform duration-[var(--motion-standard)] ease-out',
        hidden && '-translate-y-full',
      )}
    >
      <Container className="hidden h-[68px] items-center gap-10 lg:flex">
        <Link href="/" className="flex min-h-11 shrink-0 items-center text-ink">
          <RickyWordmark className="h-[19px] w-auto" />
        </Link>
        <div className="flex-1">
          <MegaMenu
            activeKey={pathname.startsWith('/best') ? 'best' : undefined}
            menus={menus}
            brandsMenu={brandsMenu}
          />
        </div>
        <SearchBar className="shrink-0" />
        <div className="-ml-6 -mr-2.5 flex items-center">
          <LanguageSwitch current="ko" />
          <AccountMenu iconsOnly />
          <CartButton />
        </div>
      </Container>

      <Container className="relative flex h-14 items-center justify-between lg:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-haspopup="dialog"
          className="-ml-3 flex size-11 items-center justify-center"
        >
          <span className="sr-only">메뉴 열기</span>
          <span aria-hidden="true" className="flex w-[18px] flex-col gap-[7px]">
            <span className="h-[1.5px] bg-ink" />
            <span className="h-[1.5px] bg-ink" />
          </span>
        </button>
        <Link
          href="/"
          className="absolute left-1/2 flex min-h-11 -translate-x-1/2 items-center text-ink"
        >
          <RickyWordmark className="h-4 w-auto" />
        </Link>
        <div className="-mr-2.5 flex items-center">
          <Link href="/search" className="flex size-11 items-center justify-center text-ink">
            <Search />
            <span className="sr-only">검색</span>
          </Link>
          <AccountMenu iconsOnly />
          <CartButton />
        </div>
      </Container>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} side="left" title="메뉴">
        <MobileMenu menus={menus} brandsMenu={brandsMenu} onNavigate={() => setMenuOpen(false)} />
      </Sheet>
    </header>
  );
}

/**
 * 장바구니. 누르면 오른쪽 시트가 열린다 — 담은 것을 확인하려고 보던 상품을 떠나지 않게.
 * 개수 저장소가 localStorage라 **서버에서는 0이다.** 헤더 전체가 아니라 이 버튼만 구독한다.
 */
function CartButton() {
  const lines = useSyncExternalStore(subscribe, getLines, getLinesOnServer);
  const n = lines.reduce((s, l) => s + l.qty, 0);
  return (
    <button
      type="button"
      onClick={() => openCart()}
      aria-haspopup="dialog"
      className="relative flex size-11 items-center justify-center text-ink"
    >
      <Bag />
      <span className="sr-only">장바구니</span>
      {n > 0 && (
        <span
          data-numeric
          className="absolute right-1 top-1.5 min-w-4 rounded-full bg-ink px-1 text-center
                     text-[10px] font-semibold leading-4 text-paper"
        >
          {n}
        </span>
      )}
    </button>
  );
}

/** 모바일 메뉴. 데스크톱과 같은 항목이다 — 화면이 좁다고 줄이지 않는다 (§4) */
function MobileMenu({
  menus,
  brandsMenu,
  onNavigate,
}: {
  menus: GenderMenus;
  brandsMenu: BrandsMenu;
  onNavigate: () => void;
}) {
  const row = 'flex h-[var(--size-tap-nav)] w-full items-center justify-between text-[22px] font-medium text-ink';
  const sub = 'flex min-h-11 items-center text-body text-ink';

  return (
    <nav aria-label="전체 메뉴" className="-mr-4 flex-1 overflow-y-auto pr-4">
      {PRIMARY_NAV.map((entry) =>
        entry.menu === null ? (
          <Link key={entry.key} href={entry.href} onClick={onNavigate} className={row}>
            {entry.label}
          </Link>
        ) : (
          // 하나를 펴면 나머지는 접힌다 (같은 name)
          <details key={entry.key} name="mobile-menu" className="group">
            <summary className={cn(row, 'cursor-pointer list-none [&::-webkit-details-marker]:hidden')}>
              {entry.label}
              <ChevronDown className="transition-transform duration-[var(--motion-quick)] group-open:rotate-180" />
            </summary>
            <ul className="pb-4">
              {entry.menu === 'gender' ? (
                <>
                  <li>
                    <Link href={entry.href} onClick={onNavigate} className={sub}>
                      전체 보기
                    </Link>
                  </li>
                  {menus[entry.gender].map((b) => (
                    <li key={b.slug}>
                      <Link href={brandHref(b.slug, entry.gender)} onClick={onNavigate} className={sub}>
                        {b.label}
                      </Link>
                    </li>
                  ))}
                </>
              ) : (
                brandsMenu.brands.map((b) => (
                  <li key={b.slug}>
                    <Link href={brandHref(b.slug)} onClick={onNavigate} className={cn(sub, 'justify-between')}>
                      {b.label}
                      <span data-numeric className="text-meta text-muted-text">{b.count}</span>
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </details>
        ),
      )}

      <ul className="mt-4 border-t border-outline pt-3">
        {[
          { label: '내 정보', href: '/account' },
          { label: '주문 내역', href: '/account/orders' },
          { label: '1:1 문의', href: '/support' },
        ].map((item) => (
          <li key={item.href}>
            <Link href={item.href} onClick={onNavigate} className={sub}>
              {item.label}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/ja" lang="ja" hrefLang="ja" onClick={onNavigate} className={sub}>
            日本語
          </Link>
        </li>
      </ul>
    </nav>
  );
}
