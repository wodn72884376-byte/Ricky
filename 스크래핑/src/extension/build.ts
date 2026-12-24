/**
 * 크롬 확장을 만들어 낸다.
 *
 * 북마클릿과 마찬가지로 **대상이 안에 박힌다.** 카탈로그가 바뀌면 다시 만들어
 * 다시 불러와야 한다 — 지문(`catalogFp`)을 함께 심어 두므로 낡으면 수집 때 알려 준다.
 *
 * 대상은 `data/supplier-urls.json` 이 해석해 둔 공식몰 URL 이다. 감시 목록을 따로
 * 손으로 들고 있으면 반드시 카탈로그와 어긋난다 (src/stock/catalog.ts 와 같은 이유).
 * URL 이 아직 없는 상품은 확장이 갈 곳을 모른다 — 북마클릿으로 한 번 받아 두면
 * `learnUrls` 가 배우고, 그 다음부터 확장이 맡는다.
 *
 * **대상은 `automation: 'bookmarklet'` 브랜드만이다.** 아크테릭스·코치는 서버에서
 * 그냥 받아지므로(`stock:all`) 확장까지 열면 같은 페이지를 두 번 긁는 셈이다 —
 * 회차가 길어지고 사용자 브라우저로 남의 사이트를 괜히 두드리게 된다.
 * 정 필요하면 `--all` 로 전부 넣을 수 있다.
 */
import { deflateSync } from 'node:zlib';
import { judgeNewProduct, urlSelectsColour, type KnownProduct } from '../details/dedupe.ts';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import { BRANDS } from '../config/brands.ts';
import { colourKey } from '../stock/colours.ts';
import type { BrandKey } from '../core/types.ts';
import { runtime } from '../config/runtime.ts';
import { catalogTargets, resolveTargetUrls } from '../stock/catalog.ts';
import { brandFromUrl } from '../stock/import.ts';
import { CAPTURE_VERSION, collectorSource, targetsFingerprint } from '../stock/bookmarklet.ts';
import { COLLECTOR_TAIL } from './collector.ts';
import {
  ADMIN_ORIGINS,
  BUY_BACKGROUND,
  BUY_PAGE_SOURCE,
  BUY_RELAY_SOURCE,
  BUY_SOURCE,
  buyHostPermissions,
  buyHosts,
} from './buy.ts';
import { BACKGROUND_SOURCE } from './background.ts';
import { AUTH_WALL_SOURCE } from '../extract/authwall.ts';
import { extensionCodeFp } from './fingerprint.ts';
import { POPUP_HTML, POPUP_JS } from './popup.ts';
import { manifest } from './manifest.ts';
import { catalogProducts } from '../stock/products.ts';
import { ORIGIN_NOTE_BY_BRAND } from '@app/lib/disclosure.ts';

export type ExtensionTarget = {
  slug: string;
  url: string;
  brand: string;
  name: string;
  /**
   * 이 페이지에서 고시 항목(소재·취급주의·원산지)도 걷을지.
   *
   * 재고는 6시간마다 바뀌지만 소재는 안 바뀐다. 매 회차 걷으면 캡처 파일만 커지고
   * 같은 값을 다시 읽는다. **카탈로그에 아직 빈 항목이 있는 상품만** 켠다 —
   * 채워지면 다음 `npm run extension` 에서 저절로 꺼진다.
   */
  needsDetails?: true;
  /**
   * 이 페이지에서 **상품 이미지 주소**도 걷을지.
   *
   * 아직 카탈로그에 없는 상품(`신규상품.txt`)만 켠다. 이미지는 한 번만 받으면 되는
   * 값이라 재고처럼 매 회차 걷을 이유가 없고, 등록이 끝나면 그 주소가 카탈로그의
   * 상품 주소가 되므로 다음 빌드에서 저절로 꺼진다.
   */
  needsImages?: true;
};

/** 아직 등록하지 않은 상품의 주소 목록. 없으면 빈 배열 — 그건 오류가 아니다. */
export const WISHLIST_FILE = '신규상품.txt';

