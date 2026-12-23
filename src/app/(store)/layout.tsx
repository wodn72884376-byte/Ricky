import type { ReactNode } from 'react';
import { allProducts, brandIndex, brandMenu, categoryCounts } from '@/lib/catalog';
import { stockIndex } from '@/lib/stock-visibility.server';
import { withStock } from '@/lib/stock-visibility';
import { AnnouncementBar } from '@/components/layout/announcement-bar';
import { SiteHeader } from '@/components/layout/site-header';
import { SiteFooter } from '@/components/layout/site-footer';
import { FloatingControls } from '@/components/layout/floating-controls';
import { CartSheet } from '@/components/store/cart-sheet';
import { GoogleTagManager } from '@/components/analytics/google-tag-manager';

/**
 * 스토어 셸. 고지 바·헤더·푸터·장바구니 시트·우하단 플로팅 컨트롤은 모든 고객 대면 화면이 공유한다.
 * 관리자(`/admin`)는 자체 셸을 쓴다 — 사이드바 없이 상단 유틸리티 행 하나 (DESIGN.md §5).
 *
 * 메뉴 내용은 **여기 서버에서** 만든다. 카탈로그 전체를 클라이언트 번들에 실어 보내지 않기
 * 위함이고, 실제로 상품이 있는 것만 남기기 위함이다. Brands 의 숫자는 공식몰 재고로 거른
 * 수라 목록 화면의 개수와 같다 (5분 캐시).
 */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const menus = { men: brandMenu('men'), women: brandMenu('women'), kids: brandMenu('kids') };
  const stocked = withStock(allProducts(), await stockIndex());
  const brandsMenu = { brands: brandIndex(stocked), categories: categoryCounts(stocked) };

  return (
    <>
      <AnnouncementBar />
      <SiteHeader menus={menus} brandsMenu={brandsMenu} />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <FloatingControls />
      <CartSheet />
      <GoogleTagManager />
    </>
  );
}
