/**
 * 공식몰 PDP 하나를 상위 프로젝트의 **상품 폴더**로 받아 온다.
 *
 * 카탈로그 임포터(`scripts/import-catalog.mjs`)는 `아크테릭스/{남성|여성}/{상품}/` 안의
 * 이미지 파일명에서 SKU·색상·뷰를 읽는다. 지금까지 그 폴더는 사람이 손으로 채웠는데,
 * 아울렛처럼 상품이 수시로 들고 나는 곳에서는 그 방식이 곧 병목이 된다.
 *
 * 여기서 하는 일은 **받아 적는 것뿐이다.**
 *   1. PDP 를 읽어 색상·사이즈·가격을 얻는다 (재고 수집과 같은 어댑터를 쓴다)
 *   2. 색상마다 대표 이미지 주소에서 형제 뷰(Back/Side/Hover…)를 유추해 내려받는다
 *   3. 가격을 `가격.txt` 에 적는다 — 「가격표 비교.xlsx」에 행이 없는 상품용이다
 *
 * 폴더 규칙은 **브랜드마다 다르다.** 파서가 둘이기 때문이다.
 *   flat      아크테릭스 — 한 폴더에 색상별 이미지를 늘어놓고 파일명에서 색상을 읽는다
 *   byColour  그 밖의 브랜드 — 색상마다 폴더를 두고 `details.txt` 하나를 상품에 붙인다
 * 여기서 규칙을 새로 만들지 않는다. 이미 있는 규칙에 맞춰 적을 뿐이다.
 *
 * 값을 지어내지 않는다. 원산지·소재는 여기서 건드리지 않는다 —
 * 그건 `src/details/run.ts` 가 상품 단위로 따로 읽는다.
 */
import { judgeNewProduct, type KnownProduct } from './dedupe.ts';
import { catalogProducts } from '../stock/products.ts';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getAdapter } from '../adapters/index.ts';
import { fetchShopifyProduct, imagesByColour } from '../adapters/shopify.ts';
import { BRANDS } from '../config/brands.ts';
import { runtime } from '../config/runtime.ts';
import { tryFetchText } from '../core/fetcher.ts';
import { log } from '../core/logger.ts';
import { isAllowed, withPoliteness } from '../core/politeness.ts';
import type { BrandKey, Listing } from '../core/types.ts';
import {
  CAPTURE_FILE_PREFIX,
  type BatchItem,
  type ColourLink,
  type StockCapture,
} from '../stock/bookmarklet.ts';
import { brandFromUrl, canonicalUrl } from '../stock/import.ts';
import { looksTruncated } from '../stock/normalize.ts';

const APP_DIR = fileURLToPath(runtime.paths.app);

/**
 * 상위 프로젝트의 상품 폴더 규칙. **파서가 정한 것이고 여기서 고르는 게 아니다.**
 * 목록에 없는 브랜드는 받아 적을 자리가 없다는 뜻이라 그대로 거절한다 —
 * 아무 폴더나 만들면 임포터가 못 읽고, 오류 없이 상품이 안 생긴다.
 */
export const LAYOUT: Partial<
  Record<
    BrandKey,
    {
      root: string;
      shape: 'flat' | 'byColour' | 'coach';
      genderLevel?: false;
      /** 성별 층 대신 상품 폴더명 앞에 `Men's`·`Women's` 를 붙인다 — 룰루레몬 파서가 거기서 성별을 읽는다 */
      genderPrefix?: true;
      cdnNames?: true;
      discLevel?: true;
      /** 사진을 화면이 아니라 JSON-LD 의 색상별 `image` 에서 받는다 (jsonldColourImages) */
      jsonldGallery?: true;
      /** 색상 목록을 화면이 아니라 JSON-LD 의 **재고 있는 색상 전부**에서 만든다 (lululemonColourShots) */
      jsonldColours?: true;
    }
  >
> = {
  arcteryx: { root: '아크테릭스', shape: 'flat' },
  nobis: { root: '노비스', shape: 'byColour' },
  // 색상마다 핸들이 따로다 — 주소 하나에 색상 하나. 성별은 노비스처럼 남성·여성 폴더 층이다.
  alo: { root: '알로', shape: 'byColour' },
  /*
   * 파일명을 CDN 것 그대로 둔다. 캐나다구스 파서는 **이미지 파일명에서 스타일 코드를
   * 읽는다**("이미지 파일명이 정본이다" — parse-brands.mjs). `1.jpg` 로 바꿔 두면
   * 코드가 사라지고, 임포터가 "재고 조회 대상에서 빠진다" 고 경고한다 —
   * 상품은 화면에 올라가는데 재고가 영영 안 붙는다(실측: 5건).
   */
  canadagoose: { root: '캐나다구스', shape: 'byColour', cdnNames: true, discLevel: true },
  // 가방이라 성별 층이 없다 — 룰루레몬과 같은 모양이다.
  tumi: { root: '투미', shape: 'byColour', genderLevel: false },
  /*
   * 2026-11-07 추가 — 공식몰 URL 등록에서 받을 수 있게.
   *   룰루레몬  룰루레몬/{Men's|Women's 상품}/{색상}/   성별은 폴더명 접두사(파서 lululemonGender)
   *   폴로      폴로/{남성|여성}/{상품}/{색상}/        파일명이 `…_alternate1` · `lifestyle` 라 CDN 이름 그대로
   *   코치      코치/{상품}/{하드웨어,색상}/Details.txt  색상 폴더마다 가격·스타일 번호 (파서 parseCoach)
   */
  /*
   * 룰루레몬 색상은 JSON-LD 에서 만든다. 화면에서 걷으면 **선택된 색상 하나**만 온다 —
   * 실측(2026-11-16): 새로 받은 14개 상품 전부 1색이었는데 공식몰은 재고 있는 색상이 9~18개였다.
   */
  lululemon: { root: '룰루레몬', shape: 'byColour', genderLevel: false, genderPrefix: true, jsonldColours: true },
  /*
   * 폴로 사진은 JSON-LD 에서 받는다. 화면에서 걷으면 상단 메뉴의 광고 컷(`*_flyout_*`)이
   * 상품 컷보다 먼저 크게 잡힌다 — 실측(2026-11-15): 새로 받은 11개 상품 전부가 메뉴 사진
   * 12~21장 + 상품 컷 1장이었다. 갤러리는 늦게 불러와서 수집 시점에 크기가 0이다.
   * JSON-LD `hasVariant[].image` 는 색상마다 공식 컷 5~10장을 정확히 들고 있다.
   */
  polo: { root: '폴로', shape: 'byColour', cdnNames: true, jsonldGallery: true },
  coach: { root: '코치', shape: 'coach', genderLevel: false },
};

/**
 * 내려받아 볼 뷰. 임포터의 `VIEWS` 중 아크테릭스 CDN 이 실제로 들고 있는 것들이다.
 * 없는 뷰는 403/404 로 떨어지고 그건 오류가 아니다 — 상품마다 컷 수가 다르다.
 */
export const VIEW_SUFFIXES = [
  'Front-View',
  'Hover',
  'Back-View',
  'Side-View',
  'Fabric-Detail',
  'Hood',
  'Full-Body',
] as const;

/**
 * 임포터가 폴더명에서 성별을 읽는다. **주소와 상품명이 말한 것만 쓴다.**
 *
 * 아크테릭스는 경로가 말해 주고(`/shop/mens/`), Shopify 는 핸들에 들어 있다
 * (`alta-mens-performance-shell-jacket`). 둘 다 없으면 상품명을 본다.
 * 그래도 모르면 null 이다 — 성별을 넘겨짚으면 남성 목록에 여성복이 뜬다.
 */
/**
 * 성별 폴더 이름. 캐나다구스 아동은 나이 척도가 둘이다 (preferences #16).
 * 폴로 아동은 공식몰 분류(남아·여아·베이비)를 그대로 폴더로 쓴다 — 사이즈 척도가 셋 다 다르다.
 */
export type GenderDir =
  | '남성'
  | '여성'
  | 'KIDS(2~7years)'
  | 'KIDS(6+years)'
  | 'KIDS(boys)'
  | 'KIDS(girls)'
  | 'KIDS(baby)';

/**
 * 폴로 아동 주소의 분류 — `/kids-boys/…` · `?cgid=kids-girls` · `/kids-baby/…`.
 * 실측(2026-12-14): 아동 상품명에는 성별이 없어 받아 온 18건이 전부 '성별을 읽지 못했다' 로 떨어졌다.
 */
export function poloKidsGenderOf(url: string): GenderDir | null {
  if (!/ralphlauren\./i.test(url)) return null;
  const kind = url.match(/kids-(boys|girls|baby)\b/i)?.[1]?.toLowerCase();
  return kind ? (`KIDS(${kind})` as GenderDir) : null;
}

/**
 * 캐나다구스 스타일 코드의 접미 글자 → 성별 폴더.
 *
 * 새 주소(`/en-ca/products/murray-parka-1741m`)에는 성별 경로가 없다. 실측(2026-11-09):
 * 확장이 받아 온 18건이 전부 '성별을 읽지 못했다' 로 떨어졌는데, 그 실패가 등록 화면에
 * 안 보여 요청이 '수집 대기' 로 남았다. 접미 글자는 카탈로그 폴더와 그대로 맞는다 —
 * 1741M·2052MT 남성, 3035W·2836L·1720WB 여성, 4554K·5460K 2~7세, 4554Y·4559Y 6세 이상.
 * 끝에 숫자가 붙는 코드도 있다 — 1754W1 여성, 2062M1 남성 (실측 2026-12-14).
 */