/**
 * 한 회차에 여는 **신규 상품** 페이지 수의 브랜드별 상한. 재고 페이지에는 상한이 없다.
 *
 * 요청 간격은 문제가 아니다(한 탭씩, 사이에 지연). 막으려는 것은 **봇 차단**이다 —
 * 한 사이트를 연달아 수십 페이지 열다 차단되면 확장은 그 페이지를 하루 쉬고
 * (extract/authwall.ts), 같은 브랜드 재고 페이지도 그 세션에서 못 읽는다.
 * 앞에서부터 이만큼만 싣고, 등록이 끝난 주소는 목록에서 빠지므로 다음 회차에 다음 몫이 온다.
 *
 * 관리자 화면이 대기 순번을 보여 줄 때 같은 숫자를 쓴다 (src/lib/admin/intake.ts EXTENSION_NEW_PER_BRAND).
 */
export const NEW_PER_BRAND = 20;

/**
 * 브랜드별로 더 낮춘 상한. 관리자 화면 숫자(EXTENSION_NEW_PER_BRAND_OVERRIDE)와 같아야 한다.
 *
 * 룰루레몬: 실측(2026-11-15 22:17 · 11-16 01:30) — 재고 4페이지 뒤 신규 상품을 12개·10개 열자
 * 나머지가 전부 **Access Denied** 였다. 연달아 13~16페이지가 한계로 보인다. 신규는 회차당 6.
 * 재고 페이지가 16개로 늘어 재고만으로 한계를 넘는다 — 그래서 확장은 '오래 못 읽은 것부터' 연다
 * (background.ts oldestFirst). 신규 상품이 앞에 오고, 막힌 재고 페이지는 다음 회차에 앞으로 온다.
 * 차단을 뚫지 않는다(CLAUDE.md 규칙 8) — 덜 두드린다.
 */
export const NEW_PER_BRAND_OVERRIDE: Record<string, number> = { lululemon: 6 };

export const newShareOf = (brand: string) => NEW_PER_BRAND_OVERRIDE[brand] ?? NEW_PER_BRAND;

/** 이 브랜드의 이번 회차 몫이 남았는가. 남았으면 한 칸 쓰고 true */
export function withinBrandShare(used: Map<string, number>, brand: string, limit = newShareOf(brand)): boolean {
  const n = used.get(brand) ?? 0;
  if (n >= limit) return false;
  used.set(brand, n + 1);
  return true;
}

/**
 * `신규상품.txt` 를 읽고, **이미 카탈로그에 있는 주소는 버린다.**
 *
 * 등록이 끝난 상품을 계속 담아 두면 매 회차 이미지를 다시 걷는다. 사람이 줄을
 * 지워야만 멈추는 목록은 결국 안 지워진다 — 카탈로그가 답을 들고 있으므로
 * 그것을 보고 스스로 빠지게 한다.
 */
export function pendingIntakeUrls(
  lines: string[],
  known: Iterable<string>,
  products: readonly KnownProduct[] = [],
): string[] {
  const seen = new Set<string>();
  for (const u of known) {
    const k = urlKey(u);
    if (k) seen.add(k);
  }

  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line.startsWith('http')) continue;
    const k = urlKey(line);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    /*
     * 주소가 달라도 **코드가 같으면** 이미 있는 상품이다(본몰/아울렛, 다른 슬러그).
     * 다만 주소가 색상을 고르면(캐나다구스 `?variant=`) 같은 코드의 새 색상일 수 있어 남긴다 —
     * 그 경우는 받아 적는 단계가 기존 폴더에 색상으로 더한다.
     */
    const v = judgeNewProduct(products, { url: line });
    if (v.existing && (v.existing.by === 'url' || !urlSelectsColour(line))) continue;
    out.push(line);
  }
  return out;
}

/**
 * 같은 페이지인가.
 *
 * **쿼리를 떼면 안 된다.** 예전엔 "색상 선택이 붙어도 같은 페이지" 로 보고 뗐는데,
 * 캐나다구스는 쿼리가 곧 색상이라(`?Color=9339`) 한 색상만 등록된 상품의
 * **나머지 색상 주소가 전부 '이미 아는 것' 으로 걸러졌다.** 목록에 적어도 안 열린다.
 * 색상 비교와 같은 열쇠를 쓴다 — 뜻이 하나면 어긋날 자리도 없다.
 */
