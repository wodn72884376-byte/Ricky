'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import {
  Box, Chart, Chat, ChevronRight, Gear, Grid, Layers,
  PanelLeft, Radar, Receipt, Tag,
} from '@/components/ui/icons';
import { RickyMark, RickyWordmark } from '@/components/ui/ricky-logo';
import { isOpen, isOpenOnServer, subscribe, toggle } from '@/lib/sidebar-store';
import { cn } from '@/lib/utils/cn';

/**
 * 관리자 사이드바 (접힘 가능).
 *
 * DESIGN.md §5는 원래 "대시보드에 사이드바를 두지 않는다"였다. 관리자 라우트가 14개로
 * 늘면서 상단 한 행에 들어가지 않아 예외로 두고 스펙을 고쳤다.
 *
 * 시각 언어는 스토어와 같다 — 그림자 없음, 반경 0/2/4, 흑백.
 * 선택 표시는 색이 아니라 **반전**이다. 컬러 좌측 보더를 쓰지 않는다.
 */

/**
 * 상세페이지 스튜디오 — 스토어 앱이 아니라 `상세이미지/` 의 정적 페이지다 (운영자 요청 2026-12-16).
 * 사장님 PC 에서 `cd ~/스마일리키/상세이미지 && python3 -m http.server 3001` 로 띄워 둔 것을 새 탭으로 연다.
 * 배포 서버에는 스튜디오가 없다 — 이 링크는 그 PC 에서만 열린다.
 */
const STUDIO_URL = 'http://localhost:3001';

type NavItem = { href: string; label: string; Icon: typeof Grid; external?: boolean };

const SECTIONS: { heading?: string; items: NavItem[] }[] = [
  { items: [{ href: '/admin', label: '대시보드', Icon: Grid }] },
  {
    heading: '카탈로그',
    items: [
      { href: '/admin/products', label: '상품', Icon: Tag },
      { href: '/admin/products/colours', label: '새 색상 후보', Icon: Tag },
      { href: '/admin/inventory', label: '재고', Icon: Layers },
      { href: '/admin/purchases', label: '매입', Icon: Receipt },
      { href: '/admin/market', label: '시세', Icon: Chart },
      { href: '/admin/market/report', label: '가격 리포트', Icon: Chart },
      { href: STUDIO_URL, label: '상세페이지 스튜디오', Icon: Box, external: true },
    ],
  },
  {
    heading: '판매',
    items: [
      { href: '/admin/orders', label: '주문', Icon: Receipt },
      { href: '/admin/shipments', label: '배송', Icon: Layers },
      { href: '/admin/inquiries', label: '문의', Icon: Chat },
    ],
  },
  {
    heading: '운영',
    items: [
      { href: '/admin/monitoring', label: '공급처 모니터링', Icon: Radar },
      { href: '/admin/monitoring/report', label: '재고 리포트', Icon: Layers },
      { href: '/admin/monitoring/combined', label: '통합 재고 현황', Icon: Layers },
      { href: '/admin/reports', label: '매출·마진', Icon: Chart },
      { href: '/admin/settings', label: '설정', Icon: Gear },
    ],
  },
];

export function AdminSidebar() {
  const pathname = usePathname();
  const state = useSyncExternalStore(subscribe, isOpen, isOpenOnServer);
  const open = state ?? true;
  const activeHref = SECTIONS.flatMap((sec) => sec.items.filter((i) => !i.external).map((i) => i.href))
    .filter((h) => pathname === h || pathname.startsWith(`${h}/`))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <nav
      aria-label="관리자 메뉴"
      className={cn(
        'sticky top-0 flex h-dvh shrink-0 flex-col border-r border-outline bg-paper',
        'transition-[width] duration-[var(--motion-standard)] ease-out',
        // 첫 화면은 접힘 여부를 아직 모른다. 펼친 내용을 좁은 폭으로 잘라 둔다
        state === null ? 'w-16 overflow-hidden lg:w-60' : open ? 'w-60' : 'w-16',
      )}
    >
      <div className={cn('flex h-14 shrink-0 items-center border-b border-outline', open ? 'px-4' : 'justify-center')}>
        <Link href="/admin" className="flex min-h-11 items-center gap-2 text-ink">
          {open ? (
            <>
              <RickyWordmark className="h-[17px] w-auto" />
              <span className="text-meta font-normal text-muted-text">운영</span>
            </>
          ) : (
            <RickyMark className="size-7" />
          )}
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto py-3">
        {SECTIONS.map((section, i) => (
          <div key={section.heading ?? i} className={cn(i > 0 && 'mt-5')}>
            {/* 접혔을 때 섹션 헤딩은 자리만 차지하므로 감춘다 */}
            {section.heading && open && (
              <p className="px-4 pb-1 text-meta font-bold uppercase tracking-wide text-muted-text">
                {section.heading}
              </p>
            )}
            <ul>
              {section.items.map(({ href, label, Icon, external }) => {
                // 가장 길게 맞는 메뉴 하나만 활성 — `/admin` 이나 `/admin/monitoring` 이
                // 하위 메뉴(`/admin/monitoring/report`)와 함께 켜지면 안 된다
                const active = activeHref === href;
                const className = cn(
                  'mx-2 flex h-11 items-center gap-3 rounded-ghost px-3',
                  'transition-colors duration-[var(--motion-quick)]',
                  open ? 'justify-start' : 'justify-center',
                  // 선택은 반전으로. 컬러 보더를 쓰지 않는다 (§6 Inverted)
                  active ? 'bg-ink text-paper' : 'text-ink hover:bg-skeleton',
                );
                const body = (
                  <>
                    <Icon />
                    {open ? (
                      <span className="text-util">
                        {label}
                        {external && <span className="sr-only"> (새 탭)</span>}
                      </span>
                    ) : (
                      <span className="sr-only">{label}</span>
                    )}
                  </>
                );
                return (
                  <li key={href}>
                    {external ? (
                      // 앱 밖의 페이지라 새 탭으로 연다 — 관리자 화면을 떠나지 않는다
                      <a href={href} target="_blank" rel="noreferrer" title={open ? undefined : label} className={className}>
                        {body}
                      </a>
                    ) : (
                      <Link href={href} aria-current={active ? 'page' : undefined} title={open ? undefined : label} className={className}>
                        {body}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={cn(
          'flex h-12 shrink-0 items-center gap-3 border-t border-outline px-4',
          'text-util text-muted-text transition-colors hover:text-ink',
          !open && 'justify-center px-0',
        )}
      >
        <PanelLeft />
        {open ? '접기' : <span className="sr-only">메뉴 펼치기</span>}
      </button>
    </nav>
  );
}

/** 스토어로 돌아가는 링크. 운영자는 자기 화면을 자주 확인한다. */
export function AdminTopBar({ email }: { email: string | null }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-outline px-4 md:px-6">
      <Link href="/" className="flex min-h-11 shrink-0 items-center gap-1.5 text-util text-ink">
        스토어 보기
        <ChevronRight size={14} />
      </Link>
      {email && <span className="min-w-0 truncate text-meta text-muted-text">{email}</span>}
    </header>
  );
}