export function canadaGooseGenderOf(url: string): GenderDir | null {
  const path = (url.split(/[?#]/)[0] ?? url).toLowerCase();
  if (!/canadagoose\.com/.test(path)) return null;
  const letter = path.match(/-\d{4}([a-z])[a-z]?\d?(?:\.html)?$/)?.[1];
  switch (letter) {
    case 'm': return '남성';
    case 'w':
    case 'l': return '여성';
    case 'k': return 'KIDS(2~7years)';
    case 'y': return 'KIDS(6+years)';
    default: return null;
  }
}

/**
 * 알로 핸들의 성별. 여성 목록에 올린 남성·공용 스타일은 핸들 끝에 `-womens` 가 붙는다
 * (`m3290r-double-take-long-sleeve-1-4-zip-monument-womens`). 그다음은 스타일 코드 첫 글자 —
 * W 여성 · M 남성. U(공용)·A(액세서리)는 여성으로 둔다(운영자 결정 2026-12-14).
 */
export function aloGenderOf(url: string): GenderDir | null {
  const path = (url.split(/[?#]/)[0] ?? url).toLowerCase();
  if (!/aloyoga\.com/.test(path)) return null;
  if (/-womens\/?$/.test(path)) return '여성';
  if (/-mens\/?$/.test(path)) return '남성';
  const letter = path.match(/\/products\/([a-z])\d{4,5}[a-z]{0,2}-/)?.[1];
  if (letter === 'm') return '남성';
  /*
   * 공용(U)·액세서리(A)는 여성으로 둔다 — 운영자 결정(2026-12-14): 알로는 여성 상품으로 들여온다.
   * 남성 라인은 코드가 M 이거나 핸들이 `-mens` 로 끝나 위에서 갈린다.
   */
  return letter ? '여성' : null;
}

export function genderDirOf(url: string, name = ''): GenderDir | null {
  const cg = canadaGooseGenderOf(url);
  if (cg) return cg;
  const alo = aloGenderOf(url);
  if (alo) return alo;
  const poloKids = poloKidsGenderOf(url);
  if (poloKids) return poloKids;
  const hay = `${url} ${name}`;
  // `/men-clothing-sweaters/` (폴로) 처럼 경로 조각이 성별로 시작하는 경우도 본다
  if (/\/womens?[/-]|\bwomen'?s\b|-womens?-/i.test(hay)) return '여성';
  if (/\/mens?[/-]|\bmen'?s\b|-mens?-/i.test(hay)) return '남성';
  return null;
}

/**
 * 대표 이미지 주소에서 뷰 접미사를 떼어 낸 기준 주소.
 *
 * `…-Stone-Red-Dk-Stone-Front-View.jpg` → `…-Stone-Red-Dk-Stone` + `.jpg`.
 * 아는 접미사가 없으면 확장자만 뗀다 — 그 경우 형제 뷰는 유추하지 않는다.
 */
export function imageBaseOf(url: string): { base: string; ext: string; known: boolean } | null {
  const m = /^(.*)(\.[a-z]+)$/i.exec(url);
  if (!m) return null;
  const [, withoutExt = '', ext = ''] = m;
  for (const v of VIEW_SUFFIXES) {
    if (withoutExt.endsWith(`-${v}`)) {
      return { base: withoutExt.slice(0, -(v.length + 1)), ext, known: true };
    }
  }
  return { base: withoutExt, ext, known: false };
}

/**
 * 색상 하나에 대해 시도할 이미지 주소들.
 *
 * 뷰 접미사가 없는 대표 이미지도 있다(`…-Sabre-SV-Jacket-Black.jpg`). 그때도 형제 뷰를
 * 붙여 본다 — 접미사가 없다고 컷이 하나뿐인 것은 아니다. 없는 뷰는 그냥 안 받아진다.
 */
export function candidateUrls(imageUrl: string): string[] {
  const parsed = imageBaseOf(imageUrl);
  if (!parsed) return [imageUrl];
  const views = VIEW_SUFFIXES.map((v) => `${parsed.base}-${v}${parsed.ext}`);
  return parsed.known ? views : [imageUrl, ...views];
}

/**
 * 저장할 파일명. **상품코드는 PDP 가 말한 값으로 바로잡는다.**
 *
 * CDN 파일명의 코드가 이 상품의 것이 아닐 때가 있다 — 실측: 아울렛 Alpha SV(X000009989)
 * 의 대표 이미지가 정가 상품 X000009899 의 컷을 가리켰다(Beta SL 도 10553↔10552).
 * 임포터는 이 파일명에서 SKU 를 읽어 재고를 붙이므로, 그대로 두면 색상은 멀쩡한데
 * 재고가 영영 안 붙는다. 이름은 우리 규칙이고, 코드의 정답은 PDP 에 있다.
 */
export function targetFileName(url: string, productCode: string | null): string {
  const name = url.split('/').pop()!;
  if (!productCode) return name;
  return name.replace(/X\d{6,}/, productCode);
}

/**
 * `가격.txt` 본문.
 *
 * 색상마다 값이 같으면 한 줄로 적는다 — 사람이 고칠 파일이라 짧을수록 낫다.
 * 아울렛은 같은 상품 안에서도 색상마다 값이 갈리므로(실측: Beta AR 420 vs 588)
 * 그때는 색상별로 적는다.
 */
export const PRICE_FILE = '가격.txt';

const PRICE_HEAD =
  '# 공식몰에서 읽은 판매가(CAD). 「가격표 비교.xlsx」에 행이 있으면 그것이 이긴다.\n' +
  '# 색상마다 값이 다르면 `색상: 448CAD` 로 적는다.\n';

export function priceFileText(
  colours: { label: string; cad: number | null }[],
  opts: { perColour?: boolean; existing?: string | null } = {},
): string | null {
  const priced = colours.filter((c) => c.cad !== null) as { label: string; cad: number }[];
  if (priced.length === 0) return opts.existing ?? null;

  /*
   * 이미 있는 파일은 **사람이 고쳤을 수 있다.** 같은 색상이 적혀 있으면 그 값을 남긴다 —
   * 다시 받아 왔다고 손으로 정한 값을 덮으면, 고쳐 둔 것이 조용히 사라진다.
   */
  const kept = (opts.existing ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  const has = (label: string) =>
    kept.some((l) => l.toLowerCase().startsWith(`${label.toLowerCase()}:`));

  const distinct = new Set(priced.map((c) => c.cad));
  const perColour = opts.perColour || distinct.size > 1 || kept.length > 0;

  if (!perColour) return `${PRICE_HEAD}${priced[0]!.cad}CAD\n`;

  const added = priced.filter((c) => !has(c.label)).map((c) => `${c.label}: ${c.cad}CAD`);
  const lines = [...kept, ...added];
  return lines.length === 0 ? null : PRICE_HEAD + lines.map((l) => `${l}\n`).join('');
}


async function download(url: string): Promise<Buffer | null> {
  if (!(await isAllowed(url))) {
    log.warn(`robots 가 막은 이미지: ${url}`);
    return null;
  }
  return withPoliteness(url, async () => {
    const res = await fetch(url, {
      headers: { 'user-agent': runtime.userAgent, accept: 'image/*' },
      signal: AbortSignal.timeout(runtime.requestTimeoutMs),
    });
    // 없는 뷰는 403/404 다. 상품마다 컷 수가 다른 것뿐이라 오류로 다루지 않는다.
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  });
}

export type IntakeResult = {
  url: string;
  /** 만들어진 폴더의 상위 프로젝트 기준 상대 경로 */
  dir: string;
  productName: string;
  productCode: string | null;
  /** `url` 은 그 색상만의 공식몰 주소다(캐나다구스 `?variant=`). 없으면 위의 `url` 이다. */
  colours: { label: string; cad: number | null; files: string[]; url?: string }[];
  skipped: string[];
  /**
   * 화면에서 본 **다른 색상의 주소**. 캐나다구스·TUMI 는 색상마다 페이지가 달라
   * 주소 하나로는 색상 하나밖에 못 받는다 — 이걸 알려 줘야 나머지를 받으러 갈 수 있다.
   */
  moreColourUrls?: ColourLink[];
  error?: string;
};

export type IntakeOptions = {
  /** 폴더명을 직접 준다. 기존 상품에 색상만 더할 때(합치기) 쓴다. */
  into?: string;
  /** 이미지·파일을 쓰지 않고 무엇을 할지만 보여 준다. */
  dryRun?: boolean;
  /** 주소·상품명으로 성별을 못 읽을 때 사람이 준다 (공식몰 URL 등록에서 고른 값). */
  gender?: '남성' | '여성';
};

/**
 * PDP 한 건을 상품 폴더로 받아 적는다.
 *
 * 이미 있는 폴더에 넣으면 **색상이 더해진다** — 같은 이름의 상품이 세대별로 따로
 * 팔릴 때(아울렛) 한 상품의 색상으로 접기 위해서다. 파일명이 SKU 를 들고 있으므로
 * 세대가 섞여도 임포터가 색상마다 옳은 상품코드를 붙인다.
 */
const fail = (url: string, error: string): IntakeResult => ({
  url, dir: '', productName: '', productCode: null, colours: [], skipped: [], error,
});

export async function intakeProduct(url: string, opts: IntakeOptions = {}): Promise<IntakeResult> {
  const brand = brandFromUrl(url);
  const layout = brand ? LAYOUT[brand] : undefined;
  if (!brand || !layout) {
    const known = Object.keys(LAYOUT).join(', ');
    return fail(url, `상품 폴더 규칙을 모르는 주소다 (받을 수 있는 브랜드: ${known})`);
  }

  let listing: Listing | null;
  try {
    listing = await getAdapter(brand).fetchListing(url, 'CA', { fresh: true });
  } catch (err) {
    return fail(url, err instanceof Error ? err.message : String(err));
  }
  if (!listing) {
    return fail(url, '상품 데이터를 얻지 못했다 (차단 또는 마크업 변경)');
  }

  if (layout.shape === 'coach') {
    const prior = opts.into ? null : await existingFolder(url, listing, join(APP_DIR, layout.root), null);
    if (prior && typeof prior !== 'string') return prior;
    const name = opts.into ?? prior ?? listing.name;
    const relDir = join(layout.root, safeName(name));
    return intakeCoach({ url, listing, relDir, absDir: join(APP_DIR, relDir), opts });
  }

  const gender = opts.gender ?? genderDirOf(url, listing.name);
  if (!gender) return fail(url, '주소와 상품명에서 성별을 읽지 못했다 — 등록할 때 성별을 골라 주십시오');

  const prior = opts.into ? null : await existingFolder(url, listing, join(APP_DIR, layout.root, gender), gender);
  if (prior && typeof prior !== 'string') return prior;
  // `7/8 Legging` · `1/4 Zip` — 상품명의 `/` 가 그대로 경로가 되면 폴더가 두 층으로 쪼개진다 (2026-12-14)
  const folder = opts.into ?? prior ?? safeName(listing.name);
  const relDir = join(layout.root, gender, folder);
  const absDir = join(APP_DIR, relDir);

  if (layout.shape === 'byColour') {
    return intakeByColour({ url, listing, relDir, absDir, opts });
  }

  /*
   * 색상마다 대표 이미지가 하나씩 온다(JSON-LD variant.image). 사이즈 행이 여러 개라
   * 같은 색상이 반복되므로 첫 값만 쓴다. 가격도 색상 단위로 갈린다.
   */
  const byColour = new Map<string, { image: string | null; cad: number | null }>();
  for (const v of listing.variants) {
    const label = v.color?.trim() || '기본';
    const seen = byColour.get(label);
    if (!seen) {
      byColour.set(label, {
        image: v.imageUrl,
        cad: v.priceMinor === null ? null : v.priceMinor / 100,
      });
      continue;
    }
    if (!seen.image && v.imageUrl) seen.image = v.imageUrl;
    if (seen.cad === null && v.priceMinor !== null) seen.cad = v.priceMinor / 100;
  }

  /*
   * 이미 이미지가 있는 폴더에 넣는 것이면 **합치기**다. 그때 가격은 색상별로 적는다 —
   * 한 줄짜리 상품 가격을 쓰면 원래 있던 색상들 값까지 이 값으로 덮인다.
   */
  const merging = (await readdir(absDir).catch(() => [])).some((f) =>
    /\.(avif|jpe?g|png|webp)$/i.test(f),
  );

  const result: IntakeResult = {
    url,
    dir: relDir,
    productName: listing.name,
    productCode: listing.productCode,
    colours: [],
    skipped: [],
  };

  if (!opts.dryRun) await mkdir(absDir, { recursive: true });

  for (const [label, info] of byColour) {
    const files: string[] = [];
    if (!info.image) {
      result.skipped.push(`${label}: 이미지 주소 없음`);
    } else if (opts.dryRun) {
      files.push(...candidateUrls(info.image).map((u) => targetFileName(u, listing.productCode)));
    } else {
      for (const candidate of candidateUrls(info.image)) {
        const buf = await download(candidate);
        if (!buf) continue;
        const name = targetFileName(candidate, listing.productCode);
        await writeFile(join(absDir, name), buf);
        files.push(name);
      }
      if (files.length === 0) result.skipped.push(`${label}: 이미지를 하나도 못 받았다`);
    }
    result.colours.push({ label, cad: info.cad, files });
  }

  const target = join(absDir, PRICE_FILE);
  const existing = await readFile(target, 'utf8').catch(() => null);
  const priceText = priceFileText(
    result.colours.map((c) => ({ label: c.label, cad: c.cad })),
    { perColour: merging, existing },
  );
  if (priceText && !opts.dryRun && priceText !== existing) await writeFile(target, priceText);

  return result;
}

// ---------------------------------------------------------------------------
// 색상 폴더 규칙 (코치·폴로·룰루레몬·캐나다구스·노비스)
// ---------------------------------------------------------------------------

/** HTML 설명을 사람이 읽을 줄글로 편다. 태그만 걷어내고 문장은 건드리지 않는다. */
export function plainText(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '\n· ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * 알로 PDP 의 FIT · FABRICATION. 상품 JSON(body_html)에는 설명만 있고, 이 둘은 페이지에
 * 박힌 `attribs: {"fabrication": "…\\n…", "fit": "…"}` 객체에만 있다 (실측 2026-12-14, 22개 상품 모두).
 */
export function aloAttribsOf(html: string): { fit: string[]; fabrication: string[] } {
  const empty = { fit: [], fabrication: [] };
  const at = html.indexOf('attribs: {');
  if (at < 0) return empty;
  // 중괄호 짝을 세어 객체 하나만 잘라 낸다 (문자열 안의 괄호는 건너뛴다)
  const start = html.indexOf('{', at);
  let depth = 0;
  let inStr = false;
  let end = -1;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      end = i;
      break;
    }
  }
  if (end < 0) return empty;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(html.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return empty;
  }
  const lines = (v: unknown) =>
    typeof v === 'string'
      ? v.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
      : [];
  return { fit: lines(obj.fit), fabrication: lines(obj.fabrication) };
}

/** 알로 PDP HTML. 한 번 받아 FIT·FABRICATION 과 색상 목록 둘 다에 쓴다 (같은 페이지를 두 번 받지 않는다). */
const aloPages = new Map<string, Promise<string | null>>();
function aloPage(url: string): Promise<string | null> {
  const page = url.split(/[?#]/)[0]!;
  let hit = aloPages.get(page);
  if (!hit) {
    hit = (async () => {
      if (!(await isAllowed(page))) return null;
      const res = await withPoliteness(page, () => tryFetchText(page, { fresh: true }));
      return res?.body ?? null;
    })();
    aloPages.set(page, hit);
  }
  return hit;
}

async function aloFitFabrication(url: string): Promise<{ fit: string[]; fabrication: string[] }> {
  const html = await aloPage(url);
  return html ? aloAttribsOf(html) : { fit: [], fabrication: [] };
}

const kebab = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * 알로는 **색상마다 상품(핸들)이 따로다** — `w5766r-7-8-high-waist-airlift-legging-black` 과
 * `…-espresso` 는 서로 다른 Shopify 상품이고, 상품 JSON 에는 제 색상 하나만 있다.
 * 주소 하나만 받으면 색상도 하나뿐이다 (실측 2026-12-14: 19색 중 1색).
 * 다른 색 주소를 따로 등록하면 같은 상품으로 판정돼 '이미 등록됨' 으로 거절된다.
 *
 * 색상 선택 칸의 목록은 페이지에 `{"name":"Espresso","handle":"…","id":"gid://shopify/Product/…"}`
 * 로 박혀 있다. 같은 줄기의 핸들만 남긴다 — 스타일 코드는 색상마다 다를 수 있다
 * (Espresso·Navy 는 `w51314r-`). 줄기 = 핸들에서 스타일 코드와 색상 이름을 뗀 것.
 * Length(7/8 · FULL) 는 다른 상품이라 여기 없다 — 길이가 다르면 따로 등록한다.
 */
export function aloSwatchesOf(html: string, currentUrl: string): { name: string; handle: string }[] {
  const current = currentUrl.split(/[?#]/)[0]!.match(/\/products\/([a-z0-9-]+)/)?.[1];
  if (!current) return [];
  const all = new Map<string, string>();
  for (const m of html.matchAll(/\{"name":"((?:[^"\\]|\\.)+)","handle":"([a-z0-9-]+)","id":"gid:/g)) {
    if (!all.has(m[2]!)) all.set(m[2]!, JSON.parse(`"${m[1]}"`) as string);
  }
  const stem = (handle: string, name: string) =>
    handle.replace(/^[a-z]\d{4,5}[a-z]{0,2}-/, '').replace(new RegExp(`-${kebab(name)}(?:-\\d+)?$`), '');
  const mine = all.get(current);
  if (!mine) return [];
  const want = stem(current, mine);
  return [...all]
    .filter(([handle, name]) => stem(handle, name) === want)
    .map(([handle, name]) => ({ name, handle }));
}

/**
 * 상품 폴더의 `details.txt`.
 *
 * 파서(`scripts/parse-brands.mjs`)가 읽는 것은 셋이다 — 설명, `Style Number`,
 * 그리고 **맨 끝의 `<n>CAD`**. 나머지 줄은 사람이 보는 값이다.
 *
 * 소재·취급주의·원산지는 **여기서 지어내지 않는다.** 공식몰이 말하지 않으면 빈칸으로
 * 두고, 빈칸이면 고시 항목이 덜 차 게시가 막힌다 — 그게 맞는 동작이다 (CLAUDE.md 규칙 5).
 */
export function detailsFileText(p: {
  description: string;
  styleNo: string | null;
  cad: number | null;
  /** 알로 PDP 의 FIT · FABRICATION 목록 (줄 단위). 없으면 빈 배열. */
  fit?: string[];
  fabrication?: string[];
}): string {
  const parts = [p.description.trim()];
  if (p.fit?.length) parts.push(`Fit\n${p.fit.join('\n')}`);
  if (p.fabrication?.length) parts.push(`Fabrication\n${p.fabrication.join('\n')}`);
  if (p.styleNo) parts.push(`Style Number\n${p.styleNo}`);
  parts.push(
    '# 아래는 사람이 채운다 — 공식몰이 말하지 않는 값이다 (CLAUDE.md 규칙 5)\n' +
      '# ORIGIN\n# Made in ____',
  );
  if (p.cad !== null) parts.push(`${p.cad}CAD`);
  return `${parts.filter(Boolean).join('\n\n')}\n`;
}

/**
 * 캡처한 주소를 **실제로 받을 주소들**로 넓힌다.
 *
 * 화면에 걸린 주소가 곧 원본은 아니다. TUMI 는 Scene7 을 쓰는데 갤러리 주소가
 * `?wid=480` 이라 480x583·32KB 짜리가 온다 — 상세 이미지로 쓸 수 없는 크기다.
 * 같은 주소에 wid=2000 을 주면 2000x2429·677KB 가 온다(실측).
 *
 * 곁뷰도 파일명 규칙으로 있다. 화면 갤러리에는 대표 컷 하나만 크게 걸리고 나머지는
 * 200px 미만 썸네일이라 걷히지 않는데, `_main` 옆의 `_alt1`…`_alt5` 가 실재한다
 * (실측 3개 상품 모두 200, `_alt6` 부터 403). 없는 뷰는 403 이고 오류가 아니다.
 */
const SCENE7_WIDTH = 2000;

export function imageRenditions(src: string): string[] {
  let u: URL;
  try {
    u = new URL(src);
  } catch {
    return [src];
  }
  /*
   * 캐나다구스는 이미지가 **문서 기준 상대 경로**로 걸려 있다. 그대로 절대주소를
   * 만들면 상품 페이지 밑으로 붙어 302 만 돌아온다 — 실측: 5건 전부 0장이었다.
   *   걷은 것    www.canadagoose.com/ca/en/pr/q_auto/v1753385213/product-image/3802WT_9394_fsph.jpg
   *   있는 곳    images.canadagoose.com/image/upload/q_auto/v1753385213/product-image/…  (200, 71KB)
   * 파일 이름은 그대로 두고 옮겨 붙일 자리만 바로잡는다. 이미 올바른 주소면 같은 값이 나온다.
   */
  if (/(^|\.)canadagoose\.com$/i.test(u.host)) {
    const m = /\/((?:[a-z]{1,2}_[^/]+\/)*v\d+\/product-image\/[^/]+)$/.exec(u.pathname);
    return m ? [`https://images.canadagoose.com/image/upload/${m[1]}`] : [src];
  }

  /*
   * 룰루레몬은 크기 옵션을 떼면 원본(1800×2160)이 온다 — 지금 카탈로그 컷과 같은 크기다.
   * 갤러리에 걸린 주소는 `?size=…` 로 줄어 있다.
   */
  if (/^images\.lululemon\.com$/i.test(u.host)) return [`${u.origin}${u.pathname}`];

  /*
   * 폴로는 wid 만 주면 정사각으로 패딩된다(1613×1613). 기존 컷과 같은 4:5(1613×2016)를
   * 받으려면 hei 를 함께 준다 — 실측 2026-11-07.
   * **`fit=crop,1` 이 없으면 그 4:5 틀 안에 흰 여백을 둘러 맞춘다** — 실측(2026-11-16): 그렇게 받은
   * 387장 전부 사방이 순백(255)이라 카드에서 사진이 액자처럼 보였다. crop 이면 테두리 없이 꽉 찬다.
   */
  if (/^dtcralphlauren\.scene7\.com$/i.test(u.host)) return [`${u.origin}${u.pathname}?wid=1613&hei=2016&fit=crop,1`];

  if (!/(^|\.)scene7\.com$/i.test(u.host)) return [src];

  /*
   * hei 를 같이 주면 그 상자에 맞춰 비율이 깨진다. qlt·fmt 도 뗀다 —
   * fmt=webp 를 요구하면 `.jpg` 로 저장하는 파일명과 어긋난다.
   */
  u.searchParams.set('wid', String(SCENE7_WIDTH));
  for (const k of ['hei', 'qlt', 'fmt']) u.searchParams.delete(k);

  const m = /^(.*)_main$/.exec(u.pathname);
  if (!m) return [u.href];

  const out = [u.href];
  for (let i = 1; i <= 6; i += 1) {
    const alt = new URL(u.href);
    alt.pathname = `${m[1]}_alt${i}`;
    out.push(alt.href);
  }
  return out;
}

/**
 * 상품 컷이 아닌 것. 수집기도 거르지만(READ_GALLERY 의 JUNK) **이미 받아 둔 캡처**에는
 * 남아 있다 — 실측: TUMI 3건에 "이미지 없음" 자리표시가 상품 컷과 나란히 실려 왔다.
 * 받아서 폴더에 넣으면 그대로 상세에 깨진 그림으로 뜬다.
 */
const JUNK_IMAGE = /(image-not-found|no-?image|coming-?soon|placeholder|sprite|logo|favicon|flyout|_vid\.(?:jpe?g|png|webp)$)/i;

/**
 * 폴로 컷 하나에서 **같은 색상의 나머지 컷** 주소를 만든다. JSON-LD 가 없는 페이지용이다.
 *
 * 실측(2026-11-15): Bi-Swing Jacket(1594)은 상품 JSON-LD 가 없고, 화면에서 걷힌 상품 컷은
 * `s7-5461_alternate10` 한 장뿐이었다. JSON-LD 가 있는 폴로 상품은 색상마다 같은 이름 짝
 * (`lifestyle` · `alternate1/3/4/10`)을 쓴다. 없는 컷은 404 로 떨어지고 받지 않는다.
 */
export function poloSiblingCuts(src: string): string[] {
  const m = /^(https:\/\/dtcralphlauren\.scene7\.com\/is\/image\/PoloGSI\/s7-[A-Za-z0-9]+)_(?:alternate\d+|lifestyle)(?:\?.*)?$/.exec(src);
  if (!m) return [src];
  return ['lifestyle', 'alternate1', 'alternate3', 'alternate4', 'alternate10'].map((k) => `${m[1]}_${k}`);
}

/**
 * JSON-LD 가 말하는 **그 색상의** 상품 컷. 없으면 빈 배열이고 지어내지 않는다.
 *
 * 폴로 `ProductGroup.hasVariant[]` 는 (색상, 사이즈) 옵션마다 `color` 와 `image[]` 를 싣는다.
 * 같은 색상의 옵션은 같은 사진을 가지므로 처음 맞는 것을 쓴다. 대소문자만 무시한다 —
 * 비슷한 이름(`Navy` / `Navy Heather`)을 같은 색으로 보면 다른 색 사진이 들어간다.
 */
export function jsonldColourImages(jsonld: readonly string[], colour: string | null): string[] {
  const want = (colour ?? '').trim().toLowerCase();
  if (!want) return [];
  for (const raw of jsonld) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const graph = (parsed as { '@graph'?: unknown[] })?.['@graph'];
    const nodes = Array.isArray(graph) ? graph : Array.isArray(parsed) ? parsed : [parsed];
    for (const n of nodes as Array<Record<string, unknown>>) {
      if (!n || typeof n !== 'object' || !Array.isArray(n.hasVariant)) continue;
      for (const v of n.hasVariant as Array<Record<string, unknown>>) {
        if (String(v?.color ?? '').trim().toLowerCase() !== want) continue;
        const imgs = (Array.isArray(v.image) ? v.image : v.image ? [v.image] : []).filter(
          (u): u is string => typeof u === 'string' && /^https?:\/\//.test(u),
        );
        if (imgs.length) {
          const seen = new Set<string>();
          return imgs.filter((u) => {
            const k = u.split('?')[0]!;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        }
      }
    }
  }
  return [];
}

/** 공식몰이 색상 이름 뒤에 붙이는 배지(`Black, New`). 색상 이름이 아니다 — 남기면 재고의 `Black` 과 안 맞는다 */
export const stripColourBadge = (colour: string) => colour.replace(/,\s*New\s*$/i, '').trim();

/** 룰루레몬 상품 컷 한 색상에 시도하는 최대 장수. 없는 번호는 자리표시 그림이 온다(isPlaceholderImage) */
const LULULEMON_MAX_CUTS = 8;

/**
 * 룰루레몬 — JSON-LD 의 **재고 있는 색상 전부**를 색상 컷 묶음으로 만든다.
 *
 * `hasVariant[]` 는 (색상, 사이즈)마다 하나이고 단종 색상까지 다 싣는다(Flow Y Bra 81색 중 재고 18색).
 * 재고(`InStock`)가 하나라도 있는 색상만 쓴다 — 못 파는 색상을 등록하면 화면에 품절만 늘어난다.
 *
 * 사진 주소는 JSON-LD 에 색상 없이 온다(`LW2CRHS_1`). CDN 이름 규칙은 `{스타일}_{색상코드}_{n}` 이고
 * 색상코드는 그 옵션 주소의 `color=` 다 — 다섯 자리면 앞에 0 을 붙인다(31382 → 031382, 0001 은 그대로).
 * 실측(2026-11-16) 40색 전부 실제 컷이 왔다. 한 색상에 스타일이 여럿이면 화면 컷과 같은 스타일을 고른다.
 *
 * 가격은 색상마다 다르다(세일 색상 29~44 CAD, 정상 54 CAD) — 그 색상의 재고 옵션 가격 중 높은 값.
 */
/**
 * 캐나다구스(Shopify) — 주소 하나에서 **같은 디스크의 재고 있는 색상 전부**를 만든다.
 *
 * 색상은 `?variant=` 만 다르다. 확장은 열린 색상의 갤러리만 걷어 오므로, 그대로 두면 주소 하나에
 * 색상 하나다 — 실측(2026-12-13): Grandview Tonal Disc 를 넣었더니 3색 중 Burnt Vermillion 만 왔다.
 * 그런데 JSON-LD `hasVariant` 에 색상 전부가 있다(`Grandview Cropped Jacket - Carmine Red 9839 / XS`).
 *
 * 다른 색상의 사진은 **열린 색상의 파일명에서 색상 번호만 바꾼다** —
 * `2266WT_9601_on_back_01.jpg` → `2266WT_9839_on_back_01.jpg` (CDN 실측 200). 그 색상에 없는 컷은
 * 404 로 떨어지고 받지 않는다. JSON-LD 의 그 색상 대표 컷은 늘 넣는다.
 *
 * 품절뿐인 색상은 받지 않는다 — 팔 수 없는 색상을 올리지 않는다(룰루레몬과 같다).
 */
export function canadaGooseColourShots(
  jsonld: readonly string[],
  code: string,
  page: readonly { colour: string | null; images: string[] }[],
): { colour: string; images: string[]; cad: number | null; url: string | null }[] {
  type Row = { colour: string; no: string; image: string | null; url: string | null; inStock: boolean; cad: number | null };
  const rows: Row[] = [];
  for (const raw of jsonld) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    for (const n of nodes as Array<Record<string, unknown>>) {
      if (!/ProductGroup/.test(String(n?.['@type'] ?? ''))) continue;
      for (const v of (n.hasVariant ?? []) as Array<Record<string, unknown>>) {
        // `Grandview Cropped Jacket - Carmine Red 9839 / XS`
        const m = String(v?.name ?? '').match(/ - (.+?) (\d{3,5}) \/ /);
        if (!m) continue;
        const offer = (Array.isArray(v.offers) ? v.offers[0] : v.offers) as Record<string, unknown> | undefined;
        const price = Number(offer?.price);
        rows.push({
          colour: m[1]!.trim(),
          no: m[2]!,
          image: typeof v.image === 'string' ? v.image : null,
          url: typeof offer?.url === 'string' ? offer.url : null,
          inStock: /InStock|LimitedAvailability/i.test(String(offer?.availability ?? '')),
          cad: String(offer?.priceCurrency ?? '').toUpperCase() === 'CAD' && Number.isFinite(price) && price > 0 ? price : null,
        });
      }
    }
  }
  if (rows.length === 0) return [];

  const prefix = `${code.toUpperCase()}_`;
  const pageImages = page.flatMap((g) => g.images).filter((u) => (u.split('/').pop() ?? '').toUpperCase().startsWith(prefix));
  const pageNo = pageImages.map((u) => (u.split('/').pop() ?? '').match(/^[A-Z0-9]+_(\d{3,5})_/i)?.[1]).find(Boolean) ?? null;

  const out = new Map<string, { colour: string; images: string[]; cad: number | null; url: string | null }>();
  for (const r of rows) {
    const seen = out.get(r.no);
    if (seen) {
      if (r.inStock && !seen.url) seen.url = r.url;
      continue;
    }
    if (!rows.some((x) => x.no === r.no && x.inStock)) continue;
    const swapped = pageNo
      ? pageImages.map((u) => u.replace(`${prefix}${pageNo}_`, `${prefix}${r.no}_`).replace(/([?&])v=\d+&?/, '$1'))
      : [];
    // 같은 컷이 두 주소로 올 수 있다(JSON-LD 대표 컷 · 바꾼 갤러리 첫 컷) — 파일명으로 한 장만 둔다
    const fileOf = (u: string) => (u.split('/').pop() ?? '').split('?')[0]!.toUpperCase();
    const merged = [...swapped, ...(r.image ? [r.image] : [])];
    const images =
      r.no === pageNo ? pageImages : merged.filter((u, i) => merged.findIndex((x) => fileOf(x) === fileOf(u)) === i);
    const firstInStock = rows.find((x) => x.no === r.no && x.inStock);
    out.set(r.no, { colour: r.colour, images, cad: firstInStock?.cad ?? r.cad, url: firstInStock?.url ?? r.url });
  }
  return [...out.values()];
}

export function lululemonColourShots(
  jsonld: readonly string[],
  pageImages: readonly string[] = [],
): { colour: string; cad: number | null; images: string[] }[] {
  const pageStyles = new Set(
    pageImages.map((u) => /\/lululemon\/([A-Z0-9]+)_/i.exec(u)?.[1]).filter((s): s is string => !!s),
  );
  const byColour = new Map<string, { code: string; styles: string[]; cad: number | null }>();
  for (const raw of jsonld) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const graph = (parsed as { '@graph'?: unknown[] })?.['@graph'];
    const nodes = Array.isArray(graph) ? graph : Array.isArray(parsed) ? parsed : [parsed];
    for (const n of nodes as Array<Record<string, unknown>>) {
      if (!n || typeof n !== 'object' || !Array.isArray(n.hasVariant)) continue;
      for (const v of n.hasVariant as Array<Record<string, unknown>>) {
        const colour = stripColourBadge(String(v?.color ?? ''));
        const offers = (Array.isArray(v.offers) ? v.offers : v.offers ? [v.offers] : []) as Array<Record<string, unknown>>;
        const inStock = offers.filter((o) => /InStock/i.test(String(o?.availability ?? '')));
        if (!colour || inStock.length === 0) continue;
        let code: string | null = null;
        try {
          code = new URL(String(v.url ?? '')).searchParams.get('color');
        } catch {
          /* 주소가 없으면 사진을 못 만든다 — 아래에서 거른다 */
        }
        const style = /\/lululemon\/([A-Z0-9]+)_\d+$/i.exec(String(v.image ?? ''))?.[1];
        if (!code || !/^\d+$/.test(code) || !style) continue;
        const prices = inStock.map((o) => Number(o.price)).filter((p) => Number.isFinite(p) && p > 0);
        const cur = byColour.get(colour) ?? { code, styles: [], cad: null };
        if (!cur.styles.includes(style)) cur.styles.push(style);
        if (prices.length) cur.cad = Math.max(cur.cad ?? 0, ...prices);
        byColour.set(colour, cur);
      }
    }
  }
  return [...byColour].map(([colour, c]) => {
    const style = c.styles.find((s) => pageStyles.has(s)) ?? c.styles[0]!;
    const code = c.code.length === 5 ? `0${c.code}` : c.code;
    const images = Array.from(
      { length: LULULEMON_MAX_CUTS },
      (_, i) => `https://images.lululemon.com/is/image/lululemon/${style}_${code}_${i + 1}`,
    );
    return { colour, cad: c.cad, images };
  });
}

/**
 * CDN 이 없는 컷 대신 돌려주는 자리표시 그림인가. 룰루레몬은 없는 번호에도 200 과 2,434바이트
 * 회색 그림을 준다(실측 2026-11-16). 실제 상품 컷은 원본 크기라 100KB 를 넘는다.
 */
export const isPlaceholderImage = (buf: Buffer) => buf.length < 8_000;

/**
 * 색상 폴더에 **지난 회차가 남긴 번호 파일**을 지운다.
 *
 * 이미지를 다시 받으면 `1.jpg` 부터 덮어쓰는데, 이번에 덜 받으면 지난번 뒷번호가
 * 그대로 남는다 — 실측: 자리표시를 거르게 고친 뒤 TUMI 폴더에 `7.jpg` (깨진 그림)가
 * 남아 상세 마지막 컷으로 들어갔다. 조용히 남는 쪽이라 눈치채기 어렵다.
 *
 * 지우는 건 `1.jpg` 처럼 **우리가 붙인 이름뿐**이다. 사람이 손으로 넣어 둔 파일은
 * 이름이 다르므로 건드리지 않는다.
 */
export { clearNumbered as clearNumberedForTest };

async function clearNumbered(dir: string): Promise<void> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return;
  }
  await Promise.all(
    names
      .filter((n) => /^\d+\.[a-z0-9]{2,4}$/i.test(n))
      .map((n) => rm(join(dir, n), { force: true })),
  );
}

/** 확장자. CDN 주소가 쿼리를 달고 오므로 떼고 본다. */
const extOf = (url: string) => {
  const m = /\.([a-z0-9]{3,4})(?:$|\?)/i.exec(url.split('/').pop() ?? '');
  return m?.[1]?.toLowerCase() ?? 'jpg';
};

/**
 * 색상마다 폴더를 만들고 이미지를 순서대로 받는다.
 *
 * 파일명은 `1.jpg` 부터다. 파서가 **파일명 끝의 숫자로 정렬**하므로(폴로·룰루레몬과
 * 같은 규칙) 이렇게 두어야 대표 컷이 맨 앞에 온다. CDN 이름을 그대로 쓰면
 * `Alta-clover-11` 이 `Alta-clover-7` 보다 앞서는 식으로 순서가 뒤집힌다.
 */
async function intakeByColour(ctx: {
  url: string;
  listing: Listing;
  relDir: string;
  absDir: string;
  opts: IntakeOptions;
}): Promise<IntakeResult> {
  const { url, listing, relDir, absDir, opts } = ctx;

  const product = await fetchShopifyProduct(url, { fresh: true });
  if (!product) return fail(url, '상품 JSON 을 읽지 못했다');

  const gallery = imagesByColour(product);

  /** 색상별 가격. 사이즈가 여러 줄이라 색상마다 첫 값만 본다. */
  const cadOf = new Map<string, number>();
  for (const v of listing.variants) {
    const label = v.color?.trim() || '기본';
    if (v.priceMinor !== null && !cadOf.has(label)) cadOf.set(label, v.priceMinor / 100);
  }

  const result: IntakeResult = {
    url,
    dir: relDir,
    productName: listing.name,
    productCode: listing.productCode,
    colours: [],
    skipped: [],
  };

  /** 색상 하나를 받는다. `colourUrl` 은 색상마다 주소가 따로인 브랜드(알로)에서만 준다. */
  const saveColour = async (colour: string, images: string[], cad: number | null, colourUrl?: string) => {
    // `Emerald Isle/White` → `Emerald Isle,White` — `/` 가 하위 폴더를 만들지 않게 (코치와 같은 규칙)
    const label = coachColourFolder(colour) || '기본';
    const colourDir = join(absDir, label);
    const files: string[] = [];

    if (images.length === 0) {
      result.skipped.push(`${label}: 이미지가 없다`);
    } else if (opts.dryRun) {
      files.push(...images.map((src, i) => `${i + 1}.${extOf(src)}`));
    } else {
      await mkdir(colourDir, { recursive: true });
      await clearNumbered(colourDir);
      for (const [i, src] of images.entries()) {
        const buf = await download(src);
        if (!buf) continue;
        const name = `${files.length + 1}.${extOf(src)}`;
        await writeFile(join(colourDir, name), buf);
        files.push(name);
      }
      if (files.length === 0) result.skipped.push(`${label}: 이미지를 하나도 못 받았다`);
    }

    result.colours.push({ label, cad, files, ...(colourUrl ? { url: colourUrl } : {}) });
  };

  const isAlo = /aloyoga\.com/.test(url);
  for (const [colour, images] of gallery) {
    await saveColour(colour, images, cadOf.get(colour) ?? null, isAlo ? url.split(/[?#]/)[0] : undefined);
  }

  if (isAlo) await intakeAloSiblings(url, result, saveColour);

  /*
   * `details.txt` 는 **덮어쓰지 않는다.** 사람이 원산지·소재를 적어 넣는 파일이라,
   * 다시 받아 왔다고 갈아엎으면 채워 둔 값이 통째로 사라진다.
   */
  const target = join(absDir, 'details.txt');
  const exists = await readFile(target, 'utf8').then(() => true).catch(() => false);
  if (!exists && !opts.dryRun) {
    await mkdir(absDir, { recursive: true });
    await writeFile(
      target,
      detailsFileText({
        description: plainText(product.description),
        styleNo: listing.productCode,
        cad: result.colours.find((c) => c.cad !== null)?.cad ?? null,
        ...(/aloyoga\.com/.test(url) ? await aloFitFabrication(url) : {}),
      }),
    );
  } else if (exists) {
    log.info(`  details.txt 는 이미 있어 두었다: ${join(relDir, 'details.txt')}`);
  }

  return result;
}

/**
 * 알로의 나머지 색상을 받는다 (aloSwatchesOf). 상품 폴더·details.txt 는 하나를 같이 쓰고,
 * 색상 폴더마다 그 색상 페이지 주소를 남긴다 — 재고 수집이 색상마다 다른 페이지를 열어야 한다.
 *
 * **가격이 다른 색상은 받지 않는다.** 카탈로그는 알로 상품 하나에 가격 하나(details.txt)라,
 * 비싼 색상을 섞으면 그 색상을 원가보다 싸게 판다. 건너뛴 사유는 결과에 남긴다.
 */
async function intakeAloSiblings(
  url: string,
  result: IntakeResult,
  saveColour: (colour: string, images: string[], cad: number | null, colourUrl?: string) => Promise<void>,
): Promise<void> {
  const html = await aloPage(url);
  if (!html) {
    result.skipped.push('다른 색상: 페이지를 읽지 못해 이 색상만 받았다');
    return;
  }
  const u = new URL(url);
  const base = u.origin + (u.pathname.match(/^\/[a-z]{2}-[a-z]{2}\//)?.[0] ?? '/');
  const current = u.pathname.match(/\/products\/([a-z0-9-]+)/)?.[1];
  const mainCad = result.colours.find((c) => c.cad !== null)?.cad ?? null;
  const have = new Set(result.colours.map((c) => c.label));
  for (const { name, handle } of aloSwatchesOf(html, url)) {
    if (handle === current) continue;
    const colourUrl = `${base}products/${handle}`;
    const product = await fetchShopifyProduct(colourUrl, { fresh: true });
    if (!product) {
      result.skipped.push(`${name}: 상품 JSON 을 읽지 못했다 (${colourUrl})`);
      continue;
    }
    const cents = product.variants?.find((v) => typeof v.price === 'number')?.price ?? null;
    const cad = cents === null ? null : cents / 100;
    if (mainCad !== null && cad !== mainCad) {
      result.skipped.push(`${name}: 가격이 달라 받지 않았다 (CA$${cad ?? '?'} ≠ CA$${mainCad}) — ${colourUrl}`);
      continue;
    }
    for (const [colour, images] of imagesByColour(product)) {
      const label = coachColourFolder(colour) || '기본';
      if (have.has(label)) continue; // 같은 색상 이름이 두 핸들에 있으면 먼저 받은 것을 둔다
      have.add(label);
      await saveColour(colour, images, cad, colourUrl);
    }
  }
}

/**
 * 코치 상품 폴더. **색상 폴더마다 `Details.txt`** 가 있고 거기서 가격·스타일 번호를 읽는다
 * (scripts/parse-brands.mjs parseCoach). 폴더명은 `하드웨어,색상` — 파서가 하드웨어를 떼고
 * 색상만 남긴다. 공식몰 표기 `Brass/Maple` 을 그대로 옮긴 것이다.
 *
 * 이미지는 Scene7 의 뷰 번호다. 공식몰 주소는 대표 컷(`…_a0`) 하나뿐이라 형제 뷰를
 * 번호로 찾는다. 지금 카탈로그에 실제로 쓰인 번호만 시도하고, 없는 뷰는 403 이라 건너뛴다.
 * 크기는 기존 컷과 같은 1000px webp.
 */
export const COACH_VIEWS = ['a0', 'a3', 'a5', 'a6', 'a8', 'a10', 'a21', 'a61', 'a62', 'a88', 'a91', 'a92', 'a99'];

/** `Brass/Maple` → `Brass,Maple`. 폴더명에 쓸 수 없는 문자는 뺀다 */
export function coachColourFolder(colour: string): string {
  return safeName(colour.split('/').map((s) => s.trim()).filter(Boolean).join(','));
}

/** 대표 컷 주소에서 뷰 주소들. `…/ccu00_b4mpl_a0` → `…/ccu00_b4mpl_a3?fmt=webp&wid=1000` … */
export function coachViewUrls(imageUrl: string): { url: string; file: string }[] {
  const u = new URL(imageUrl);
  const m = /^(.*\/)([^/]+?)_a\d+$/.exec(u.pathname);
  if (!m) return [{ url: `${u.origin}${u.pathname}?fmt=webp&wid=1000`, file: `${u.pathname.split('/').pop()}.webp` }];
  return COACH_VIEWS.map((v) => ({
    url: `${u.origin}${m[1]}${m[2]}_${v}?fmt=webp&wid=1000`,
    file: `${m[2]}_${v}.webp`,
  }));
}

async function intakeCoach(ctx: {
  url: string;
  listing: Listing;
  relDir: string;
  absDir: string;
  opts: IntakeOptions;
}): Promise<IntakeResult> {
  const { url, listing, relDir, absDir, opts } = ctx;
  const result: IntakeResult = {
    url,
    dir: relDir,
    productName: listing.name,
    productCode: listing.productCode,
    colours: [],
    skipped: [],
  };

  // 색상마다 첫 값만 — 사이즈 행이 여러 개일 수 있다
  const byColour = new Map<string, { image: string | null; cad: number | null }>();
  for (const v of listing.variants) {
    const label = v.color?.trim() || '기본';
    const seen = byColour.get(label);
    if (!seen) byColour.set(label, { image: v.imageUrl, cad: v.priceMinor === null ? null : v.priceMinor / 100 });
    else if (!seen.image && v.imageUrl) seen.image = v.imageUrl;
  }

  for (const [label, info] of byColour) {
    const folder = coachColourFolder(label);
    const colourDir = join(absDir, folder);
    const files: string[] = [];
    if (!info.image) {
      result.skipped.push(`${label}: 이미지 주소 없음`);
    } else if (opts.dryRun) {
      files.push(...coachViewUrls(info.image).map((v) => v.file));
    } else {
      await mkdir(colourDir, { recursive: true });
      for (const v of coachViewUrls(info.image)) {
        const buf = await download(v.url);
        if (!buf) continue;
        await writeFile(join(colourDir, v.file), buf);
        files.push(v.file);
      }
      if (files.length === 0) result.skipped.push(`${label}: 이미지를 하나도 못 받았다`);

      // 사람이 소재·치수를 적어 넣는 파일이라 덮어쓰지 않는다
      const details = join(colourDir, 'Details.txt');
      const exists = await readFile(details, 'utf8').then(() => true).catch(() => false);
      if (!exists && files.length > 0) {
        await writeFile(details, detailsFileText({ description: 'Product Details', styleNo: listing.productCode, cad: info.cad }));
      }
    }
    result.colours.push({ label: folder, cad: info.cad, files });
  }
  return result;
}

// ---------------------------------------------------------------------------
// 확장이 걷어 온 캡처에서 상품 폴더 만들기
// ---------------------------------------------------------------------------

/**
 * 서버가 페이지를 못 여는 브랜드(캐나다구스·TUMI)를 위한 경로.
 *
 * 봇 방어가 상품 페이지를 막아도 **이미지 CDN 은 막지 않는다**
 * (실측 2026-09-01: images.canadagoose.com 은 일반 요청에 200 을 준다).
 * 그래서 확장이 사람의 브라우저에서 **주소만** 걷어 오고, 내려받는 일은 서버가 한다 —
 * 캡처 파일이 가벼워지고, 지연·백오프 같은 예의도 한곳에서만 지키면 된다.
 *
 * 이미지는 한 번만 받으면 되는 값이다. 확장은 `신규상품.txt` 에 적힌 페이지에서만
 * 갤러리를 걷고, 그 상품이 카탈로그에 들어오면 다음 빌드에서 저절로 빠진다.
 */
export type CaptureIntakeOptions = {
  /** 캡처 파일이 있는 디렉터리 (보통 다운로드 폴더) */
  dir: string;
  /** 중복 판정에 쓸 등록 상품. 없으면 카탈로그 + 관리자 화면 상품(catalogProducts). 시험용. */
  known?: readonly KnownProduct[];
  /** 주소·이름으로 성별을 못 읽을 때 사람이 준다. */
  gender?: '남성' | '여성';
  dryRun?: boolean;
};

/** JSON-LD 에서 상품 이름·설명·가격·코드를 꺼낸다. 없으면 null 이고 지어내지 않는다. */
export function productFactsOf(jsonld: string[], title: string): {
  name: string;
  description: string;
  cad: number | null;
  code: string | null;
} {
  let name = '';
  let description = '';
  let cad: number | null = null;
  let code: string | null = null;

  for (const raw of jsonld) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const graph = (parsed as { '@graph'?: unknown[] })?.['@graph'];
    const nodes = Array.isArray(graph) ? graph : Array.isArray(parsed) ? parsed : [parsed];

    for (const n of nodes as Array<Record<string, unknown>>) {
      if (!n || typeof n !== 'object') continue;
      const type = String(n['@type'] ?? '');
      if (!/Product/i.test(type)) continue;

      if (!name && typeof n.name === 'string') name = n.name.trim();
      if (!description && typeof n.description === 'string') description = n.description.trim();
      if (!code) {
        const sku = n.productGroupID ?? n.sku ?? n.mpn;
        if (typeof sku === 'string' || typeof sku === 'number') code = String(sku).trim() || null;
      }
      if (cad === null) {
        /*
         * `ProductGroup`(폴로·룰루레몬)은 가격이 그룹에 없고 **옵션마다**(`hasVariant[].offers`) 있다.
         * 그룹을 못 읽으면 가격이 비고, 임포터가 "가격 정보 없음" 으로 상품을 통째로 건너뛴다.
         */
        const own = Array.isArray(n.offers) ? n.offers : n.offers ? [n.offers] : [];
        const fromVariants = Array.isArray(n.hasVariant)
          ? (n.hasVariant as Array<Record<string, unknown>>).flatMap((v) =>
              Array.isArray(v?.offers) ? v.offers : v?.offers ? [v.offers] : [],
            )
          : [];
        const offers = [...own, ...fromVariants];
        for (const o of offers as Array<Record<string, unknown>>) {
          const cur = String(o?.priceCurrency ?? '').toUpperCase();
          const price = Number(o?.price);
          // CAD 가 아니면 쓰지 않는다. 통화를 섞으면 판매가가 통째로 틀린다.
          if (cur === 'CAD' && Number.isFinite(price) && price > 0) {
            cad = price;
            break;
          }
        }
      }
    }
  }

  /*
   * 상품명. **잘린 JSON-LD 는 쓰지 않는다.**
   *
   * 실측(캐나다구스): name 이 "Canada Goose Shelburne Parka Black Disc (Women," 로 끝난다.
   * 괄호가 안 닫혔고 쉼표에서 끊겼다. 더 나쁜 건 **Tonal Disc 페이지에도 같은 문자열**이
   * 들어 있다는 것이다 — 그대로 쓰면 서로 다른 두 상품이 한 폴더로 합쳐지고,
   * 오류 없이 상품 하나가 사라진다. 문서 제목은 둘을 제대로 구분한다
   * ("Shelburne Parka Tonal Disc" / "Shelburne Parka Black Disc").
   */
  const fromTitle = title.split(/[|·—–]/)[0]?.trim() ?? title.trim();
  if (!name || looksTruncated(name)) name = fromTitle || name;
  return { name, description, cad, code };
}

export { looksTruncated };

/**
 * 캐나다구스의 **디스크 층**. 같은 파카를 가슴 디스크만 바꿔 따로 판다 —
 * 3802WT(Tonal) 와 3802WB(Black) 는 상품명이 같고 SKU 만 다르다.
 * 상품 폴더를 따로 두면 슬러그가 겹쳐 둘 중 하나가 조용히 사라진다
 * (실측: `canada-goose-shelburne-parka-women` 이 두 번 나왔다).
 *
 * 손으로 만들어 둔 기존 폴더가 이미 이 모양이다 —
 * `Langford Parka/{Disk Classic|Disk Tonal|Disk black}/{색상}/`.
 * 주소에 디스크 말이 없으면 Classic 이다(실측: 2052M=Classic, 2052MT=Tonal, 2052MB=Black).
 */
const DISC_FOLDER = /^(?:dis[ck]\s+)?(classic|black|tonal|white)(?:\s+dis[ck])?$/i;

/**
 * 상품 폴더가 디스크 층 없이 색상 폴더를 바로 담고 있는가. 폴더가 없거나 비어 있으면 false
 * (새 상품은 디스크 층을 만든다). 판정은 `parse-brands.mjs` 의 `normalizeDisc` 와 같은 이름 규칙이다.
 */
export async function isFlatProductDir(absDir: string): Promise<boolean> {
  const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
  return entries.some((e) => e.isDirectory() && !DISC_FOLDER.test(e.name));
}

export function discFromUrl(url: string): string {
  if (/-tonal-dis[ck]-/i.test(url)) return 'Tonal Disc';
  if (/-black-dis[ck]-/i.test(url)) return 'Black Disc';
  // 실측(2026-11-09): Simcoe Zip Up Fleece Jacket White Disc(1101WW) 가 Classic Disc 로 분류됐다
  if (/-white-dis[ck]-/i.test(url)) return 'White Disc';
  /*
   * 주소에 디스크 말이 없으면 **스타일 코드 꼬리**를 본다 — 4자리 + 성별 + 디스크(T·B·W).
   * 실측(2026-12-07, Shopify 주소): `mystique-puffer-3044wt` 는 주소에 `tonal-disc` 가 없어
   * Classic Disc 폴더로 들어갔다. 3044WT 는 Tonal 이다.
   */
  const tail = (url.split(/[?#]/)[0] ?? url).match(/-\d{4}[a-z]([tbw])(?=\.html|\/?$)/i)?.[1]?.toUpperCase();
  if (tail === 'T') return 'Tonal Disc';
  if (tail === 'B') return 'Black Disc';
  if (tail === 'W') return 'White Disc';
  return 'Classic Disc';
}

/** 상품명 끝의 디스크 표기를 뗀다. `parse-brands.mjs` 의 `stripDisc` 와 같은 규칙이다. */
export function stripDisc(name: string): string {
  return name.replace(/\s+(Black|Classic|Tonal|White)?\s*Dis[ck]$/i, '').trim();
}

/**
 * 서버에서 받는 길(아크테릭스·코치·노비스…)의 중복 판정 (src/details/dedupe.ts).
 * @returns 기존 상품 폴더 이름, 새 상품이면 null, 이름만 같은 다른 상품이면 실패 결과.
 */
async function existingFolder(
  url: string,
  listing: Listing,
  parent: string,
  gender: GenderDir | null,
): Promise<string | IntakeResult | null> {
  const v = judgeNewProduct(catalogProducts(), {
    url,
    code: listing.productCode,
    name: listing.name,
    gender: GENDER_CODE[gender ?? ''] ?? null,
  });
  if (v.clash) {
    return fail(
      url,
      `같은 이름의 다른 상품이 이미 있습니다 — ${v.clash.product.name} (코드 ${v.clash.theirCodes.join(', ')}), ` +
        `이번 상품 코드 ${listing.productCode}. 합치지 않았습니다. 다른 상품이면 --into 로 폴더 이름을 정해 주십시오.`,
    );
  }
  if (!v.existing) return null;
  const found = await findProductDir(parent, v.existing.product.name, listing.productCode);
  if (found && normFolder(found) !== normFolder(listing.name)) {
    log.info(`  이미 등록된 상품(${v.existing.by === 'code' ? `코드 ${listing.productCode}` : '같은 주소'}) — 기존 폴더 '${found}' 에 더한다`);
  }
  return found;
}

/** 폴더 성별 → 카탈로그 성별 표기 (중복 판정에서 같은 성별끼리만 이름을 비교한다) */
const GENDER_CODE: Record<string, string> = {
  남성: 'men',
  여성: 'women',
  'KIDS(2~7years)': 'kids',
  'KIDS(6+years)': 'kids',
  /*
   * 폴로 아동은 같은 이름이 남아·여아·베이비에 다 있고 코드만 다르다(Cable-Knit Cotton Sweater
   * 616515 · 652138 · 603879). 'kids' 로 두면 두 번째부터 "같은 이름의 다른 상품" 으로 막힌다.
   * 이름 비교에서 빼고 코드·주소로만 알아본다 — 폴로 주소에는 코드가 항상 있다.
   */
  'KIDS(boys)': 'kids-boys',
  'KIDS(girls)': 'kids-girls',
  'KIDS(baby)': 'kids-baby',
};

const normFolder = (s: string) =>
  stripDisc(s)
    .toLowerCase()
    .replace(/\b(men'?s|women'?s)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * 상품명으로 기존 상품 폴더를 찾는다. 폴더 이름에는 디스크 표기가 붙어 있을 수 있다
 * (`Garson Vest Black Disc` → 상품명 `Garson Vest`). 못 찾으면 null — 그때는 평소처럼 새로 만든다.
 *
 * **폴더 이름 끝에 `[상품코드]` 가 있으면 그 폴더가 먼저다.** 이름이 같고 정가가 다른 색상을 따로 등록한
 * 상품은 폴더만 `Polo Bear Cotton Sweater [100108713]` 이고 상품명에는 코드가 없다. 이름으로만 찾으면
 * 원래 상품 폴더에 들어간다 — 실측(2026-12-23): 190CAD 색상이 175CAD 상품에 중복으로 생겼다.
 */
export async function findProductDir(parent: string, productName: string, code?: string | null): Promise<string | null> {
  const want = normFolder(productName);
  const dirs = await readdir(parent, { withFileTypes: true }).catch(() => []);
  const tagged = code ? dirs.find((d) => d.isDirectory() && d.name.trim().endsWith(`[${code}]`)) : undefined;
  if (tagged) return tagged.name;
  return dirs.find((d) => d.isDirectory() && normFolder(d.name) === want)?.name ?? null;
}

/** 상품 폴더 아래(디스크·색상 층 포함 세 층까지)에 사진이 한 장이라도 있는가 */
async function hasPhotos(dir: string, depth = 3): Promise<boolean> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  if (entries.some((e) => e.isFile() && /\.(avif|webp|jpe?g|png)$/i.test(e.name))) return true;
  if (depth === 0) return false;
  for (const e of entries) if (e.isDirectory() && (await hasPhotos(join(dir, e.name), depth - 1))) return true;
  return false;
}

/** 파일 이름으로 쓸 수 없는 글자를 뺀다. 폴더명이 되므로 색상 이름을 지어내진 않는다. */
/**
 * 폴더명에 쓸 수 없는 문자를 뺀다. 숫자 사이 `/`(`7/8` · `1/4`)는 상품명의 일부라
 * 모양이 같은 나눗셈 슬래시(U+2215 `∕`)로 바꿔 둔다 — 파서가 표시할 때 `/` 로 되돌린다.
 */
const safeName = (s: string) =>
  s
    .replace(/(\d)\s*\/\s*(\d)/g, '$1\u2215$2')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export async function intakeFromCaptures(opts: CaptureIntakeOptions): Promise<IntakeResult[]> {
  let files: string[];
  try {
    files = (await readdir(opts.dir)).filter(
      (f) => f.startsWith(CAPTURE_FILE_PREFIX) && f.endsWith('.json'),
    );
  } catch {
    throw new Error(`디렉터리를 읽지 못했다: ${opts.dir}`);
  }

  /** 같은 상품이 여러 회차에 잡히면 **가장 최근 것**을 쓴다. */
  const latest = new Map<string, { at: string; item: BatchItem }>();
  for (const f of files.sort()) {
    let capture: StockCapture;
    try {
      capture = JSON.parse(await readFile(join(opts.dir, f), 'utf8')) as StockCapture;
    } catch {
      continue;
    }
    const at = capture.capturedAt ?? '';
    const items: BatchItem[] = capture.batch?.length
      ? capture.batch
      : [{ url: capture.url, title: capture.title, jsonld: capture.jsonld, ...(capture.dom ? { dom: capture.dom } : {}), ...(capture.sections ? { sections: capture.sections } : {}), ...(capture.gallery ? { gallery: capture.gallery } : {}) }];

    for (const item of items) {
      if (!item.gallery?.length) continue; // 이미지를 안 걷은 회차다 — 등록된 상품이다
      /*
       * 쿼리까지 키로 쓴다. 캐나다구스 새 주소는 색상이 `?variant=` 로만 갈린다 — 경로로 묶으면
       * 실측(2026-11-09) Murray Parka 3색·Chilliwack 3색 요청이 각각 마지막 한 색만 남았다.
       * 같은 색을 다른 쿼리로 두 번 받으면 같은 폴더에 다시 쓸 뿐이다.
       */
      const key = item.url.split('#')[0] ?? item.url;
      const seen = latest.get(key);
      if (!seen || seen.at <= at) latest.set(key, { at, item });
    }
  }

  if (latest.size === 0) {
    throw new Error(
      `${opts.dir} 에 이미지가 실린 캡처가 없다.\n` +
        `신규상품.txt 에 주소를 넣고 npm run extension 으로 확장을 다시 만든 뒤,\n` +
        '크롬에서 확장을 새로고침(⟳)하고 한 번 수집해야 한다.',
    );
  }

  const out: IntakeResult[] = [];
  for (const { item } of latest.values()) {
    out.push(await intakeOneCapture(item, opts));
  }
  return out;
}

async function intakeOneCapture(item: BatchItem, opts: CaptureIntakeOptions): Promise<IntakeResult> {
  const url = item.url;
  const brand = brandFromUrl(url);
  const layout = brand ? LAYOUT[brand] : undefined;
  if (!brand || !layout) {
    return fail(url, `상품 폴더 규칙을 모르는 주소다 (받을 수 있는 브랜드: ${Object.keys(LAYOUT).join(', ')})`);
  }
  if (layout.shape !== 'byColour') {
    return fail(url, `${BRANDS[brand].labelKo}는 캡처가 아니라 npm run intake -- <URL> 로 받는다`);
  }

  const facts = productFactsOf(item.jsonld ?? [], item.title ?? '');
  if (!facts.name) return fail(url, '상품명을 읽지 못했다');

  /*
   * 상품코드는 **주소에도 있다.** 캐나다구스 JSON-LD 에는 sku 가 없어 5건 전부
   * "코드 없음" 으로 들어갔고, 임포터가 "재고 조회 대상에서 빠진다" 고 경고했다 —
   * 상품은 올라가는데 재고가 영영 안 붙는, 조용한 쪽의 사고다.
   * 규칙은 이미 어댑터가 들고 있다(`-3802WT.html` → 3802WT). 새로 만들지 않는다.
   */
  const urlCode = BRANDS[brand].ca.productCodeFromUrl?.(url) ?? null;
  /*
   * Shopify 의 `productGroupID` 는 스타일 코드가 아니라 **내부 상품 번호**다(13~14자리 숫자).
   * 실측(2026-12-07): 캐나다구스가 Shopify 로 옮긴 뒤 Grandview Tonal Disc 가 코드 9899199889632 로
   * 읽혀, 같은 상품의 Classic(2266W)과 "이름만 같은 다른 상품" 으로 판정돼 등록이 막혔다.
   * 주소에 스타일 코드가 있으면 그쪽이 정본이다.
   */
  const code = (urlCode && (!facts.code || /^\d{10,}$/.test(facts.code)) ? urlCode : facts.code) ?? urlCode;

  /*
   * 성별은 폴더 한 층이다. 못 읽으면 **묻는다** — 넘겨짚으면 남성 목록에 여성복이 뜬다.
   * 캐나다구스는 주소에도 이름에도 성별이 없어 사람이 알려 줘야 하는 경우가 많다.
   */
  const gender = layout.genderLevel === false ? null : (genderDirOf(url, facts.name) ?? opts.gender ?? null);
  if (layout.genderLevel !== false && !gender) {
    return fail(url, `성별을 읽지 못했다 — --gender=남성 또는 --gender=여성 을 붙여라 (${facts.name})`);
  }

  /*
   * 이미 등록된 상품인가 (src/details/dedupe.ts). 코드가 같으면 **이름이 달라도 그 상품의 폴더**에
   * 색상으로 더하고, 이름만 같고 코드가 다르면 합치지 않고 멈춘다.
   */
  const known = opts.known ?? catalogProducts();
  const verdict = judgeNewProduct(known, {
    url,
    code,
    name: facts.name,
    gender: GENDER_CODE[gender ?? ''] ?? null,
  });
  if (verdict.clash) {
    return fail(
      url,
      `같은 이름의 다른 상품이 이미 있습니다 — ${verdict.clash.product.name} ` +
        `(코드 ${verdict.clash.theirCodes.join(', ')}), 이번 상품 코드 ${code}. ` +
        '합치지 않았습니다. 다른 상품이면 폴더 이름을 정해 주십시오(예: 이름 끝에 2).',
    );
  }

  let baseName = layout.discLevel ? stripDisc(facts.name) : facts.name;
  /** 등록된 상품의 폴더가 실제로 있는가. 없으면 DB 에 색상이 있어도 다시 받는다 (아래 색상 건너뛰기) */
  let priorFolder: string | null = null;
  if (verdict.existing) {
    const found = await findProductDir(join(APP_DIR, layout.root, ...(gender ? [gender] : [])), verdict.existing.product.name, code);
    // 사진이 한 장도 없는 폴더(details.txt 만 남은 것)는 없는 것과 같다 — 카탈로그에 상품이 안 생긴다
    priorFolder = found && (await hasPhotos(join(APP_DIR, layout.root, ...(gender ? [gender] : []), found))) ? found : null;
    if (found && normFolder(found) !== normFolder(baseName)) {
      log.info(`  이미 등록된 상품(${verdict.existing.by === 'code' ? `코드 ${code}` : '같은 주소'}) — 기존 폴더 '${found}' 에 더한다`);
      // 폴더 이름 그대로 쓴다 — 디스크 표기가 붙은 폴더(`Garson Vest Black Disc`)도 그 폴더다
      baseName = found;
    }
  }
  if (layout.genderPrefix && !/^(Men's|Women's)\s/i.test(baseName)) {
    // 성별을 모르면 접두사 없이 둔다 — 파서가 공용으로 본다(액세서리가 그렇다)
    const g = genderDirOf(url, facts.name) ?? opts.gender ?? null;
    if (g === '남성' || g === '여성') baseName = `${g === '남성' ? "Men's" : "Women's"} ${baseName}`;
  }
  const folder = safeName(baseName);
  const parts = [layout.root];
  if (gender) parts.push(gender);
  parts.push(folder);
  if (layout.discLevel) {
    /*
     * 이미 있는 상품이 디스크 층 없이(`Murray Parka/{색상}/`) 정리돼 있으면 그 모양을 따른다.
     * 실측(2026-11-09): 새로 `Murray Parka/Classic Disc/Military Tan/` 을 만들어 같은 색이 두 번
     * 생겼고, SKU 중복으로 DB 반영이 통째로 멈춰 함께 등록하던 18건이 전부 실패했다.
     */
    const disc = discFromUrl(url);
    const flat = await isFlatProductDir(join(APP_DIR, ...parts));
    if (flat && disc !== 'Classic Disc') {
      return fail(
        url,
        `${join(...parts)} 는 디스크 층 없이 정리된 상품이라 ${disc} 색상을 넣을 자리가 없습니다. ` +
          '기존 색상 폴더를 Classic Disc 폴더 안으로 옮긴 뒤 다시 시도해 주십시오.',
      );
    }
    if (!flat) parts.push(safeName(disc));
  }
  const relDir = join(...parts);
  const absDir = join(APP_DIR, relDir);

  const result: IntakeResult = {
    url,
    dir: relDir,
    productName: facts.name,
    productCode: code,
    colours: [],
    skipped: [],
  };

  /*
   * 룰루레몬은 재고 있는 색상 전부를 JSON-LD 에서 만든다(lululemonColourShots). 못 읽으면 화면 컷으로 돈다.
   */
  const pageShots = (item.gallery ?? []).map((g) => ({
    colour: g.colour,
    images: g.images,
    cad: null as number | null,
    url: null as string | null,
  }));
  const jsonShots = layout.jsonldColours
    ? lululemonColourShots(item.jsonld ?? [], pageShots.flatMap((g) => g.images)).map((g) => ({ ...g, url: null }))
    : layout.discLevel && code
      ? canadaGooseColourShots(item.jsonld ?? [], code, pageShots)
      : [];
  const shots: { colour: string | null; images: string[]; cad: number | null; url: string | null }[] = jsonShots.length
    ? jsonShots
    : pageShots;

  for (const shot of shots) {
    const label = safeName(stripColourBadge(shot.colour ?? '')) || '기본';
    // 같은 코드의 상품에 이 색상이 이미 있다 — 폴더 이름이 달라 사진 확인으로는 못 잡는 경우다
    /*
     * 폴더가 없으면 건너뛰지 않는다. 실측(2026-12-13): 사진이 섞여 폴더를 걷어 낸 Junction Parka 를
     * 다시 요청했더니 DB 에 색상이 남아 있다고 "이미 등록된 상품" 으로 끝났다 — 폴더가 없으니
     * 카탈로그에서는 상품이 사라진 채였다. 카탈로그는 폴더에서 만든다.
     */
    if (verdict.existing && priorFolder && judgeNewProduct([verdict.existing.product], { url, code, colour: shot.colour }).colourKnown) {
      result.skipped.push(`${label}: 이미 등록된 색상이다 (${verdict.existing.product.name})`);
      continue;
    }
    const files: string[] = [];
    const official = layout.jsonldGallery ? jsonldColourImages(item.jsonld ?? [], shot.colour) : [];
    let picked = (official.length ? official : shot.images).filter((u) => !JUNK_IMAGE.test(u));
    /*
     * 캐나다구스 컷은 파일명이 스타일 코드로 시작한다(`3044WT_9858_on_front_01.jpg`).
     * 다른 코드로 시작하는 컷은 메뉴·추천 상품 사진이다 — 실측(2026-12-07): Junction Parka 폴더에
     * 다른 상품 컷 20여 장과 메뉴 배너가 들어가, 파서가 코드를 못 정해 DB 반영이 멈췄다.
     */
    if (layout.discLevel && code) {
      const mine = picked.filter((u) => (u.split('/').pop() ?? '').toUpperCase().startsWith(`${code.toUpperCase()}_`));
      if (mine.length !== picked.length) {
        result.skipped.push(`${label}: 다른 상품 컷 ${picked.length - mine.length}장을 뺐다`);
      }
      picked = mine;
    }
    const wanted = [
      ...new Set((layout.jsonldGallery && !official.length ? picked.flatMap(poloSiblingCuts) : picked).flatMap(imageRenditions)),
    ];

    /*
     * 파일명 규칙은 파서가 정한다. 노비스·투미는 파일명 끝 숫자로 정렬하므로 `1.jpg`,
     * 캐나다구스는 파일명에서 스타일 코드를 읽으므로 CDN 이름 그대로다.
     */
    const nameOf = (src: string, n: number) => {
      if (!layout.cdnNames) return `${n}.${extOf(src)}`;
      const base = src.split('/').pop()?.split('?')[0] ?? '';
      if (!base) return `${n}.${extOf(src)}`;
      // Scene7 주소는 확장자가 없다(`…_alternate1`). 파서는 확장자로 이미지를 고른다
      return /\.[a-z0-9]{3,4}$/i.test(base) ? base : `${base}.jpg`;
    };

    /*
     * 이미 사진이 있는 색상은 다시 받지 않는다. 파일명 규칙이 예전 원본(`1741M_9061.avif`)과
     * CDN(`1741M_9061_on_front_01.jpg`)이 달라 덮어써지지 않고 **옆에 쌓인다** — 갤러리에 같은
     * 컷이 두 벌 뜬다. 사진을 바꾸고 싶으면 그 색상 폴더를 비우고 다시 등록한다.
     */
    const existing = (await readdir(join(absDir, label)).catch(() => [] as string[])).filter((f) =>
      /\.(avif|webp|jpe?g|png)$/i.test(f),
    );
    if (existing.length > 0) {
      files.push(...existing);
      result.skipped.push(`${label}: 이미 사진이 있는 색상이라 다시 받지 않았다`);
    } else if (opts.dryRun) {
      files.push(...wanted.map((src, i) => nameOf(src, i + 1)));
    } else {
      const colourDir = join(absDir, label);
      await mkdir(colourDir, { recursive: true });
      if (!layout.cdnNames) await clearNumbered(colourDir);
      for (const src of wanted) {
        const buf = await download(src);
        if (!buf) continue;
        // 번호를 차례로 시도하는 브랜드(룰루레몬)는 자리표시 그림이 오면 거기서 끝이다
        if (layout.jsonldColours && isPlaceholderImage(buf)) break;
        const name = nameOf(src, files.length + 1);
        await writeFile(join(colourDir, name), buf);
        files.push(name);
      }
      if (files.length === 0) result.skipped.push(`${label}: 이미지를 하나도 못 받았다`);
    }
    result.colours.push({ label, cad: shot.cad ?? facts.cad, files, ...(shot.url ? { url: shot.url } : {}) });
  }

  /*
   * 이미 받은 색상은 빼고 알린다 — 방금 받은 주소를 다시 받으라고 하면 목록만 길어진다.
   */
  const have = new Set([canonicalUrl(url)]);
  const more = (item.colourUrls ?? []).filter((c) => !have.has(canonicalUrl(c.url)));
  if (more.length > 0) result.moreColourUrls = more;

  // 사람이 원산지·소재를 적어 넣는 파일이라 덮어쓰지 않는다.
  const target = join(absDir, 'details.txt');
  const exists = await readFile(target, 'utf8').then(() => true).catch(() => false);
  if (!exists && !opts.dryRun) {
    await mkdir(absDir, { recursive: true });
    await writeFile(
      target,
      detailsFileText({ description: facts.description, styleNo: code, cad: facts.cad }),
    );
  } else if (exists) {
    log.info(`  details.txt 는 이미 있어 두었다: ${join(relDir, 'details.txt')}`);
  }

  return result;
}