function urlKey(url: string): string | null {
  try {
    new URL(url);
  } catch {
    return null;
  }
  return colourKey(url).toLowerCase();
}

export type BuildResult = {
  dir: string;
  targets: ExtensionTarget[];
  /** 카탈로그에 있지만 URL 을 몰라 확장이 갈 수 없는 상품 */
  missing: { brand: string; name: string }[];
  /** 고시 항목을 걷을 상품 수. 0 이면 그 수집은 하지 않는다. */
  needDetails: number;
  /** 아직 등록되지 않아 이미지까지 걷을 페이지 수. */
  needImages: number;
  hosts: string[];
  /** 서버에서 자동으로 받아지므로 확장에 넣지 않은 브랜드 */
  skipped: string[];
  /** 확장도 못 여는 브랜드. 사람이 연 탭에서 북마클릿으로 받아야 한다. */
  manual: string[];
};

/**
 * 화면의 "제품 상세"가 아직 빈 상품. 고시가 다 찼어도 이것 때문에 구획을 다시 걷는다.
 *
 * - 아크테릭스는 별도 상세 수집이 있고, 코치는 색상별 사양(specs)이 그 자리를 맡는다 — 대상이 아니다.
 * - 폴로·캐나다구스는 공식몰에 디테일 목록이 늘 있으므로, 소개 문단만 있고 목록이 없어도 빈 것으로 본다.
 *   다른 브랜드는 목록이 없는 상품(룰루레몬 헤어클립)도 있어서 그 기준이면 회차마다 헛걸음한다.
 */
export function missingDetailText(p: {
  brandSlug: string;
  details?: { description: string | null; groups: unknown[] } | null;
}): boolean {
  if (p.brandSlug === 'arcteryx' || p.brandSlug === 'coach') return false;
  if (!p.details) return true;
  return (p.brandSlug === 'polo' || p.brandSlug === 'canada-goose') && p.details.groups.length === 0;
}

/**
 * 고시 칸이 아직 비어 구획을 다시 걷어야 하는 상품인가.
 *
 * **원산지가 빈 것은 브랜드마다 다르다** (2026-12-23). 폴로·룰루레몬·알로는 상품 페이지에 제조국이
 * 없어 브랜드 단위 나열(`origin_note`)로 적고 `origin_country` 는 비워 두기로 했다(규칙 5).
 * 그걸 '미완성' 으로 세면 소재·취급이 다 찬 상품의 구획을 회차마다 영영 다시 걷는다 —
 * 실측: 대상 215페이지 중 160페이지. 캐나다구스는 페이지에 제조국이 있으므로 계속 본다.
 */
export function needsDisclosure(p: {
  brandSlug: string;
  material: string | null;
  care: string | null;
  originCountry: string | null;
  details?: { description: string | null; groups: unknown[] } | null;
}): boolean {
  if (!p.material || !p.care) return true;
  if (!p.originCountry && !ORIGIN_NOTE_BY_BRAND[p.brandSlug]) return true;
  return missingDetailText(p);
}

