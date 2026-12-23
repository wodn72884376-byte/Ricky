/** 실행 설정. 환경변수 > 기본값. */
import 'dotenv/config';
import { hostname } from 'node:os';

const int = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : fallback;
};

export const runtime = {
  /** 같은 호스트 요청 간 최소 지연(ms) — CLAUDE.md 규칙 8 */
  delayMs: int(process.env.CRAWL_DELAY_MS, 2500),
  /** 호스트당 동시 요청 수 */
  concurrency: int(process.env.CRAWL_CONCURRENCY, 2),
  maxRetry: int(process.env.CRAWL_MAX_RETRY, 3),
  cacheTtlMs: int(process.env.CACHE_TTL_MIN, 360) * 60_000,
  /**
   * 재고 조회가 쓸 수 있는 캐시의 최대 나이 (src/core/cache.ts withCacheScope).
   * 확인 시각은 캐시 파일 시각으로 적히므로, 이 값 + 회차 간격(약 2h)이 신선도 게이트(6h)보다
   * 작아야 판매가 끊기지 않는다. 60분이면 최악 약 3시간이다.
   */
  stockCacheMaxMs: int(process.env.STOCK_CACHE_MAX_MIN, 60) * 60_000,
  requestTimeoutMs: 30_000,
  browserTimeoutMs: 45_000,

  naver: {
    /** NAVER API HUB (네이버 클라우드) — 2026년 이관 후 신규 발급 경로 */
    hubKeyId: process.env.NAVER_HUB_KEY_ID ?? '',
    hubKey: process.env.NAVER_HUB_KEY ?? '',
    /** developers.naver.com 기존 키 — 2027-06-30 까지 유예 */
    clientId: process.env.NAVER_CLIENT_ID ?? '',
    clientSecret: process.env.NAVER_CLIENT_SECRET ?? '',
    get enabled() {
      return Boolean(
        (process.env.NAVER_HUB_KEY_ID && process.env.NAVER_HUB_KEY) ||
          (process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET),
      );
    },
  },

  fx: {
    cadKrw: Number(process.env.FX_CAD_KRW) || null,
    usdKrw: Number(process.env.FX_USD_KRW) || null,
  },

  /** 신제품 판정: releaseDate/lastmod 가 최근 N일 이내 */
  newProductWindowDays: 120,

  /**
   * 회차 산출물·수집 파일을 몇 개까지 두는가.
   *
   * 수집 파일은 개수로 자르지 않는다 — 브랜드마다 담긴 주소가 달라서, 개수로 세면
   * 브랜드가 통째로 사라진다(실측 2026-09-04 사고). 더 새 파일이 같은 주소를 전부
   * 덮을 때만 지운다. `retention.ts` 참고.
   */
  keepRuns: int(process.env.KEEP_RUNS, 5),

  paths: {
    cache: new URL('../../cache/', import.meta.url),
    data: new URL('../../data/', import.meta.url),
    /** 상위 프로젝트(스마일리키) 루트. 운영자가 여는 파일은 여기에 둔다. */
    app: new URL('../../../', import.meta.url),
  },

  /**
   * 캐나다 공식몰 상당수가 기본 UA에 즉시 403을 준다.
   * 차단 회피가 아니라 일반 브라우저와 동일한 조건으로 공개 페이지를 읽기 위한 헤더다.
   * 로그인/결제 영역은 어떤 경우에도 접근하지 않는다 (CLAUDE.md 규칙 8).
   */
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
} as const;

/**
 * 이 수집을 돌린 컴퓨터 이름 — 재고 리포트에 찍는다 (2026-12-21, 운영자 요청).
 * 두 컴퓨터(메인PC·노트북)가 브랜드를 나눠 수집하고 회차마다 각자 리포트를 올리므로,
 * 리포트만 보고 어느 쪽 회차인지 알아야 한다. `.env` 의 COLLECTOR_NAME 이 우선이고,
 * 없으면 시스템 호스트 이름(Docker 안에서는 컨테이너 id 라 알아보기 어렵다 — .env 에 꼭 적을 것).
 */
export function collectorName(): string {
  return process.env.COLLECTOR_NAME?.trim() || hostname();
}
