/**
 * 공식몰 URL 로 상품 등록하기 — 관리자 화면 쪽 검사.
 *
 * 관리자 화면은 주소를 **받아 적기만** 한다(`intake_requests`). 페이지를 열고 이미지를
 * 받는 일은 수집 PC 의 감시 서비스가 한다 (스크래핑/src/details/queue.ts). 여기서 하는 일은
 * 감시 서비스가 받을 수 없는 주소를 **넣기 전에** 걸러, 운영자가 대기열 앞에서 기다리지 않게
 * 하는 것이다.
 *
 * 브랜드·호스트 표는 스크래핑/src/config/brands.ts 의 캐나다 공식몰(`ca`)과 같아야 한다.
 */

export type IntakeBrand = 'arcteryx' | 'lululemon' | 'coach' | 'canadagoose' | 'tommy' | 'polo' | 'tumi' | 'nobis' | 'alo';

/**
 * 받아 오는 방법.
 *   server       감시 서비스가 공식몰을 직접 연다
 *   extension    크롬 확장이 다음 수집 때 페이지를 열어 받아 온다
 *   bookmarklet  공식몰이 확장도 막는다 — 사람이 그 페이지에서 북마클릿을 눌러야 한다
 *   unsupported  상품 폴더 규칙이 아직 없다 — 지금은 받을 수 없다
 */
export type IntakeMode = 'server' | 'extension' | 'bookmarklet' | 'unsupported';

const HOSTS: Record<string, IntakeBrand> = {
  'arcteryx.com': 'arcteryx',
  'outlet.arcteryx.com': 'arcteryx',
  'shop.lululemon.com': 'lululemon',
  'ca.coach.com': 'coach',
  'www.canadagoose.com': 'canadagoose',
  'ca.tommy.com': 'tommy',
  'www.ralphlauren.ca': 'polo',
  'ca.tumi.com': 'tumi',
  'www.tumi.ca': 'tumi',
  'nobis.com': 'nobis',
  'www.aloyoga.com': 'alo',
  'aloyoga.com': 'alo',
};

/** 스크래핑/src/details/intake.ts 의 LAYOUT 과 같은 목록. 거기에 브랜드가 늘면 여기도 늘린다 */
export const INTAKE_MODE: Record<IntakeBrand, IntakeMode> = {
  arcteryx: 'server',
  nobis: 'server',
  // Shopify — 노비스와 같은 길이다. 서버가 `<상품 URL>.js` 를 바로 받는다 (2026-12-13 실측)
  alo: 'server',
  coach: 'server',
  canadagoose: 'extension',
  lululemon: 'extension',
  polo: 'extension',
  tumi: 'bookmarklet',
  // 판매 상품이 없어 카탈로그에 타미 폴더 규칙(파서)이 아직 없다
  tommy: 'unsupported',
};

export const BRAND_LABEL: Record<IntakeBrand, string> = {
  arcteryx: "Arc'teryx",
  lululemon: 'lululemon',
  coach: 'Coach',
  canadagoose: 'Canada Goose',
  tommy: 'Tommy Hilfiger',
  polo: 'Polo Ralph Lauren',
  tumi: 'TUMI',
  nobis: 'Nobis',
  alo: 'Alo Yoga',
};

/** 추적용 쿼리(utm 등)와 #조각을 뗀다. 색상을 가르는 쿼리(`?color=`·`?variant=`)는 남긴다 */
export function normalizeOfficialUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) {
    // 검색 결과에서 연 주소의 꼬리(`q` · `start` · `lang` …)도 뗀다 — 실측: 폴로 Quarter-Zip
    if (/^(utm_|gclid|fbclid|mc_|_ga|srsltid$|q$|start$|lang$|rootlevelcat$|br$)/i.test(k)) u.searchParams.delete(k);
  }
  return u.toString();
}

export type IntakeLine =
  | { ok: true; url: string; brand: IntakeBrand; mode: Exclude<IntakeMode, 'unsupported'> }
  | { ok: false; input: string; reason: string };

/** 한 줄에 주소 하나. 빈 줄은 건너뛰고, 같은 주소는 한 번만 */
export function parseIntakeLines(text: string): IntakeLine[] {
  const out: IntakeLine[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const input = raw.trim();
    if (!input) continue;
    const url = normalizeOfficialUrl(input);
    if (!url) {
      out.push({ ok: false, input, reason: 'https:// 로 시작하는 주소가 아닙니다.' });
      continue;
    }
    const brand = HOSTS[new URL(url).host];
    if (!brand) {
      out.push({ ok: false, input, reason: '취급 브랜드의 캐나다 공식몰 주소가 아닙니다.' });
      continue;
    }
    const mode = INTAKE_MODE[brand];
    if (mode === 'unsupported') {
      out.push({ ok: false, input, reason: `${BRAND_LABEL[brand]}는 아직 URL 등록을 지원하지 않습니다. 기존 방식으로 등록해 주십시오.` });
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ ok: true, url, brand, mode });
  }
  return out;
}