/** 확장이 열 페이지 목록을 계산한다. 빌드와 targets.json 갱신이 같이 쓴다. */
async function computeTargets(
  opts: { fresh?: boolean; all?: boolean } = {},
): Promise<Omit<BuildResult, 'dir' | 'needDetails' | 'needImages'>> {
  const all = await resolveTargetUrls(catalogTargets(), { fresh: opts.fresh });

  /*
   * 서버에서 받아지는 브랜드는 확장이 맡을 이유가 없다. `stock:all` 이 이미 한다.
   * 기본값이 'auto' 이므로 명시적으로 막힌 브랜드만 남는다.
   */
  const { kept: resolved, skipped, manual } = splitByAutomation(all, opts.all ?? false);

  /*
   * 고시 항목이 아직 빈 상품. 이것만 구획을 걷는다.
   * 원산지는 실물 라벨 기준이라(규칙 5) 카탈로그에 있으면 그것이 답이고, 덮지 않는다.
   */
  const incomplete = new Set(
    catalogProducts()
      .filter(needsDisclosure)
      .map((p) => p.slug),
  );

  const targets: ExtensionTarget[] = [];
  const missing: BuildResult['missing'] = [];
  for (const t of resolved) {
    if (t.urls.length === 0) {
      missing.push({ brand: BRANDS[t.brand].labelKo, name: t.name });
      continue;
    }
    // 한 상품이 페이지 여러 개일 수 있다 (캐나다구스 디스크). 전부 대상이다.
    const needsDetails = incomplete.has(t.slug);
    for (const url of t.urls) {
      targets.push({
        slug: t.slug,
        url,
        brand: t.brand,
        name: t.name,
        ...(needsDetails ? { needsDetails: true as const } : {}),
      });
    }
  }

  /*
   * 재고는 서버가 읽지만 고시 칸은 브라우저에서만 보이는 브랜드(알로). 고시가 빈 상품의
   * 대표 페이지 하나만 넣는다 (2026-12-23). 확장이 이미 한 번 읽어 소재를 얻은 상품은 빼서,
   * 공식몰에 세탁 문구가 정말 없는 상품을 회차마다 다시 열지 않는다.
   */
  const alreadyRead = await readFile(
    join(fileURLToPath(runtime.paths.app), 'scripts', 'product-disclosure.json'),
    'utf8',
  )
    .then((t) => JSON.parse(t) as Record<string, { material?: string | null }>)
    .catch(() => ({}) as Record<string, { material?: string | null }>);
  // 원산지는 보지 않는다 — 알로는 제조국을 브랜드 단위 나열로 적어 origin_country 가 늘 비어 있다 (규칙 5)
  const noFabric = new Set(catalogProducts().filter((p) => !p.material || !p.care).map((p) => p.slug));
  const listed = new Set(targets.map((t) => t.slug));
  for (const t of all) {
    if (!BRANDS[t.brand].ca.detailsViaBrowser || listed.has(t.slug) || !t.urls[0]) continue;
    if (!noFabric.has(t.slug) || alreadyRead[t.slug]?.material) continue;
    targets.push({ slug: t.slug, url: t.urls[0], brand: t.brand, name: t.name, needsDetails: true as const });
    listed.add(t.slug);
  }

  /*
   * 아직 등록하지 않은 상품. 재고와 함께 **이미지 주소도 한 번** 걷는다.
   * 카탈로그에 없으므로 slug 가 없고, 받아 온 뒤 사람이 폴더를 확인해 등록한다.
   */
  const wishlist = await readFile(join(fileURLToPath(runtime.paths.data), '..', WISHLIST_FILE), 'utf8')
    .then((t) => t.split(/\r?\n/))
    .catch(() => [] as string[]);
  /*
   * `known` 은 **확장이 갈 수 있는 곳만**이 아니라 카탈로그가 아는 주소 전부다.
   * `resolved` 만 주면 확장이 안 맡는 브랜드(서버가 받거나 사람이 받는 브랜드)의
   * 상품이 등록된 뒤에도 목록에 남아, 영영 빠지지 않는다.
   */
  const known = all.flatMap((t) => t.urls);
  const perBrand = new Map<string, number>();
  for (const url of pendingIntakeUrls(wishlist, known, catalogProducts())) {
    /*
     * 확장이 못 여는 브랜드는 새 상품이어도 넣지 않는다 — 회차마다 열고
     * 회차마다 실패할 뿐이다(실측: ca.tumi.com 3건 전부 '읽기 실패').
     */
    const brand = brandFromUrl(url);
    if (brand && BRANDS[brand].ca.automation === 'manual') {
      if (!manual.includes(BRANDS[brand].labelKo)) manual.push(BRANDS[brand].labelKo);
      continue;
    }
    if (!withinBrandShare(perBrand, brand ?? '')) continue; // 다음 회차 몫
    targets.push({
      slug: '',
      url,
      brand: brand ?? '',
      name: url.split('/').pop() ?? url,
      needsDetails: true as const,
      needsImages: true as const,
    });
  }

  /*
   * 호스트 권한은 **실제 대상이 있는 오리진만** 적는다.
   * 브랜드 전체를 적으면 쓰지도 않는 사이트 권한을 사용자에게 요구하게 된다.
   */
  const hosts = [...new Set(targets.map((t) => `${new URL(t.url).origin}/*`))].sort();
  return { targets, missing, hosts, skipped, manual };
}

