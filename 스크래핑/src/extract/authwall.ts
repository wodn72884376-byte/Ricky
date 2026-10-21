/**
 * 로그인·결제 영역 판별 — 순수 함수.
 *
 * 봇 차단과는 **다른 종류의 벽이다.** 차단은 "우리를 사람으로 봐 주지 않는다"이고,
 * 여기는 "들어가지 말아야 할 곳"이다. PROJECT.md §6.8 / CLAUDE.md 8번 —
 * 크롤러는 로그인·결제 영역에 접근하지 않는다.
 *
 * 실측 2026-10-05: 캐나다구스 상품 주소 19건이 전부 Shopify 로그인 화면으로 넘어갔다
 * (`shopify.com/authentication/76146868448/login?...`). 확장은 그 화면 위에서
 * 상품을 기다리다 70초씩 시간 초과를 냈다 — 19건이면 22분이다. 그리고 그 22분 동안
 * **우리는 로그인 화면에 머물러 있었다.** 그게 더 큰 문제다.
 *
 * 그러니 빨리 알아보고 **아무것도 읽지 않고 물러난다.** 로그인은 하지 않는다.
 */

/**
 * 주소가 로그인·계정·결제 영역을 가리키는가.
 *
 * 경로 **조각 전체**가 일치할 때만 참이다. 부분 일치로 잡으면 멀쩡한 상품이 조용히
 * 빠진다 — 룰루레몬 `/p/bags/Everywhere-Belt-Bag/` 의 `bag`, 코치 `/products/` 의
 * `product` 가 그런 자리다. 조용히 빠지는 쪽이 늦게 아는 만큼 더 나쁘다.
 */
export function isAuthUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (SHOPIFY_AUTH_HOST.test(u.hostname) && SHOPIFY_AUTH_PATH.test(u.pathname)) return true;
  if (AUTH_HOST.test(u.hostname)) return true;
  return u.pathname.split('/').filter(Boolean).some((seg) => AUTH_SEGMENT.test(seg));
}

/*
 * 규칙은 **여기 한 벌뿐이다.** 아래 `AUTH_WALL_SOURCE` 가 같은 정규식을 글자 그대로
 * 가져다 쓴다 — 확장·북마클릿에 같은 규칙을 두 벌로 적으면 한쪽만 고쳐 놓고 모른다.
 */
/** Shopify 새 고객계정은 상점 도메인을 떠나 shopify.com 으로 넘어간다. */
const SHOPIFY_AUTH_HOST = /(^|\.)shopify\.com$/i;
const SHOPIFY_AUTH_PATH = /^\/authentication\//i;
/** 로그인 전용 호스트를 따로 두는 곳이 있다. */
const AUTH_HOST = /^(accounts?|auth|login|signin|sso|id)\./i;
/** 경로 **조각 전체**가 일치할 때만 참이다. 부분 일치는 멀쩡한 상품을 조용히 뺀다. */
const AUTH_SEGMENT =
  /^(login|logout|signin|sign-in|sign_in|signup|sign-up|register|registration|account|accounts|authentication|customer_authentication|myaccount|my-account|checkout|checkouts|cart|bag|basket|orders|wishlist|payment|billing)$/i;

/**
 * 열어 보니 다른 곳이었는가.
 *
 * 상품 주소를 열었는데 로그인 화면이거나, 아예 **다른 오리진**으로 넘어갔다면
 * 그 페이지는 우리가 요청한 페이지가 아니다. 거기서 읽은 값은 다른 상품의 것이거나
 * 들어가지 말아야 할 곳의 것이다 — 둘 다 읽으면 안 된다.
 */
export function wentElsewhere(asked: string, landed: string): boolean {
  if (!landed) return false;
  if (isAuthUrl(landed)) return true;
  try {
    return new URL(asked).origin !== new URL(landed).origin;
  } catch {
    return false;
  }
}

/**
 * 로그인 벽에 닿았다.
 *
 * 재시도하지 않는다 — 다시 눌러도 같은 화면이고, 로그인 영역을 반복해서 두드리는
 * 꼴이 된다. 사유를 그대로 리포트에 싣고 사람이 판단하게 한다.
 */
export class AuthWallError extends Error {
  constructor(readonly url: string) {
    super(`${AUTH_WALL_REASON}: ${url}`);
    this.name = 'AuthWallError';
  }
}

/** 사람이 읽는 사유 문구. 리포트의 '수집 실패' 표에 그대로 들어간다. */
export const AUTH_WALL_REASON = '로그인 화면으로 넘어갔다 — 들어가지 않는다';

/**
 * 브라우저 안(확장·북마클릿)에서 쓸 같은 판정.
 *
 * `const` 가 아니라 `var` 다. collector.js 는 페이지의 MAIN 세계에 파일로 들어가는데,
 * 같은 문서에 두 번 들어가면 `const` 재선언이 SyntaxError 로 파일 전체를 죽인다.
 *
 * 규칙 문자열은 위 정규식에서 **그대로 꺼내 쓴다.** 두 벌로 적어 두면 한쪽만 고치고
 * 모르게 되는데, 하필 이 규칙이 틀리면 로그인 화면에 머무르거나 멀쩡한 상품이 빠진다.
 */
export const AUTH_WALL_SOURCE = `
var AUTH_WALL_REASON = ${JSON.stringify(AUTH_WALL_REASON)};
var SHOPIFY_AUTH_HOST = ${SHOPIFY_AUTH_HOST};
var SHOPIFY_AUTH_PATH = ${SHOPIFY_AUTH_PATH};
var AUTH_HOST = ${AUTH_HOST};
var AUTH_SEGMENT = ${AUTH_SEGMENT};
function isAuthUrl(url) {
  var u;
  try { u = new URL(url); } catch (e) { return false; }
  if (SHOPIFY_AUTH_HOST.test(u.hostname) && SHOPIFY_AUTH_PATH.test(u.pathname)) return true;
  if (AUTH_HOST.test(u.hostname)) return true;
  return u.pathname.split('/').filter(Boolean).some(function (seg) { return AUTH_SEGMENT.test(seg) });
}
function wentElsewhere(asked, landed) {
  if (!landed) return false;
  if (isAuthUrl(landed)) return true;
  try { return new URL(asked).origin !== new URL(landed).origin; } catch (e) { return false; }
}
`;
