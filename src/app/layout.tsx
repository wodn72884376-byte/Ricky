import type { Metadata } from 'next';
import { siteUrl } from '@/lib/site';
import './globals.css';

/**
 * 루트 메타데이터.
 *
 * `metadataBase`가 있어야 OG·트위터 카드의 상대 경로가 절대 URL로 바뀐다.
 * 없으면 빌드 경고가 나고 공유 카드의 이미지가 깨진다.
 *
 * 각 화면은 `title.template`에 얹힌다 — 페이지가 `관세 안내`만 주면
 * 탭에는 `관세 안내 — RICKY`로 나온다.
 */
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: 'RICKY — 캘거리 셀렉샵',
    template: '%s — RICKY',
  },
  description:
    '캐나다 알버타주 캘거리에서 아크테릭스·룰루레몬·코치를 캐나다 공식 온라인 및 오프라인 스토어에서 직접 구매해 한국으로 보냅니다. 검수 사진과 구매 인보이스를 함께 드립니다.',
  applicationName: 'RICKY',
  openGraph: {
    type: 'website',
    siteName: 'RICKY',
    locale: 'ko_KR',
    title: 'RICKY — 캘거리 셀렉샵',
    description: '한국에 없는 것을, 캘거리에서 직접 사서 보냅니다.',
    url: '/',
  },
  twitter: { card: 'summary_large_image' },
  // 통신판매업 미신고 상태이므로 사업자 정보 구조화 데이터는 넣지 않는다 (docs/IA.md §5-7)
  robots: { index: true, follow: true },
  // 검색 노출 소유 확인 (2026-12-23). 비밀 값이 아니다 — 페이지 소스에 공개되는 표지다.
  // 구글 Search Console 은 DNS TXT 로 인증했으므로 여기 없다.
  verification: {
    other: { 'naver-site-verification': 'e39397249f6b02de7df2e1de89e330c465c21559' },
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className="h-full antialiased">
      {/* 브라우저 확장(ColorZilla 의 cz-shortcut-listen 등)이 body 에 속성을 붙여 hydration 경고가 난다 — body 속성만 무시한다 */}
      <body className="flex min-h-full flex-col bg-paper text-ink" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