const extensionDir = () => join(fileURLToPath(runtime.paths.data), 'extension');

/**
 * 확장이 회차마다 읽는 대상 목록 파일. background.js 의 TARGETS 는 이 파일을 못 읽을 때만 쓴다.
 * 지문(fp)은 가져오기가 "확장이 낡았나"를 볼 때 쓰는 값과 같은 방식으로 만든다.
 */
async function writeTargetsFile(dir: string, targets: ExtensionTarget[]): Promise<void> {
  const body = {
    generatedAt: new Date().toISOString(),
    fp: targetsFingerprint(targets.map((t) => t.url)),
    targets,
  };
  await writeFile(join(dir, 'targets.json'), `${JSON.stringify(body, null, 2)}\n`, 'utf8');
}

/**
 * 확장을 다시 만들지 않고 **대상 목록만** 새로 쓴다 — 감시 서비스가 회차 전에 부른다.
 *
 * 관리자 화면에서 상품을 등록하면 다음 회차에 확장이 그 페이지를 연다. 확장을 크롬에서
 * 다시 불러올(⟳) 필요가 없다. 단, **처음 보는 사이트**(새 브랜드)는 권한이 없어 열 수 없다 —
 * 그건 `newHosts` 로 돌려줘 사람에게 알린다.
 */
export async function refreshExtensionTargets(
  opts: { fresh?: boolean } = {},
): Promise<{ count: number; newHosts: string[] } | null> {
  const dir = extensionDir();
  let granted: string[];
  try {
    granted = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')).host_permissions ?? [];
  } catch {
    return null; // 확장을 아직 만든 적이 없다 — npm run extension 이 먼저다
  }
  const { targets, hosts } = await computeTargets(opts);
  await writeTargetsFile(dir, targets);
  return { count: targets.length, newHosts: hosts.filter((h) => !granted.includes(h)) };
}

export async function buildExtension(
  opts: { fresh?: boolean; all?: boolean } = {},
): Promise<BuildResult> {
  const { targets, missing, hosts, skipped, manual } = await computeTargets(opts);

  const dir = extensionDir();
  await mkdir(dir, { recursive: true });
  await writeTargetsFile(dir, targets);

  // 매입 보조가 담기까지 하는 브랜드의 권한을 더한다. 재고 대상(targets)에는 넣지 않는다.
  const buyOnly = buyHostPermissions().filter((h) => !hosts.includes(h));
  await writeFile(
    join(dir, 'manifest.json'),
    manifest({ hosts: [...hosts, ...buyOnly], version: buildVersion() }),
    'utf8',
  );

  await writeFile(
    join(dir, 'background.js'),
    [
      `const TARGETS = ${JSON.stringify(targets, null, 2)};`,
      `const CAPTURE_VERSION = ${CAPTURE_VERSION};`,
      `const TARGETS_FP = ${JSON.stringify(targetsFingerprint(targets.map((t) => t.url)))};`,
      // 이 코드의 지문. 크롬이 옛 확장을 돌리고 있으면 가져오기가 알아본다.
      `const CODE_FP = ${JSON.stringify(extensionCodeFp())};`,
      // 로그인·결제 영역 판정. 규칙은 extract/authwall.ts 한 곳에서 온다.
      AUTH_WALL_SOURCE,
      `const BUY_HOSTS = ${JSON.stringify(buyHosts())};`,
      `const BUY_ONLY_HOSTS = ${JSON.stringify(buyOnly.map((h) => new URL(h.replace('*', '')).host))};`,
      `const ADMIN_ORIGINS = ${JSON.stringify(ADMIN_ORIGINS)};`,
      BUY_SOURCE,
      BACKGROUND_SOURCE,
      BUY_BACKGROUND,
    ].join('\n'),
    'utf8',
  );
  await writeFile(join(dir, 'buy-page.js'), `${BUY_SOURCE}\n${BUY_PAGE_SOURCE}`, 'utf8');
  await writeFile(join(dir, 'admin-relay.js'), `${BUY_SOURCE}\n${BUY_RELAY_SOURCE}`, 'utf8');

  // 추출 규칙은 북마클릿과 같은 소스에서 온다 — 두 벌로 두면 결과가 조용히 갈린다.
  await writeFile(
    join(dir, 'collector.js'),
    // 로그인·결제 주소 판정은 페이지 안에서도 쓴다 (색상 링크를 걷을 때).
    `${AUTH_WALL_SOURCE}\n${collectorSource()}\n${COLLECTOR_TAIL}`,
    'utf8',
  );
  await writeFile(join(dir, 'popup.html'), POPUP_HTML, 'utf8');
  await writeFile(join(dir, 'popup.js'), POPUP_JS, 'utf8');
  // 데스크톱 알림(chrome.notifications)용 실제 128x128 PNG 아이콘 파일 생성
  await writeFile(join(dir, 'icon-128.png'), makeNotificationIconPng(128));

  const needDetails = new Set(targets.filter((t) => t.needsDetails && t.slug).map((t) => t.slug)).size;
  const needImages = targets.filter((t) => t.needsImages).length;
  return { dir, targets, missing, hosts, skipped, manual, needDetails, needImages };
}

