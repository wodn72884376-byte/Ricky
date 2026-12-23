import Script from 'next/script';

/** GTM 컨테이너 ID. 바꿀 곳은 여기 한 곳이다. */
export const GTM_ID = 'GTM-PKL3RZPM';

/*
 * Google Tag Manager — 스토어 화면 전용 (2026-12-22).
 *
 * (store) 레이아웃에만 건다. 관리자 화면(/admin)에는 원가·마진·고객 정보가 있어서
 * 외부 태그가 그 화면의 주소·내용을 읽게 두지 않는다 (CLAUDE.md 규칙 1).
 *
 * 받은 코드는 gtm.js 를 불러오고 gtag('js', …) 만 보냈다. GTM 의 '모든 페이지' 트리거는
 * `event: 'gtm.js'` 를 기다리므로 Google 공식 GTM 스니펫처럼 gtm.start 를 넣는다.
 * gtag() 는 받은 코드 그대로 둔다 — 컨테이너 안의 Google 태그가 쓸 수 있다.
 */
export function GoogleTagManager() {
  return (
    <>
      <Script id="gtm-init" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
gtag('js', new Date());`}
      </Script>
      <Script
        id="gtm-loader"
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`}
      />
    </>
  );
}