/** 주소가 색상을 고르는가 (캐나다구스 `?variant=` · `?Color=`). 스크래핑 dedupe.ts 의 urlSelectsColour 와 같은 규칙 */
const SELECTS_COLOUR = /[?&](variant|color|colour|dwvar_?[^=&]*colou?r[^=&]*)=/i;

const pagePath = (u: string) => {
  try {
    const x = new URL(u);
    return `${x.host}${x.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return '';
  }
};

export type RegisteredProduct = { slug: string; name: string; urls: string[] };

/**
 * 이미 등록된 상품의 주소인가 — 넣기 전에 바로 알려 준다.
 *
 * 여기서는 **주소만** 본다. 같은 상품의 다른 주소(본몰/아울렛)는 스타일 코드로만 알 수 있고,
 * 그건 감시 서비스가 대기열을 처리하며 본다(스크래핑 src/details/dedupe.ts) — 브랜드별 코드 규칙을
 * 두 군데 두지 않으려는 것이다. 색상을 고르는 주소는 같은 페이지라도 새 색상일 수 있어
 * 주소 전체가 같을 때만 같다고 본다.
 */
export function findRegistered(url: string, products: readonly RegisteredProduct[]): RegisteredProduct | null {
  const colour = SELECTS_COLOUR.test(url);
  const key = colour ? normalizeOfficialUrl(url) : pagePath(url);
  if (!key) return null;
  return (
    products.find((p) =>
      p.urls.some((u) => (colour ? normalizeOfficialUrl(u) === key : !SELECTS_COLOUR.test(u) && pagePath(u) === key)),
    ) ?? null
  );
}

/**
 * 확장이 한 회차에 여는 신규 상품 수(브랜드별). 스크래핑/src/extension/build.ts 의 NEW_PER_BRAND 와 같아야 한다.
 * 재고 페이지는 상한 없이 전부 열고, 새 상품만 이만큼씩 나눠 받는다 — 한 사이트를 연달아 수십 페이지
 * 열다 봇 차단에 걸리면 그 브랜드 재고까지 못 읽는다.
 */
export const EXTENSION_NEW_PER_BRAND = 20;

/** 브랜드별로 낮춘 상한. 스크래핑 build.ts 의 NEW_PER_BRAND_OVERRIDE 와 같아야 한다 (룰루레몬은 연달아 열면 차단된다). */
export const EXTENSION_NEW_PER_BRAND_OVERRIDE: Partial<Record<string, number>> = { lululemon: 6 };

export type WaitingRequest = { id: string; brand_slug: string | null; created_at: string };

/**
 * 확장으로 받는 대기 요청마다 '몇 번째 회차에 받는지' 를 적는다.
 *
 * 확장 목록(`신규상품.txt`)은 요청이 들어온 순서로 쌓이고, 앞에서부터 브랜드당
 * EXTENSION_NEW_PER_BRAND 건씩 열린다. 그래서 같은 브랜드 대기 요청 중 순번만 알면 된다.
 * 예전 문구 '다음 확장 수집 때 받아옵니다' 는 회차마다 80페이지에서 잘리던 동안 사실이 아니었다(2026-11-15).
 */
export function extensionQueueNotes(waiting: readonly WaitingRequest[], perBrandDefault?: number): Map<string, string> {
  const byBrand = new Map<string, WaitingRequest[]>();
  for (const r of waiting) {
    const b = r.brand_slug as IntakeBrand | null;
    if (!b || INTAKE_MODE[b] !== 'extension') continue;
    byBrand.set(b, [...(byBrand.get(b) ?? []), r]);
  }
  const out = new Map<string, string>();
  for (const [brand, list] of byBrand) {
    const perBrand = perBrandDefault ?? EXTENSION_NEW_PER_BRAND_OVERRIDE[brand] ?? EXTENSION_NEW_PER_BRAND;
    const sorted = [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
    sorted.forEach((r, i) => {
      const round = Math.floor(i / perBrand) + 1;
      const where = `대기 ${sorted.length}건 중 ${i + 1}번째`;
      out.set(
        r.id,
        round === 1
          ? `다음 확장 수집 때 받아옵니다 (${where}).`
          : `확장 수집 ${round}회차째에 받아옵니다 (${where} · 회차당 ${perBrand}건).`,
      );
    });
  }
  return out;
}

export const INTAKE_STATUS_KO: Record<string, string> = {
  queued: '대기',
  waiting: '수집 대기',
  done: '등록됨',
  failed: '실패',
};
