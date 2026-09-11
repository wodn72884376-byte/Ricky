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
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import { BRANDS } from '../config/brands.ts';
import { colourKey } from '../stock/colours.ts';
import { CATALOG } from '@app/lib/catalog.generated.ts';
import type { BrandKey } from '../core/types.ts';
import { runtime } from '../config/runtime.ts';
import { catalogTargets, resolveTargetUrls } from '../stock/catalog.ts';
import { brandFromUrl } from '../stock/import.ts';
import { CAPTURE_VERSION, collectorSource, targetsFingerprint } from '../stock/bookmarklet.ts';
import { COLLECTOR_TAIL } from './collector.ts';
import { BACKGROUND_SOURCE } from './background.ts';
import { POPUP_HTML, POPUP_JS } from './popup.ts';
import { manifest } from './manifest.ts';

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
 * `신규상품.txt` 를 읽고, **이미 카탈로그에 있는 주소는 버린다.**
 *
 * 등록이 끝난 상품을 계속 담아 두면 매 회차 이미지를 다시 걷는다. 사람이 줄을
 * 지워야만 멈추는 목록은 결국 안 지워진다 — 카탈로그가 답을 들고 있으므로
 * 그것을 보고 스스로 빠지게 한다.
 */
export function pendingIntakeUrls(lines: string[], known: Iterable<string>): string[] {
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

export async function buildExtension(
  opts: { fresh?: boolean; all?: boolean } = {},
): Promise<BuildResult> {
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
    CATALOG.filter((p) => !p.material || !p.care || !p.originCountry).map((p) => p.slug),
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
  for (const url of pendingIntakeUrls(wishlist, known)) {
    /*
     * 확장이 못 여는 브랜드는 새 상품이어도 넣지 않는다 — 회차마다 열고
     * 회차마다 실패할 뿐이다(실측: ca.tumi.com 3건 전부 '읽기 실패').
     */
    const brand = brandFromUrl(url);
    if (brand && BRANDS[brand].ca.automation === 'manual') {
      if (!manual.includes(BRANDS[brand].labelKo)) manual.push(BRANDS[brand].labelKo);
      continue;
    }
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

  const dir = join(fileURLToPath(runtime.paths.data), 'extension');
  await mkdir(dir, { recursive: true });

  await writeFile(join(dir, 'manifest.json'), manifest({ hosts, version: buildVersion() }), 'utf8');

  await writeFile(
    join(dir, 'background.js'),
    [
      `const TARGETS = ${JSON.stringify(targets, null, 2)};`,
      `const CAPTURE_VERSION = ${CAPTURE_VERSION};`,
      `const TARGETS_FP = ${JSON.stringify(targetsFingerprint(targets.map((t) => t.url)))};`,
      BACKGROUND_SOURCE,
    ].join('\n'),
    'utf8',
  );

  // 추출 규칙은 북마클릿과 같은 소스에서 온다 — 두 벌로 두면 결과가 조용히 갈린다.
  await writeFile(join(dir, 'collector.js'), `${collectorSource()}\n${COLLECTOR_TAIL}`, 'utf8');
  await writeFile(join(dir, 'popup.html'), POPUP_HTML, 'utf8');
  await writeFile(join(dir, 'popup.js'), POPUP_JS, 'utf8');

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