/**
 * 확장이 맡을 대상과, 서버가 맡으므로 뺀 브랜드를 가른다.
 *
 * 확장은 사용자의 진짜 브라우저로 남의 사이트를 여는 것이다. 서버에서 이미 받아지는
 * 페이지를 또 여는 건 두 번 긁는 것일 뿐 얻는 게 없다.
 */
/**
 * 확장이 맡을 것과 아닌 것을 가른다.
 *
 * `manual` 브랜드는 `--all-brands` 로도 넣지 않는다. 서버가 못 받는 것은 확장이
 * 대신할 수 있지만, **확장도 못 여는 곳**은 넣어 봐야 회차마다 조용히 실패할 뿐이다
 * (실측: ca.tumi.com 3건이 전부 '읽기 실패'). 그건 사람이 연 탭에서 북마클릿으로 받는다.
 */
export function splitByAutomation<T extends { brand: BrandKey }>(
  all: T[],
  includeAuto: boolean,
): { kept: T[]; skipped: string[]; manual: string[] } {
  const manual = [
    ...new Set(
      all.filter((t) => BRANDS[t.brand].ca.automation === 'manual').map((t) => BRANDS[t.brand].labelKo),
    ),
  ].sort();
  const openable = all.filter((t) => BRANDS[t.brand].ca.automation !== 'manual');
  if (includeAuto) return { kept: openable, skipped: [], manual };

  const kept = openable.filter((t) => BRANDS[t.brand].ca.automation === 'bookmarklet');
  const skipped = [
    ...new Set(
      openable
        .filter((t) => BRANDS[t.brand].ca.automation !== 'bookmarklet')
        .map((t) => BRANDS[t.brand].labelKo),
    ),
  ].sort();
  return { kept, skipped, manual };
}

/** 크롬은 버전에 숫자와 점만 받는다. 다시 만들 때마다 올라가야 재설치가 인식된다. */
function buildVersion(): string {
  const d = new Date();
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}.${d.getHours() * 60 + d.getMinutes()}`;
}

/**
 * 데스크톱 알림용 순흑+흰 테두리 PNG 아이콘을 외부 의존성 없이 생성한다.
 * chrome.notifications 는 실제 이미지 파일이 없으면 실패한다.
 */
function makeNotificationIconPng(size: number): Buffer {
  const raw = Buffer.alloc(size * (1 + size * 3));
  const pad = Math.floor(size * 0.14);
  const stroke = Math.max(4, Math.floor(size * 0.08));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 3);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const inOuter = x >= pad && x < size - pad && y >= pad && y < size - pad;
      const inInner = x >= pad + stroke && x < size - pad - stroke && y >= pad + stroke && y < size - pad - stroke;
      const white = inOuter && !inInner;
      const c = white ? 255 : 17;
      const off = rowStart + 1 + x * 3;
      raw[off] = c;
      raw[off + 1] = c;
      raw[off + 2] = c;
    }
  }
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
