/**
 * CLI 진입점.
 *
 *   npm run doctor                     엔드포인트 생존 확인 (가장 먼저 실행할 것)
 *   npm run signals -- --brand=코치     한국 인기도 신호만
 *   npm run catalog -- --brand=아크테릭스 캐나다 카탈로그만
 *   npm run scan    -- --limit=40      전체 파이프라인 → 리포트
 */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { isAbsolute, join } from 'node:path';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';

import { getAdapter } from './adapters/index.ts';
import { ALL_BRAND_KEYS, BRANDS, resolveBrands } from './config/brands.ts';
import { collectorName, runtime } from './config/runtime.ts';
import { browserStatus, closeBrowser } from './core/browser.ts';
import { tryFetchText } from './core/fetcher.ts';
import { log } from './core/logger.ts';
import type { BrandKey } from './core/types.ts';
import { blockLabel, detectBlockPage } from './extract/blockpage.ts';
import { sitemapsFromRobots } from './extract/sitemap.ts';
import { getFxSnapshot } from './fx/rates.ts';
import { runScan } from './pipeline.ts';
import { allRows, toCsv } from './report/csv.ts';
import { renderReport } from './report/markdown.ts';
import { collectBrandSignals } from './signals/collect.ts';
import { runStockCheck } from './stock/check.ts';
import { catalogProducts } from './stock/products.ts';
import { diffStock } from './stock/diff.ts';
import { allInStockBrands, brandDrops, renderStockReport, toStockCsv } from './stock/report.ts';
import { sweep } from './stock/retention.ts';
import { renderStockHtml } from './stock/html.ts';
import { toSupabaseCsv, toSupabasePayload, unreadablePages } from './stock/supabase.ts';
import {
  catalogTargets,
  coverage,
  learnUrls,
  resolveTargetUrls,
  type CatalogTarget,
} from './stock/catalog.ts';
import { collectReports, renderDashboard } from './stock/dashboard.ts';
import { WISHLIST_FILE, buildExtension, refreshExtensionTargets } from './extension/build.ts';
import { watchCaptures } from './stock/watch.ts';
import { adoptStrayCaptures } from './stock/adopt.ts';
import { writeDisclosure } from './details/collect.ts';
import { intakeFromCaptures, intakeProduct } from './details/intake.ts';
import { collectKrPrices } from './details/kr-prices.ts';
import { processIntakeQueue, type IntakeRequest, type QueueDeps } from './details/queue.ts';
import { writeIntakeUrls } from './details/urls.ts';
import { unknownColourUrls } from './stock/colours.ts';
import {
  buildConsoleData,
  consolePage,
  observationsOf,
} from './stock/console.ts';
import {
  LOGON_SCRIPT_NAME,
  SERVICE_NAME,
  installLogonScript,
  installService,
  lingerEnabled,
} from './stock/autostart.ts';
import type { ProductStock, StockRow } from './stock/types.ts';
import {
  bookmarkletHelp,
  bookmarkletPage,
  batchBookmarkletSource,
  targetsFingerprint,
  bookmarkletSource,
  catalogFingerprint,
  nameSlug,
  CAPTURE_SUBDIR,
} from './stock/bookmarklet.ts';
import { canonicalUrl, importCaptures } from './stock/import.ts';
import { naverMode, naverSearch, NaverNotConfiguredError } from './signals/naverClient.ts';

// 프로젝트 경로에 한글이 포함된다 → fileURLToPath (CLAUDE.md 코드 컨벤션)
const DATA_DIR = fileURLToPath(runtime.paths.data);

type Args = {
  command: string;
  brands: BrandKey[];
  limit: number;
  newOnly: boolean;
  fresh: boolean;
  skipSignals: boolean;
  skipKr: boolean;
  /** 감시 목록 파일 경로. 있으면 이 URL 들만 조회한다. */
  watchFile: string | null;
  /** 북마클릿 수집 파일이 있는 디렉터리. 있으면 네트워크 수집 대신 이걸 읽는다. */
  importDir: string | null;
  /** 자동 수집과 북마클릿 수집분을 한 번에 돌려 리포트 하나로 합친다. */
  all: boolean;
  /**
   * 상위 프로젝트 카탈로그에 등록된 상품만 조회한다. **기본값이 켬이다.**
   *
   * 예전엔 꺼짐이 기본이라 `npm run stock:all` 이 브랜드별 사이트맵에서 아무 상품이나
   * 25건씩 긁어 왔다. 실측 사고: 리포트에 Cerium Jacket · Proton Heavyweight Hoody 처럼
   * **등록하지도 않은 상품**이 올라오고 정작 등록 상품 24건은 조회되지 않았다.
   * 우리가 파는 건 카탈로그에 있는 것뿐이므로 그게 기본이어야 한다.
   * 사이트맵 탐색이 필요하면 `--no-catalog`.
   */
  catalog: boolean;
  /**
   * 확장에 자동 수집 브랜드까지 넣는다. 기본은 꺼짐 — 아크테릭스·코치는 서버에서
   * 그냥 받아지므로 확장까지 열면 같은 페이지를 두 번 긁는다.
   */
  allBrands: boolean;
  /** 플래그가 아닌 인자. `intake` 가 받는 공식몰 URL 들이다. */
  positionals: string[];
  /** `intake --into="…"` — 상품 폴더명을 직접 준다. 기존 상품에 색상만 더할 때 쓴다. */
  into: string | null;
  /** 파일을 쓰지 않고 무엇을 할지만 보여 준다. */
  dryRun: boolean;
  /** `intake --from-captures` — 확장이 걷어 온 캡처에서 상품 폴더를 만든다. */
  fromCaptures: boolean;
  /** 주소·이름으로 성별을 못 읽는 상품에 사람이 주는 값. */
  gender: '남성' | '여성' | null;
  /** watch 의 폴링 간격(초). */
  everySec: number;
  /** 수집 후 Supabase 적재를 건너뛴다. 수집만 시험할 때 쓴다. */
  noLoad: boolean;
};

export function parseArgs(argv: string[]): Args {
  const command = argv[0] ?? 'help';
  const flags = new Map<string, string>();
  const positionals = argv.slice(1).filter((a) => !a.startsWith('--'));

  for (const arg of argv.slice(1)) {
    if (!arg.startsWith('--')) continue;
    const [k, v] = arg.slice(2).split('=');
    if (k) flags.set(k, v ?? 'true');
  }

  const num = (k: string, d: number) => {
    const n = Number(flags.get(k));
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : d;
  };

  return {
    command,
    brands: resolveBrands(flags.get('brand') ?? flags.get('brands')),
    limit: num('limit', 25),
    newOnly: flags.get('new') === 'true',
    fresh: flags.get('fresh') === 'true',
    skipSignals: flags.get('no-signals') === 'true',
    skipKr: flags.get('no-kr') === 'true',
    watchFile: flags.get('watch') === 'true' ? 'watchlist.txt' : (flags.get('watch') ?? null),
    importDir: flags.get('import') === 'true' ? defaultCaptureDir() : (flags.get('import') ?? null),
    all: flags.get('all') === 'true',
    catalog: flags.get('no-catalog') !== 'true' && flags.get('catalog') !== 'false',
    allBrands: flags.get('all-brands') === 'true',
    positionals,
    into: flags.get('into') ?? null,
    dryRun: flags.get('dry') === 'true',
    fromCaptures: flags.get('from-captures') === 'true',
    gender: flags.get('gender') === '남성' ? '남성' : flags.get('gender') === '여성' ? '여성' : null,
    everySec: num('every', 20),
    noLoad: flags.get('no-load') === 'true',
  };
}

// 초까지 넣는다. 분 단위면 같은 분에 두 번 돌릴 때 직전 스냅샷을 덮어써
// 변화 이력이 사라진다(재고 조회는 짧은 간격으로 반복 실행되는 작업이다).
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T-]/g, '');

// ---------------------------------------------------------------------------

/**
 * 각 브랜드의 CA/KR 엔드포인트가 실제로 살아있는지 확인한다.
 * 사이트 방어 정책과 도메인은 수시로 바뀌므로, 본 실행 전에 이걸 먼저 돌린다.
 */
async function doctor(brands: BrandKey[]): Promise<void> {
  log.step('환경 점검');

  // 키가 "설정됨"인 것과 "실제로 통하는" 것은 다르다. 한 번 호출해 본다.
  const mode = naverMode();
  if (mode === 'none') {
    log.warn('네이버 API 키 없음 — 인기도 신호를 수집할 수 없다.');
    log.warn('  신규 발급: https://www.ncloud.com/product/applicationService/naverApiHub');
    log.warn('  (developers.naver.com 의 "사용 API" 목록에 검색·데이터랩이 없는 것은 정상이다.');
    log.warn('   2026년에 NAVER API HUB 로 이관됐다.)');
  } else {
    const label = mode === 'hub' ? 'API HUB (ncloud)' : 'developers.naver.com (2027-06-30 유예)';
    try {
      const res = await naverSearch('blog', '아크테릭스', { display: 1, fresh: true });
      log.ok(`네이버 API: ${label} — 호출 성공 (블로그 문서 ${res.total.toLocaleString()}건)`);
    } catch (err) {
      log.error(`네이버 API: ${label} — 호출 실패`);
      log.error(`  ${err instanceof Error ? err.message : String(err)}`);
      if (mode === 'legacy') {
        log.warn('  기존 키가 만료됐을 수 있다. API HUB 키(NAVER_HUB_KEY_ID/KEY)로 전환하라.');
      }
    }
  }
  log.info('네이버 쇼핑 검색 API 는 2026-07-31 종료 — 국내 최저가 대신 공식몰 정가를 쓴다.');

  const browser = await browserStatus();
  const hasBrowser = browser.ok;
  log.info(`Playwright Chromium: ${hasBrowser ? '사용 가능' : '사용 불가'}`);
  if (!hasBrowser) {
    log.warn(browser.hint);
    log.warn('브라우저 없이는 transport=browser 인 사이트를 수집할 수 없다.');
  }

  const fx = await getFxSnapshot();
  log.info(`환율: CAD/KRW ${fx.cadKrw.toFixed(2)} · USD/KRW ${fx.usdKrw.toFixed(2)} (${fx.source})`);
  console.log();

  const rows: string[][] = [['브랜드', '지역', '진입', '사이트맵', '상품URL', '전송']];

  for (const brand of brands) {
    const cfg = BRANDS[brand];
    for (const [region, site] of [
      ['CA', cfg.ca],
      ['KR', cfg.kr],
    ] as const) {
      if (!site) {
        rows.push([cfg.labelKo, region, '미설정', '—', '—', '—']);
        continue;
      }

      log.info(`점검 ${cfg.labelKo} ${region} …`);

      /*
       * 진입 페이지.
       * "바이트가 왔는가"가 아니라 "쓸 수 있는 페이지인가"를 본다.
       * 캡차도 200 으로 오기 때문에, 내용을 안 보면 차단을 성공으로 오보한다.
       */
      const entry = await tryFetchText(site.entry, { fresh: true, maxRetry: 0, timeoutMs: 12_000 });
      let entryStatus: string;

      if (entry && detectBlockPage(entry.body) === null) {
        entryStatus = 'HTTP ok';
      } else if (hasBrowser) {
        const { tryRenderHtml } = await import('./core/browser.ts');
        const html = await tryRenderHtml(site.entry, { region, fresh: true });
        if (!html) entryStatus = '실패';
        else {
          const kind = detectBlockPage(html);
          entryStatus = kind === null ? '브라우저 ok' : blockLabel(kind);
        }
      } else {
        entryStatus = entry ? blockLabel(detectBlockPage(entry.body)) : '실패';
      }

      // 사이트맵
      const declared = await sitemapsFromRobots(site.origin);
      let sitemapStatus = '없음';
      let productCount = '0';
      for (const url of [...declared, ...site.sitemapUrls]) {
        const res = await tryFetchText(url, { skipRobots: true, fresh: true, maxRetry: 0, timeoutMs: 20_000 });
        if (!res) continue;
        const locs = [...res.body.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)]
          .map((m) => m[1])
          .filter((u): u is string => Boolean(u));
        if (locs.length === 0) continue;

        const isIndex = /<sitemapindex/i.test(res.body);
        sitemapStatus = `${isIndex ? 'index' : 'urlset'} ${locs.length}`;
        productCount = isIndex ? '(하위)' : String(locs.filter(site.isProductUrl).length);
        break;
      }

      rows.push([cfg.labelKo, region, entryStatus, sitemapStatus, productCount, site.transport]);
    }
  }

  console.log();
  printTable(rows);
  console.log();
  log.info('진입이 "실패"거나 상품URL 이 0 이면 src/config/brands.ts 의 해당 항목을 고쳐라.');
}

function printTable(rows: string[][]): void {
  const widths = rows[0]?.map((_, i) => Math.max(...rows.map((r) => width(r[i] ?? '')))) ?? [];
  rows.forEach((row, ri) => {
    const line = row.map((cell, i) => pad(cell, widths[i] ?? 0)).join('  ');
    console.log(`  ${line}`);
    if (ri === 0) console.log(`  ${widths.map((w) => '-'.repeat(w)).join('  ')}`);
  });
}

/** 한글은 터미널에서 2칸을 차지한다. */
const width = (s: string) => [...s].reduce((n, ch) => n + (/[가-힣ㄱ-ㅎ]/.test(ch) ? 2 : 1), 0);
const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - width(s)));

// ---------------------------------------------------------------------------

async function signalsOnly(brands: BrandKey[]): Promise<void> {
  for (const brand of brands) {
    const cfg = BRANDS[brand];
    log.step(`${cfg.labelKo} 인기도 신호`);
    const s = await collectBrandSignals(brand);

    const rows: string[][] = [['검색어', '점수', '증가율', '블로그', '카페', '최근1년', '쇼핑']];
    s.scores
      .map((score, i) => ({ score, raw: s.signals[i] }))
      .sort((a, b) => b.score.score - a.score.score)
      .forEach(({ score, raw }) => {
        if (!raw) return;
        rows.push([
          score.query,
          String(score.score),
          `${score.momentumPct > 0 ? '+' : ''}${score.momentumPct}%`,
          raw.blogTotal.toLocaleString(),
          raw.cafeTotal.toLocaleString(),
          `${Math.round(raw.recentBlogRatio * 100)}%`,
          raw.shoppingTotal === null ? '—' : raw.shoppingTotal.toLocaleString(),
        ]);
      });
    console.log();
    printTable(rows);
    console.log();

    log.info(`국내 관측 언급 상위 10건 (블로그·카페 글 제목):`);
    for (const p of s.observedProducts.slice(0, 10)) {
      console.log(`    · [${p.source}] ${p.title}`);
    }
    console.log();
  }
}

async function catalogOnly(args: Args): Promise<void> {
  for (const brand of args.brands) {
    const cfg = BRANDS[brand];
    log.step(`${cfg.labelKo} 캐나다 카탈로그`);

    const adapter = getAdapter(brand);
    const found = await adapter.discover('CA', {
      limit: args.limit,
      newOnly: args.newOnly,
      fresh: args.fresh,
    });
    log.ok(`URL ${found.length}건`);

    const rows: string[][] = [['상품', 'CAD', '재고', '색상', '갱신']];
    for (const e of found) {
      const l = await adapter.fetchListing(e.url, 'CA', { fresh: args.fresh, lastModified: e.lastModified });
      if (!l) {
        rows.push(['(파싱 실패)', '—', '—', '—', e.url.slice(-40)]);
        continue;
      }
      rows.push([
        l.name.slice(0, 42),
        l.priceMinor === null ? '—' : (l.priceMinor / 100).toFixed(2),
        l.availability,
        String(new Set(l.variants.map((v) => v.color).filter(Boolean)).size || '—'),
        (l.releaseDate ?? l.lastModified ?? '—').slice(0, 10),
      ]);
    }
    console.log();
    printTable(rows);
    console.log();
  }
}

/**
 * 재고 조회 (PROJECT.md §6).
 * 직전 스냅샷과 대조해 품절·재입고·가격변동 이벤트까지 낸다.
 */
async function stock(args: Args): Promise<void> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();

  /*
   * 조회 대상.
   *
   * --catalog 는 상위 프로젝트에 등록된 상품만 본다. 감시 목록을 손으로 관리하면
   * 반드시 카탈로그와 어긋나므로(등록했는데 조회 안 되고, 뺐는데 계속 조회한다)
   * 등록된 상품이 곧 조회 대상이 되게 한다.
   */
  let targets: CatalogTarget[] = [];
  let watchUrls: string[] | undefined;

  if (args.catalog) {
    targets = catalogTargets(args.brands);
    log.step(`카탈로그 상품 ${targets.length}건`);
    targets = await resolveTargetUrls(targets, { fresh: args.fresh });

    // 한 상품이 페이지 여러 개일 수 있다 (캐나다구스 디스크). 전부 조회 대상이다.
    const resolved = targets.filter((t) => t.urls.length > 0);
    watchUrls = resolved.flatMap((t) => t.urls);
    log.ok(`  공식몰 URL 확보 ${resolved.length}/${targets.length}건 (페이지 ${watchUrls.length}개)`);
  }

  const watchFile = args.watchFile ?? (args.all && !args.catalog ? 'watchlist.txt' : null);
  if (watchFile && (args.all || !args.importDir)) {
    const path = isAbsolute(watchFile) ? watchFile : join(process.cwd(), watchFile);
    try {
      watchUrls = (await readFile(path, 'utf8'))
        .split(/\r?\n/)
        .map((l) => l.replace(/#.*$/, '').trim())
        .filter((l) => l.startsWith('http'));
      log.info(`감시 목록 ${watchUrls.length}건 (${watchFile})`);
    } catch {
      if (!args.all) {
        log.error(`감시 목록을 읽지 못했다: ${path}`);
        process.exitCode = 1;
        return;
      }
      log.info(`감시 목록 없음 (${watchFile})`);
    }
    if (watchUrls && watchUrls.length === 0) {
      if (!args.all) {
        log.error('감시 목록이 비어 있다.');
        process.exitCode = 1;
        return;
      }
      watchUrls = undefined;
    }
  }

  /*
   * 수집 경로가 둘이다 — 자동(아크테릭스·코치)과 북마클릿(차단 브랜드).
   * --all 은 둘을 한 번에 돌려 리포트 하나로 합친다. 브랜드마다 명령을
   * 따로 기억해야 하면 결국 안 돌리게 된다.
   */
  const results: ProductStock[] = [];
  /** 이 컴퓨터의 확장이 맡지 않는 브랜드 (가장 새 확장 캡처 기준). */
  const brandsOff = new Set<string>();

  if (args.all || !args.importDir) {
    results.push(
      ...(await runStockCheck({
        brands: args.brands,
        limit: args.limit,
        fresh: args.fresh,
        ...(watchUrls ? { watchUrls } : {}),
      })),
    );
  }

  if (args.all || args.importDir) {
    const dir = args.importDir ?? defaultCaptureDir();
    if (!args.importDir) {
      for (const m of await adoptStrayCaptures(defaultDownloadsDir(), dir)) log.info(`수집 파일 옮김: ${m.from} → ${m.to}`);
    }
    try {
      const embedded = bookmarkletCatalog();
      const fp = catalogFingerprint(embedded.byHost, embedded.slugsByHost);
      /*
       * 확장이 지금 열어야 할 페이지 목록. 캡처에 실린 것과 다르면 크롬의 확장이
       * 낡은 것이다 — 상품 목록이 그대로여도 주소가 새로 채워지면 달라진다.
       */
      /*
       * **한 번만 푼다.** 세 군데(지문·색상 대조·고시 슬러그)에서 각각 부르면
       * 캐나다구스 사이트맵 429 재시도를 세 번 겪는다 — 실측: 회차가 2분 넘게 걸렸다.
       */
      const resolved = await resolveTargetUrls(catalogTargets(), { fresh: args.fresh });
      const targetsFp = targetsFingerprint(
        resolved
          .filter((t) => BRANDS[t.brand].ca.automation === 'bookmarklet')
          .flatMap((t) => t.urls),
      );
      results.push(...(await importCaptures(dir, { catalogFp: fp, targetsFp, brandsOff })));

      /*
       * 화면에 있던 **다른 색상 주소** 중 카탈로그가 모르는 것. 색상이 곧 주소인
       * 브랜드는 이걸 안 알려 주면 색상이 한두 개로 끝난 채 아무 표시가 없다
       * (실측: 캐나다구스 3상품·TUMI 3상품이 그렇게 등록을 마쳤다).
       */
      const newColours = await unknownColourUrls(dir, resolved.flatMap((t) => t.urls));
      if (newColours.length > 0) {
        log.warn(`카탈로그에 없는 색상 주소 ${newColours.length}건 — 신규상품.txt 에 넣으면 받아 온다`);
        for (const c of newColours.slice(0, 12)) {
          console.log(`    ${(c.label ?? '이름 없음').padEnd(22)} ${c.url}`);
        }
        if (newColours.length > 12) console.log(`    … 외 ${newColours.length - 12}건`);
      }

      /*
       * 고시 항목도 같은 파일에서 나온다. 따로 명령을 치게 하면 결국 안 치게 되고,
       * 확장이 걷어 온 값이 파일에만 남는다. 여기서 같이 뽑는다 — 네트워크를 쓰지 않는다.
       */
      /*
       * 확장 캡처에는 slug 가 실려 있지만 단건 북마클릿 캡처에는 없다 — 사람이 누른
       * 페이지가 어느 상품인지 모르기 때문이다. 카탈로그 주소로 되찾아 준다.
       * 이게 없으면 확장이 못 여는 브랜드(캐나다구스·TUMI)의 고시 항목이 통째로 버려진다.
       */
      const slugByUrl = new Map<string, string>();
      for (const t of resolved) for (const u of t.urls) slugByUrl.set(canonicalUrl(u), t.slug);
      const { count } = await writeDisclosure(dir, (u) => slugByUrl.get(canonicalUrl(u)) ?? null);
      if (count > 0) {
        console.log('    카탈로그에 반영하려면: npm run catalog:import (상위 프로젝트)');
      }
    } catch (err) {
      // --all 에서는 북마클릿 수집분이 없어도 자동 수집분만으로 진행한다
      if (!args.all) throw err;
      log.info(`북마클릿 수집분 없음 (${dir})`);
    }
  }

  /*
   * 카탈로그 대조.
   * 목록수집은 주변 상품까지 담아 오므로 등록된 상품만 남긴다.
   * 그리고 아직 못 받은 상품을 알려 준다 — 이게 다음에 무엇을 할지 정해 준다.
   */
  let missing: CatalogTarget[] = [];
  if (args.catalog) {
    const learned = await learnUrls(results, targets);
    if (learned > 0) log.info(`  북마클릿 수집분에서 공식몰 URL ${learned}건 학습`);

    const cov = coverage(results, targets);
    // 다른 컴퓨터가 맡은 브랜드는 여기서 안 연 것이 정상이다. 사람이 직접 연 페이지는 위에서 그대로 쓴다.
    missing = cov.missing.filter((t) => !brandsOff.has(t.brand));
    const kept = cov.covered.map((c) => c.stock);

    if (cov.extra.length > 0) {
      log.info(`  카탈로그에 없는 수집분 ${cov.extra.length}건 제외`);
    }
    // 수집 실패는 남긴다 — 왜 못 받았는지 리포트에 보여야 한다.
    results.length = 0;
    results.push(...kept, ...cov.failed);
    if (cov.failed.length > 0) {
      log.warn(`  카탈로그 상품 수집 실패 ${cov.failed.length}건 — 리포트 '수집 실패' 표에 사유가 있다`);
    }
  }

  const rows: StockRow[] = results.flatMap((r) => r.rows);

  // 직전 스냅샷과 대조. 수집 실패분은 양쪽 모두에서 빠지므로 오탐이 나지 않는다.
  await mkdir(DATA_DIR, { recursive: true });
  const previous = await loadLatestSnapshot();
  const events = previous ? diffStock(previous.rows, rows) : [];
  if (previous) log.info(`이전 스냅샷 ${previous.label} 대비 변화 ${events.length}건`);

  /*
   * 브랜드가 통째로 줄면 크게 말한다. 실측(2026-10): 캐나다구스가 20 → 9 → 1 → 0건으로
   * 줄었는데 아무 경고가 없었다. 리포트 맨 위에도 같은 문장을 빨갛게 띄운다.
   */
  const alerts = (previous ? brandDrops(previous.rows, rows) : []).filter((d) => !brandsOff.has(d.brand)).map(
    (d) =>
      `${BRANDS[d.brand as BrandKey]?.labelKo ?? d.brand}: 상품 ${d.before}건 → ${d.after}건 — ` +
      `직전 회차의 절반 아래로 줄었다. 수집이 막혔을 수 있다 (리포트 '수집 실패' 표 확인)`,
  );
  for (const a of alerts) log.warn(`⚠️  ${a}`);

  const tag = stamp();
  const missingOut = missing.map((m) => ({
    brand: m.brand,
    name: m.name,
    codes: m.codes,
    candidates: m.candidates,
    // 북마클릿은 상품 페이지에서 눌러야 한다 — 그 페이지로 바로 가는 링크를 리포트에 싣는다
    urls: [...new Set([...m.officialUrls, ...m.urls])],
    searchUrl: officialSearchUrl(m.brand, m.name),
  }));
  const collector = collectorName();
  const md = renderStockReport(results, events, {
    startedAt,
    durationMs: Date.now() - t0,
    comparedWith: previous?.label ?? null,
    collector,
  });

  const htmlPath = join(DATA_DIR, `재고-${tag}.html`);
  const mdPath = join(DATA_DIR, `재고-${tag}.md`);
  const csvPath = join(DATA_DIR, `재고-${tag}.csv`);
  const jsonPath = join(DATA_DIR, `재고-${tag}.json`);

  await writeFile(
    htmlPath,
    renderStockHtml(results, events, {
      startedAt,
      durationMs: Date.now() - t0,
      comparedWith: previous?.label ?? null,
      missing: missingOut,
      alerts,
      collector,
    }),
    'utf8',
  );
  await writeFile(mdPath, md, 'utf8');
  await writeFile(csvPath, toStockCsv(rows), 'utf8');
  await writeFile(
    jsonPath,
    // 못 받은 상품·경고도 스냅샷에 남긴다 — HTML 에만 있으면 재처리·추적을 못 하고,
    // 관리자 화면(stock_reports.summary)이 경고를 다시 띄우지 못한다.
    JSON.stringify({ meta: { startedAt, tag, collector, missing: missingOut, alerts }, results, events, rows }, null, 2),
    'utf8',
  );

  /*
   * 상위 프로젝트가 Supabase 에 넣을 적재용 산출물.
   * 카탈로그 variant 에 붙지 않으면 넣을 자리가 없으므로 카탈로그 모드에서만 낸다.
   * **원가(CAD)가 들어 있어 관리자 전용이다** — CLAUDE.md 규칙 1.
   */
  let linkPaths: { json: string; csv: string } | null = null;
  if (args.catalog) {
    const payload = toSupabasePayload(rows, {
      snapshot: tag,
      generatedAt: startedAt,
      gone: results.filter((r) => r.gone).map((r) => ({ url: r.productUrl, checkedAt: r.checkedAt })),
      unreadable: unreadablePages(results),
    });
    const linkJson = join(DATA_DIR, `연동-${tag}.json`);
    const linkCsv = join(DATA_DIR, `연동-${tag}.csv`);
    await writeFile(linkJson, JSON.stringify(payload, null, 2), 'utf8');
    await writeFile(linkCsv, toSupabaseCsv(payload), 'utf8');
    linkPaths = { json: linkJson, csv: linkCsv };

    const c = payload.meta.counts;
    log.info(`  연동 대상 variant ${c.linked}건 · 미연결 ${c.unlinked}건`);

    /*
     * 품절 판정이 깨지면 오류가 안 난다 — 수치는 멀쩡하고 재고만 부풀어 있다.
     * 없는 재고를 파는 쪽이라 품절 오판보다 나쁘므로 회차마다 확인한다.
     */
    for (const b of allInStockBrands(rows)) {
      log.warn(
        `${b.brand}: ${b.rows}행이 전부 재고 있음 — 품절 판정이 깨졌을 수 있다.\n` +
          '    공식몰에서 품절인 사이즈를 하나 골라 리포트와 대조해 봐라.',
      );
    }
    const moved = payload.variants.filter((v) => v.priceChanged).length;
    if (moved > 0) log.warn(`  카탈로그와 원가가 달라진 variant ${moved}건 — 판매가 재계산 필요`);
    for (const a of payload.priceAlerts) {
      log.warn(
        `  ${a.slug}: 색상별 가격이 갈리는데 세일 표기가 없다 ` +
          `(보통 CA$${(a.typicalCadCents / 100).toFixed(2)}, ` +
          `${a.odd.map((o) => `${o.color} CA$${(o.cadCents / 100).toFixed(2)}`).join(', ')})`,
      );
    }
  }

  /*
   * 지난 회차가 남긴 파일을 치운다. **이번 회차 파일을 다 쓴 뒤**에 한다 —
   * 먼저 지우면 방금 만든 것이 셈에 들어가 지워질 수 있다.
   *
   * 수집 파일은 회차마다 전부 다시 읽힌다. 오래 두면 사흘 전 값이 지금 재고에 섞이고,
   * 고친 값이 옛 캡처에 덮여 되살아난다 — 정리가 아니라 교정이다.
   * 다만 **더 새 파일이 같은 주소를 전부 덮은 것만** 지운다.
   */
  const swept = await sweep({
    dataDir: DATA_DIR,
    captureDir: args.importDir ?? defaultCaptureDir(),
    keepRuns: runtime.keepRuns,
  });
  if (swept.runs + swept.captures > 0) {
    log.info(
      `지난 회차 정리 — 산출물 ${swept.runs}건 · 수집 파일 ${swept.captures}건 지웠다 ` +
        `(최근 ${runtime.keepRuns}회차 · 새 수집분이 덮은 캡처만)`,
    );
  }

  // 고정 주소 대시보드를 갱신한다. 타임스탬프 파일을 매번 찾지 않게 하려는 것이다.
  const indexPath = join(DATA_DIR, 'index.html');
  await writeFile(indexPath, renderDashboard(await collectReports(DATA_DIR)), 'utf8');

  console.log();
  log.ok('브라우저에서 열기 ↓  (즐겨찾기에 등록해 두면 항상 최신)');
  console.log(`   ${browserPath(indexPath)}`);
  console.log();
  log.info(`이번 리포트  ${browserPath(htmlPath)}`);
  log.info(`CSV          ${csvPath}`);
  log.info(`스냅샷       ${jsonPath}`);
  if (linkPaths) {
    log.info(`Supabase 적재 ${linkPaths.json}`);
    log.info(`  확인용 CSV  ${linkPaths.csv}`);
  }
}

/** data/ 에서 가장 최근 재고 스냅샷을 읽는다. 다음 실행의 대조 기준이 된다. */
/** 마지막으로 파이프라인이 리포트를 쓴 시각(epoch ms). 한 번도 안 돌았으면 null. */
async function lastPipelineRunAt(): Promise<number | null> {
  try {
    const files = (await readdir(DATA_DIR)).filter((f) => f.startsWith('재고-') && f.endsWith('.json')).sort();
    const latest = files.at(-1);
    return latest ? (await stat(join(DATA_DIR, latest))).mtimeMs : null;
  } catch {
    return null;
  }
}

async function loadLatestSnapshot(): Promise<{ label: string; rows: StockRow[] } | null> {
  try {
    const files = (await readdir(DATA_DIR))
      .filter((f) => f.startsWith('재고-') && f.endsWith('.json'))
      .sort();
    const latest = files.at(-1);
    if (!latest) return null;
    const parsed = JSON.parse(await readFile(join(DATA_DIR, latest), 'utf8')) as {
      rows?: StockRow[];
    };
    if (!Array.isArray(parsed.rows) || parsed.rows.length === 0) return null;
    return { label: latest.replace(/^재고-|\.json$/g, ''), rows: parsed.rows };
  } catch {
    return null;
  }
}

/**
 * 다운로드 폴더를 지켜보다가 수집 파일이 떨어지면 `stock:all` 을 대신 돌린다.
 *
 * 확장은 브라우저 안에 있고 파이프라인은 Node 라, 확장이 이 명령을 직접 띄울 수는
 * 없다(MV3 는 네이티브 메시징 호스트를 따로 설치해야 한다). 대신 확장이 남기는
 * **파일을 신호로** 쓴다 — 북마클릿으로 손수 받은 파일도 똑같이 잡힌다.
 */
async function watch(args: Args): Promise<void> {
  const dir = args.importDir ?? defaultCaptureDir();
  // 폴더를 직접 준 게 아니면 다운로드 폴더 바로 아래에 떨어진 수집 파일도 건져 온다
  const strayDir = args.importDir ? undefined : defaultDownloadsDir();

  /*
   * 관리자 화면에서 등록한 상품을 수집 대상에 넣는다 — 켤 때, 한 시간마다, 회차 직전에.
   * 확장은 targets.json 을 회차마다 다시 읽으므로 크롬에서 다시 불러올 필요가 없다.
   */
  if (!args.noLoad) {
    await syncCatalog();
    setInterval(() => void syncCatalog(), CATALOG_SYNC_MS).unref();

    // 관리자 화면 '공식몰 URL로 등록' 대기열 — 켤 때, 그리고 5분마다.
    // 켤 때는 이미 받아 둔 캡처도 본다 — 재시작 전에 받아 온 건이 다음 수집(최대 3시간)을 기다리지 않게.
    await runIntakeQueue(dir, true);
    setInterval(() => void runIntakeQueue(dir, false), INTAKE_QUEUE_MS).unref();
  }

  await watchCaptures({
    dir,
    strayDir,
    everyMs: args.everySec * 1000,
    // 마지막 회차 뒤에 들어온 수집 파일은 켜자마자 돌린다 — 꺼져 있던 동안의 것을 버리지 않는다
    lastRunAt: await lastPipelineRunAt(),
    onSettled: async () => {
      if (!args.noLoad) await syncCatalog();
      await stock({ ...args, all: true, command: 'stock' });
      if (!args.noLoad) await loadToSupabase();
      // 확장 수집이 막 끝났다 — 기다리던 등록 요청(캐나다구스·TUMI)을 캡처에서 찾는다
      if (!args.noLoad) await runIntakeQueue(dir, true);
    },
  });
}

/** 공식몰 URL 등록 대기열을 보는 간격. 사람이 등록하고 기다리는 일이라 짧게 둔다 */
const INTAKE_QUEUE_MS = 5 * 60 * 1000;
let intakeRunning = false;

/** 상위 프로젝트에서 명령을 돌린다. 출력은 그대로 watch.log 로 흘리고, 표준출력은 돌려준다 */
function appCommand(
  cmd: string,
  argv: string[],
  opts: { capture?: boolean; cwd?: string } = {},
): Promise<{ code: number | null; out: string }> {
  const app = opts.cwd ?? fileURLToPath(runtime.paths.app);
  return new Promise((resolve) => {
    const child = spawn(cmd, argv, { cwd: app, stdio: opts.capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' });
    let out = '';
    child.stdout?.on('data', (d: Buffer) => (out += d.toString('utf8')));
    child.on('error', (err) => {
      log.error(`${cmd} ${argv.join(' ')} 을 시작하지 못했다: ${err.message}`);
      resolve({ code: -1, out });
    });
    child.on('close', (code) => resolve({ code, out }));
  });
}

const queueScript = (...argv: string[]) => appCommand('node', ['scripts/intake-queue.mjs', ...argv], { capture: true });

/**
 * 관리자 화면에서 넣은 공식몰 주소를 상품으로 만든다 (src/details/queue.ts).
 * 겹쳐 돌지 않는다 — 카탈로그 생성이 5분 넘게 걸리고, 둘이 같은 폴더를 쓴다.
 */
async function runIntakeQueue(captureDir: string, afterCollection: boolean): Promise<void> {
  if (intakeRunning) return;
  intakeRunning = true;
  try {
    const deps: QueueDeps = {
      list: async (status) => {
        const r = await queueScript('list', status);
        const last = r.out.trim().split(/\r?\n/).pop() ?? '[]';
        try {
          return r.code === 0 ? (JSON.parse(last) as IntakeRequest[]) : [];
        } catch {
          return [];
        }
      },
      set: async (id, status, message) => void (await queueScript('set', id, status, message)),
      done: async (id, url, slug) => void (await queueScript('done', id, url, ...(slug ? [slug] : []))),
      intakeServer: (url, gender) => intakeProduct(url, gender ? { gender } : {}),
      intakeCaptures: () => intakeFromCaptures({ dir: captureDir }),
      addToWishlist: async (urls) => {
        const path = join(fileURLToPath(runtime.paths.data), '..', WISHLIST_FILE);
        const text = await readFile(path, 'utf8').catch(() => '');
        const have = new Set(text.split(/\r?\n/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean));
        const add = urls.filter((u) => !have.has(u));
        if (add.length === 0) return;
        await writeFile(path, `${text.replace(/\s*$/, '')}\n${add.join('\n')}\n`, 'utf8');
        log.info(`신규상품.txt 에 ${add.length}건 추가 — 다음 확장 수집 때 이미지까지 걷는다`);
        await refreshExtensionTargets().catch(() => null);
      },
      dropFromWishlist: async (urls) => {
        const path = join(fileURLToPath(runtime.paths.data), '..', WISHLIST_FILE);
        const text = await readFile(path, 'utf8').catch(() => null);
        if (text === null) return;
        // 주소 전체로 비교한다 — canonicalUrl 은 쿼리를 떼서, 캐나다구스 같은 상품의 다른 색상
        // (`?variant=`) 줄까지 지운다. 이 목록의 줄은 addToWishlist 가 요청 주소 그대로 적은 것이다.
        const gone = new Set(urls);
        const lines = text.split(/\r?\n/);
        // 주석·빈 줄은 그대로 둔다 — 사람이 적어 둔 메모일 수 있다
        const kept = lines.filter((l) => {
          const u = l.replace(/#.*$/, '').trim();
          return !u.startsWith('http') || !gone.has(u);
        });
        if (kept.length === lines.length) return;
        await writeFile(path, kept.join('\n'), 'utf8');
        log.info(`신규상품.txt 에서 끝난 요청 ${lines.length - kept.length}건을 뺐다`);
        await refreshExtensionTargets().catch(() => null);
      },
      recordUrls: async (results) => void (await writeIntakeUrls(results)),
      rebuild: async () => {
        // 이미지 변환에 5분 넘게 걸린다. 끊기면 안 된다 — 제한 시간을 두지 않는다
        const importCatalog = async () => {
          const imported = await appCommand('npm', ['run', '--silent', 'catalog:import']);
          if (imported.code !== 0) log.error(`catalog:import 실패 (종료 ${imported.code})`);
          return imported.code === 0;
        };
        if (!(await importCatalog())) return false;
        /*
         * 아크테릭스 고시(원산지·소재·취급주의)는 상세 수집(src/details/run.ts)이 공식몰 상품
         * 페이지에서 읽는다. 등록 흐름이 이걸 부르지 않아 새 상품이 고시 없이 시드됐다
         * (2026-11-07: 7건 — 관리자 화면 '원산지·소재·취급주의 없음'). 카탈로그에 막 들어온
         * 상품만 열고(--missing), 받은 게 있으면 카탈로그를 한 번 더 만들어 시드 전에 싣는다.
         * 실패해도 등록은 계속한다 — 고시가 빠지면 상품이 draft 로 남을 뿐이다.
         */
        const details = await appCommand('npx', ['tsx', 'src/details/run.ts', '--missing'], {
          capture: true,
          cwd: fileURLToPath(new URL('..', runtime.paths.data)),
        });
        process.stdout.write(details.out);
        const got = Number(details.out.match(/성공 (\d+)/)?.[1] ?? 0);
        if (details.code !== 0) log.warn(`상세 수집 실패 (종료 ${details.code}) — 고시 없이 등록한다`);
        else if (got > 0 && !(await importCatalog())) return false;
        const seeded = await appCommand('npm', ['run', '--silent', 'db:seed', '--', '--commit', '--new-only']);
        if (seeded.code !== 0) {
          log.error(`db:seed --new-only 실패 (종료 ${seeded.code})`);
          return false;
        }
        await syncCatalog(); // 새 상품을 바로 재고 수집 대상에 넣는다
        return true;
      },
      known: () => catalogProducts(),
      alreadyRegistered: async (id, slug, name) => void (await queueScript('known', id, slug, name)),
      log: (line) => log.ok(line),
    };
    const r = await processIntakeQueue(deps, { afterCollection });
    if (r.done || r.failed || r.waiting) {
      log.info(`공식몰 URL 등록 — 등록 ${r.done} · 실패 ${r.failed} · 수집 대기 ${r.waiting}`);
    }
  } catch (e) {
    log.warn(`공식몰 URL 등록 처리 실패 — 다음 회차에 다시 본다: ${(e as Error).message}`);
  } finally {
    intakeRunning = false;
  }
}

/** 관리자 화면 상품을 다시 읽는 간격. 등록하고 길어야 이만큼 뒤에 확장 목록에 들어간다. */
const CATALOG_SYNC_MS = 60 * 60 * 1000;
let catalogSyncing = false;
let lastNewHosts = '';

/**
 * DB 상품 목록을 받아(`db:export-catalog`, 읽기만 한다) 확장 대상 목록을 새로 쓴다.
 * 실패해도 감시는 계속한다 — 지난번 목록으로 돌면 된다.
 */
async function syncCatalog(): Promise<void> {
  if (catalogSyncing) return;
  catalogSyncing = true;
  try {
    const app = fileURLToPath(runtime.paths.app);
    const code = await new Promise<number | null>((resolve) => {
      const child = spawn('npm', ['run', '--silent', 'db:export-catalog'], { cwd: app, stdio: 'inherit' });
      child.on('error', () => resolve(-1));
      child.on('close', resolve);
    });
    if (code !== 0) log.warn('관리자 화면 상품을 읽지 못했다 — 지난번 목록으로 돈다');

    const r = await refreshExtensionTargets();
    if (!r) return;
    log.info(`확장 대상 ${r.count}페이지로 갱신 (targets.json)`);
    const hosts = r.newHosts.join(', ');
    if (hosts && hosts !== lastNewHosts) {
      log.warn(
        `확장에 권한이 없는 새 사이트: ${hosts}\n` +
          '  새 브랜드라 한 번은 사람이 해야 한다: npm run extension → chrome://extensions 에서 ⟳',
      );
    }
    lastNewHosts = hosts;
  } catch (e) {
    log.warn(`수집 대상 갱신 실패: ${(e as Error).message}`);
  } finally {
    catalogSyncing = false;
  }
}

/**
 * 수집이 끝나면 Supabase 에 적재한다.
 *
 * 리포트만 만들고 멈추면 스토어는 여전히 옛 재고를 판다 — 수집의 목적이
 * 리포트가 아니라 **스토어 반영**이라면 여기까지가 한 회차다.
 *
 * 적재는 상위 프로젝트의 스크립트가 한다. 여기서 DB 를 직접 건드리면 스키마 지식이
 * 두 벌이 되고, 스크래퍼가 운영 DB 자격증명을 들고 다니게 된다.
 */
async function loadToSupabase(): Promise<void> {
  const app = fileURLToPath(runtime.paths.app);
  await new Promise<void>((resolve) => {
    const child = spawn('npm', ['run', 'db:stock-load', '--', '--commit'], {
      cwd: app,
      stdio: 'inherit',
    });
    /*
     * 적재가 실패해도 감시는 계속한다. 수집 자체는 성공했고 파일은 남아 있으니
     * 다음 회차나 손으로 다시 적재하면 된다 — 여기서 죽으면 그 뒤 회차가 통째로 멈춘다.
     */
    child.on('error', (err) => {
      log.error(`Supabase 적재를 시작하지 못했다: ${err.message}`);
      resolve();
    });
    child.on('close', (code) => {
      if (code !== 0) log.error(`Supabase 적재 실패 (종료 ${code}) — 수집분은 남아 있다`);
      resolve();
    });
  });
}

/**
 * 감시를 WSL 재시작마다 다시 켜지 않게 등록한다.
 *
 * 서비스 파일만 만들고 **켜지는 않는다.** 늘 도는 백그라운드 프로세스를 만드는
 * 일이라 마지막 한 줄은 사람이 친다.
 */
async function autostart(args: Args): Promise<void> {
  const cwd = process.cwd();
  const path = await installService({
    cwd,
    node: process.execPath,
    tsx: join(cwd, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    everySec: args.everySec,
  });

  const user = userInfo().username;
  const linger = await lingerEnabled(user);
  const distro = process.env.WSL_DISTRO_NAME ?? 'Ubuntu-24.04';

  /*
   * ② 윈도우 쪽. 작업 스케줄러는 관리자 권한을 요구해 실패한다(실측) — 시작프로그램
   * 폴더에 넣는다. 사용자 소유라 권한이 필요 없고 여기서 바로 만들 수 있다.
   */
  const script = await installLogonScript(distro);
  const logon = script
    ? [
        '② 윈도우 — 로그온 때 WSL 자체를 띄운다  ✔ 이미 넣어 뒀다',
        '   WSL 은 터미널을 열기 전까지 아예 뜨지 않는다. 이게 없으면 ①은 소용없다.',
        `     ${script}`,
        '   빼려면 이 파일을 지우면 된다.',
      ]
    : [
        '② 윈도우 — 로그온 때 WSL 자체를 띄운다',
        '   시작프로그램 폴더를 찾지 못했다. 윈도우에서 Win+R → shell:startup 을 열고',
        `   ${LOGON_SCRIPT_NAME} 를 아래 내용으로 만들어라:`,
        '',
        `     CreateObject("WScript.Shell").Run "wsl.exe -d ${distro} -- true", 0, False`,
      ];

  log.ok(`서비스 파일을 만들었다: ${path}`);
  console.log();
  console.log(
    [
      '재부팅을 넘기려면 두 겹이 필요하다. 하나만 하면 안 돈다.',
      '',
      '① WSL 안 — 감시를 서비스로 켠다',
      `     systemctl --user enable --now ${SERVICE_NAME}`,
      ...(linger
        ? [`     (linger 는 이미 켜져 있다 — 터미널을 닫아도 계속 돈다)`]
        : [
            '',
            '   터미널을 닫아도 돌게 하려면 이것도 한 번:',
            `     loginctl enable-linger ${user}`,
          ]),
      '',
      ...logon,
      '',
      '확인',
      `     systemctl --user status ${SERVICE_NAME}`,
      `     tail -f data/watch.log`,
      '',
      '끄려면',
      `     systemctl --user disable --now ${SERVICE_NAME}`,
    ].join('\n'),
  );
  console.log();
}

/**
 * 재고 수집 관리 콘솔을 만든다.
 *
 * 상위 프로젝트 폴더에 둔다 — 상품을 등록하는 사람이 여는 곳이지
 * 수집기를 고치는 사람이 여는 곳이 아니기 때문이다.
 */
async function manage(): Promise<void> {
  /* 가장 최근 연동 파일에서 관측을 읽는다. 없으면 표에 '수집 전' 으로 뜬다. */
  let observations = new Map<string, { inStock: number; total: number; checkedAt: string | null }>();
  let snapshot: string | null = null;
  try {
    const files = (await readdir(DATA_DIR))
      .filter((f) => f.startsWith('연동-') && f.endsWith('.json'))
      .sort();
    const latest = files.at(-1);
    if (latest) {
      const payload = JSON.parse(await readFile(join(DATA_DIR, latest), 'utf8'));
      snapshot = payload?.meta?.snapshot ?? null;
      observations = observationsOf(payload?.variants ?? [], payload?.meta?.generatedAt ?? null);
    }
  } catch {
    log.info('연동 파일을 읽지 못했다 — 재고 열은 비워 둔다');
  }

  const { byHost, namesByHost, slugsByHost } = bookmarkletCatalog();
  const html = consolePage(buildConsoleData({ observations, snapshot }), {
    batch: batchBookmarkletSource(byHost, namesByHost, slugsByHost),
    single: bookmarkletSource(),
  });

  const out = join(fileURLToPath(runtime.paths.app), '재고관리.html');
  await writeFile(out, html, 'utf8');

  log.ok(`관리 콘솔: ${out}`);
  console.log(`    ${browserPath(out)}`);
  console.log('    브라우저로 열면 된다. 카탈로그가 바뀌면 이 명령을 다시 돌린다.');
}

/**
 * 수집 파일에서 고시 항목(소재·취급주의·원산지)을 뽑아 상위 프로젝트에 넘긴다.
 *
 * 재고 수집과 같은 방문에서 이미 걷어 온 값이라 여기서 네트워크를 쓰지 않는다.
 */
/**
 * 공식몰 PDP 를 상위 프로젝트의 상품 폴더로 받아 온다.
 *
 *   npm run intake -- <PDP URL> [...]                    새 상품 폴더를 만든다
 *   npm run intake -- <URL> --into="Beta AR Jacket Men's"  기존 상품에 색상을 더한다
 *   npm run intake -- <URL> --dry                        무엇을 할지만 보여 준다
 *
 * 받아 온 뒤 상위 프로젝트에서 `npm run catalog:import` 을 돌려야 카탈로그에 들어간다.
 */
async function intake(args: Args): Promise<void> {
  const urls = args.positionals;

  /*
   * 서버가 페이지를 못 여는 브랜드(캐나다구스·TUMI)는 확장이 걷어 온 캡처에서 받는다.
   * 이미지 CDN 은 막혀 있지 않으므로 주소만 받아 오고 내려받는 일은 서버가 한다.
   */
  if (args.fromCaptures) {
    const dir = args.importDir ?? defaultCaptureDir();
    log.step(`캡처에서 상품 폴더 받아 오기 (${dir})`);
    const results = await intakeFromCaptures({
      dir,
      ...(args.gender ? { gender: args.gender } : {}),
      dryRun: args.dryRun,
    });

    let failed = 0;
    for (const r of results) {
      if (r.error) {
        log.warn(`${r.url}\n    ${r.error}`);
        failed += 1;
        continue;
      }
      log.info(`${r.productName} (${r.productCode ?? '코드 없음'}) → ${r.dir}`);
      for (const c of r.colours) {
        console.log(`      ${c.label.padEnd(24)} 이미지 ${String(c.files.length).padStart(2)}장 · ${c.cad === null ? 'CAD ?' : `CAD ${c.cad}`}`);
      }
      for (const s of r.skipped) log.warn(`    ${s}`);
      /*
       * 색상이 곧 주소인 브랜드는 주소 하나에 색상 하나뿐이다. 화면에서 본 나머지
       * 색상 주소를 그대로 보여 준다 — 손으로 찾아 적게 하면 결국 안 적는다.
       */
      if (r.moreColourUrls?.length) {
        console.log(`      이 상품엔 색상 주소가 ${r.moreColourUrls.length}개 더 있다 — 신규상품.txt 에 넣으면 다음 회차에 받는다`);
        for (const c of r.moreColourUrls) {
          console.log(`        ${(c.label ?? '이름 없음').padEnd(22)} ${c.url}`);
        }
      }
    }
    if (args.dryRun) {
      console.log('\n    --dry 라 아무것도 쓰지 않았다.');
      return;
    }
    /*
     * 어느 페이지에서 받아 왔는지 남긴다. 이걸 안 적으면 상품은 올라가는데
     * 재고 수집이 열 페이지를 몰라 재고만 영영 안 붙는다(실측: 6건).
     */
    await writeIntakeUrls(results);
    if (failed > 0) process.exitCode = 1;
    console.log(
      '\n    details.txt 의 원산지·소재를 채운 뒤 상위 프로젝트에서 반영:\n' +
        '      cd ..                        여기(스크래핑)에는 그 명령이 없다\n' +
        '      npm run catalog:import       카탈로그·이미지 재생성\n' +
        '      npm run db:seed -- --commit  DB 반영',
    );
    return;
  }

  if (urls.length === 0) {
    log.error(
      '공식몰 상품 URL 을 하나 이상 줘야 한다.\n' +
        '  예: npm run intake -- https://outlet.arcteryx.com/ca/en/shop/mens/sabre-sv-jacket-9910\n' +
        '  서버가 못 여는 브랜드(캐나다구스·TUMI)는: npm run intake -- --from-captures',
    );
    process.exitCode = 1;
    return;
  }

  log.step(`상품 폴더 받아 오기 (${urls.length}건)`);
  let failed = 0;
  const done: Awaited<ReturnType<typeof intakeProduct>>[] = [];

  for (const url of urls) {
    const r = await intakeProduct(url, { into: args.into ?? undefined, dryRun: args.dryRun });
    done.push(r);
    if (r.error) {
      log.warn(`${url}\n    ${r.error}`);
      failed += 1;
      continue;
    }
    const files = r.colours.reduce((n, c) => n + c.files.length, 0);
    log.info(`${r.productName} (${r.productCode ?? '코드 없음'}) → ${r.dir}`);
    for (const c of r.colours) {
      console.log(`      ${c.label.padEnd(24)} 이미지 ${String(c.files.length).padStart(2)}장 · ${c.cad === null ? 'CAD ?' : `CAD ${c.cad}`}`);
    }
    for (const s of r.skipped) log.warn(`    ${s}`);
    if (files === 0) failed += 1;
  }

  if (args.dryRun) {
    console.log('\n    --dry 라 아무것도 쓰지 않았다.');
    return;
  }
  /*
   * 색상별 공식몰 주소를 남긴다 — 캡처 경로만 적고 있었다. 알로처럼 색상마다 페이지가 다른 브랜드는
   * 이게 없으면 새 색상이 전부 첫 색상 페이지의 재고를 읽는다 (2026-12-14).
   */
  await writeIntakeUrls(done);
  if (failed > 0) process.exitCode = 1;
  console.log(
    '\n    상위 프로젝트에서 반영:\n' +
      '      cd ..                        여기(스크래핑)에는 그 명령이 없다\n' +
      '      npm run catalog:import       카탈로그·이미지 재생성\n' +
      '      npm run db:seed -- --commit  DB 반영',
  );
}

async function disclose(args: Args): Promise<void> {
  const dir = args.importDir ?? defaultCaptureDir();
  /*
   * 재고 반영 경로(위 importCaptures 뒤)와 같은 주소 → 상품 매핑을 쓴다. 없으면 slug 가
   * 안 실린 캡처(색상 페이지 · 북마클릿)가 통째로 버려진다 — 실측(2026-11-15): 이 명령을
   * 손으로 돌릴 때마다 캐나다구스 아동 7개의 원산지가 지워졌다. 네트워크는 쓰지 않는다.
   */
  const slugByUrl = new Map<string, string>();
  for (const t of catalogTargets()) for (const u of t.officialUrls) slugByUrl.set(canonicalUrl(u), t.slug);
  const { count } = await writeDisclosure(dir, (u) => slugByUrl.get(canonicalUrl(u)) ?? null);
  if (count === 0) {
    log.warn(
      '걷어 온 고시 항목이 없다.\n' +
        '  확장을 다시 만들어 크롬에서 새로고침한 뒤 한 번 더 수집해야 한다:\n' +
        '    npm run extension  →  chrome://extensions 에서 ⟳  →  지금 수집',
    );
    return;
  }
  console.log('    상위 프로젝트에서 반영: cd .. && npm run catalog:import && npm run db:seed -- --commit');
}

async function scan(args: Args): Promise<void> {
  const result = await runScan({
    brands: args.brands,
    limit: args.limit,
    newOnly: args.newOnly,
    fresh: args.fresh,
    skipSignals: args.skipSignals || !runtime.naver.enabled,
    skipKr: args.skipKr,
  });

  await mkdir(DATA_DIR, { recursive: true });
  const tag = stamp();

  const md = renderReport(result.results, result.signalsByBrand, result.fx, {
    startedAt: result.startedAt,
    durationMs: result.durationMs,
    newOnly: args.newOnly,
    limit: args.limit,
  });
  const mdPath = join(DATA_DIR, `소싱리포트-${tag}.md`);
  await writeFile(mdPath, md, 'utf8');

  const csvPath = join(DATA_DIR, `소싱리포트-${tag}.csv`);
  await writeFile(csvPath, toCsv(allRows(result.results)), 'utf8');

  const jsonPath = join(DATA_DIR, `소싱원자료-${tag}.json`);
  await writeFile(
    jsonPath,
    JSON.stringify(
      {
        meta: { startedAt: result.startedAt, durationMs: result.durationMs, fx: result.fx, args },
        results: result.results,
        signals: Object.fromEntries(result.signalsByBrand),
      },
      null,
      2,
    ),
    'utf8',
  );

  console.log();
  log.ok(`리포트  ${mdPath}`);
  log.ok(`CSV     ${csvPath}`);
  log.ok(`원자료  ${jsonPath}`);
}

/**
 * 북마클릿 수집 파일이 떨어지는 기본 위치.
 * WSL 에서는 브라우저가 Windows 쪽에서 돌기 때문에 리눅스 홈이 아니라
 * /mnt/c/Users/<사용자>/Downloads 에 저장된다.
 */
/**
 * 공식몰 검색 주소. 상품 페이지 주소를 모르는 '못 받은 상품'에 붙인다.
 * 카탈로그 이름의 한글 꼬리표(`(아울렛)` 등)는 공식몰 검색어가 아니므로 뗀다.
 */
function officialSearchUrl(brand: BrandKey, name: string): string | null {
  const query = name.replace(/\([^)]*\)/g, '').replace(/[가-힣]+/g, '').replace(/\s+/g, ' ').trim();
  return query ? (BRANDS[brand]?.ca.searchUrl?.(query) ?? null) : null;
}

function defaultCaptureDir(): string {
  return join(defaultDownloadsDir(), CAPTURE_SUBDIR);
}

/** 다운로드 폴더. 수집 파일은 그 아래 `재고수집` 에 모인다 (defaultCaptureDir). */
function defaultDownloadsDir(): string {
  /*
   * 윈도우 사용자명은 리눅스 사용자명과 다를 수 있다(실제로 달랐다).
   * 그래서 환경변수로 추측하지 않고 /mnt/c/Users 를 직접 훑는다.
   */
  const SYSTEM_PROFILES = new Set([
    'All Users',
    'Default',
    'Default User',
    'Public',
    'WsiAccount',
    'desktop.ini',
  ]);

  try {
    const candidates = readdirSync('/mnt/c/Users')
      .filter((name) => !SYSTEM_PROFILES.has(name))
      .map((name) => join('/mnt/c/Users', name, 'Downloads'))
      .filter((dir) => existsSync(dir));

    // 여러 계정이 있으면 최근에 쓴 쪽이 실사용 계정일 가능성이 높다
    const best = candidates
      .map((dir) => ({ dir, mtime: statSync(dir).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)[0];

    if (best) return best.dir;
  } catch {
    // WSL 이 아니거나 /mnt/c 가 없다 — 리눅스 홈으로 간다
  }

  return join(homedir(), 'Downloads');
}

/**
 * 북마클릿에 심을 카탈로그. `bookmarklet` 과 `stock` 이 **같은 함수**를 써야 한다 —
 * 심는 쪽과 대조하는 쪽이 갈리면 지문이 늘 어긋나 경고가 늑대소년이 된다.
 */
function bookmarkletCatalog(): {
  byHost: Record<string, string[]>;
  namesByHost: Record<string, string[]>;
  slugsByHost: Record<string, string[]>;
} {
  const targets = catalogTargets();
  const byHost: Record<string, string[]> = {};
  const namesByHost: Record<string, string[]> = {};
  const slugsByHost: Record<string, string[]> = {};

  for (const brand of ALL_BRAND_KEYS) {
    const mine = targets.filter((t) => t.brand === brand);
    if (mine.length === 0) continue;

    const codes = [...new Set(mine.flatMap((t) => t.codes))];
    const host = new URL(BRANDS[brand].ca.origin).hostname.replace(/^www\./, '');
    byHost[host] = codes;

    /*
     * 코드가 하나도 없는 브랜드는 이름으로 거른다. 그때 이름과 슬러그는
     * **같은 순서**여야 한다 — 북마클릿이 인덱스로 짝지어 "못 찾은 상품"을 보고한다.
     */
    const noCodes = codes.length === 0;
    /*
     * 성별을 붙인다. 카탈로그는 룰루레몬 남녀 조끼를 둘 다 같은 이름으로 들고 있어,
     * 그냥 찍으면 알림에 똑같은 줄이 두 번 뜬다.
     */
    const GENDER_KO = { men: '남성', women: '여성', unisex: '공용', kids: '키즈' } as const;
    namesByHost[host] = mine.map(
      (t) =>
        `${t.name} (${GENDER_KO[t.gender]})` +
        (noCodes || t.codes.length ? '' : ' — 코드 없음, 수집 불가'),
    );
    if (noCodes) slugsByHost[host] = mine.map((t) => nameSlug(t.name));
  }

  return { byHost, namesByHost, slugsByHost };
}

/**
 * 크롬 확장을 만들어 낸다.
 *
 * 북마클릿이 하는 일을 **같은 브라우저 안에서 타이머로** 돌린다.
 * 봇 방어를 지나는 것은 사용자의 진짜 브라우저 세션이기 때문이므로, 자동화는
 * 그 안에서만 성립한다(실측: 새 프로필 Playwright 는 헤드리스를 벗어도 막혔다).
 */
async function extension(args: Args): Promise<void> {
  const { dir, targets, missing, hosts, skipped, manual, needDetails, needImages } = await buildExtension({
    fresh: args.fresh,
    all: args.allBrands,
  });

  const byBrand = new Map<string, number>();
  for (const t of targets) {
    // 아직 등록 전인 상품은 브랜드를 못 읽을 수 있다. 그때는 '신규' 로 묶는다.
    const label = BRANDS[t.brand as BrandKey]?.labelKo ?? '신규';
    byBrand.set(label, (byBrand.get(label) ?? 0) + 1);
  }

  console.log();
  printTable([
    ['브랜드', '페이지'],
    ...[...byBrand.entries()].map(([b, n]) => [b, String(n)]),
  ]);
  console.log();
  log.ok(`대상 ${targets.length}페이지 · 호스트 ${hosts.length}개`);

  if (needDetails > 0) {
    log.info(
      `고시 항목(소재·취급·원산지)이나 제품 상세가 빈 상품 ${needDetails}건은 페이지 구획도 함께 걷는다.\n` +
        '  소재는 안 바뀌므로 채워지면 다음 빌드에서 저절로 꺼진다 — 매 회차 다시 걷지 않는다.',
    );
  }

  if (needImages > 0) {
    log.info(
      `아직 등록하지 않은 상품 ${needImages}건(신규상품.txt)은 **이미지 주소도 함께** 걷는다.\n` +
        '  이미지는 한 번만 받으면 되는 값이라, 등록이 끝나면 다음 빌드에서 저절로 꺼진다.\n' +
        '  받아 온 뒤:  npm run intake -- --from-captures',
    );
  }

  if (skipped.length > 0) {
    log.info(
      `${skipped.join('·')}는 확장에 넣지 않았다 — 서버에서 그냥 받아진다.\n` +
        '  npm run stock:all 이 이 브랜드를 자동 수집하면서 확장이 받아 둔 파일도 함께 읽는다.\n' +
        '  (확장까지 열면 같은 페이지를 두 번 긁는다. 굳이 넣으려면 --all-brands)',
    );
  }

  /*
   * 확장도 못 여는 브랜드. 대상에 넣어 두면 회차마다 열고 회차마다 실패하는데,
   * 실패가 로그에만 남아 아무도 안 본다. 사람이 해야 하는 일이면 사람에게 말한다.
   */
  if (manual.length > 0) {
    log.warn(
      `${manual.join('·')}는 확장도 열지 못한다 — 봇 방어가 확장이 연 탭을 막는다.\n` +
        '  이 브랜드는 사장님이 직접 상품 페이지를 열고 「RICKY 재고수집」 북마클릿을 눌러야 한다.\n' +
        '  npm run bookmarklet 으로 설치 페이지를 만든다.',
    );
  }

  if (missing.length > 0) {
    log.warn(`공식몰 URL 을 몰라 확장이 갈 수 없는 상품 ${missing.length}건`);
    for (const m of missing.slice(0, 6)) console.log(`    ${m.brand} ${m.name}`);
    if (missing.length > 6) console.log(`    … 외 ${missing.length - 6}건`);
    console.log('    북마클릿으로 한 번 받아 두면 URL 을 배우고, 그 다음부터 확장이 맡는다.');
  }

  console.log();
  console.log(
    [
      '설치 (한 번만)',
      '  1. 크롬 주소창에 chrome://extensions 입력',
      '  2. 오른쪽 위 "개발자 모드" 켜기',
      '  3. "압축해제된 확장 프로그램을 로드합니다" → 아래 폴더 선택',
      '',
      `     ${browserPath(dir)}`,
      '',
      '  4. 확장 아이콘을 눌러 주기를 고른다 (기본 6시간)',
      '',
      '카탈로그가 바뀌면 이 명령을 다시 돌리고 chrome://extensions 에서 새로고침(⟳).',
      '크롬이 켜져 있어야 돈다 — 꺼두면 그동안은 수집되지 않는다.',
      '',
      '받은 파일은 다운로드 폴더에 쌓인다. 터미널에서 한 번만 켜 두면',
      '수집이 끝나는 대로 파이프라인이 알아서 돈다:',
      '  npm run stock:watch',
      '',
      '한 번만 돌리려면 그대로:',
      '  npm run stock:all',
    ].join('\n'),
  );
  console.log();
}

async function bookmarklet(): Promise<void> {
  /*
   * 설치 페이지는 브라우저가 열 수 있는 곳에 둔다.
   * WSL 에서 브라우저는 Windows 쪽에서 돌기 때문에, 리눅스 홈에 두면
   * 경로를 손으로 옮겨 적어야 한다. 다운로드 폴더에 쓰는 편이 확실하다.
   */
  const dir = defaultDownloadsDir();
  const file = join(dir, 'ricky-북마클릿-설치.html');
  const winPath = toWindowsPath(file);

  try {
    await mkdir(dir, { recursive: true });
    /*
     * 사이트별 카탈로그 상품코드를 심는다.
     * 코드가 없는 브랜드(룰루레몬)에까지 필터를 걸면 전부 걸러져 0건이 되므로
     * 브랜드마다 따로 담고, 빈 목록은 "거르지 말라"는 뜻으로 쓴다.
     */
    const { byHost, namesByHost, slugsByHost } = bookmarkletCatalog();
    const targets = catalogTargets();
    const rows: string[][] = [['브랜드', '등록', '코드', '목록수집 동작']];

    for (const brand of ALL_BRAND_KEYS) {
      const mine = targets.filter((t) => t.brand === brand);
      if (mine.length === 0) {
        rows.push([BRANDS[brand].labelKo, '0', '-', '카탈로그에 없음 — 대상 아님']);
        continue;
      }
      const codes = [...new Set(mine.flatMap((t) => t.codes))];
      rows.push([
        BRANDS[brand].labelKo,
        String(mine.length),
        String(codes.length),
        codes.length === 0
          ? '등록 상품만 (이름으로 대조)'
          : codes.length < mine.length
            ? `등록 상품만 (코드 없는 ${mine.length - codes.length}건 제외)`
            : '등록 상품만',
      ]);
    }

    await writeFile(file, bookmarkletPage(byHost, namesByHost, slugsByHost), 'utf8');
    console.log();
    printTable(rows);
    console.log();
    console.log(bookmarkletHelp(winPath ?? file, dir));
  } catch {
    // 파일을 못 쓰면 코드라도 보여 준다
    console.log(bookmarkletHelp('(설치 페이지 생성 실패 — 아래 코드를 직접 북마크에 넣어라)', dir));
    console.log(bookmarkletSource());
  }
  console.log();
}

/**
 * 리눅스 경로를 윈도우 브라우저가 열 수 있는 형태로 바꾼다.
 *
 * WSL 안의 파일은 \\wsl.localhost\<배포판>\... 로 접근한다.
 * 이 변환이 없으면 리포트를 만들어 놓고 열 방법을 사람이 찾아야 한다.
 */
function browserPath(p: string): string {
  const win = toWindowsPath(p);
  if (win) return win;

  const distro = process.env.WSL_DISTRO_NAME;
  if (distro) return `\\\\wsl.localhost\\${distro}${p.replace(/\//g, '\\')}`;

  return p;
}

/** /mnt/c/... 를 윈도우 탐색기·브라우저가 아는 경로로 바꾼다. */
function toWindowsPath(p: string): string | null {
  const m = p.match(/^\/mnt\/([a-z])\/(.*)$/);
  if (!m) return null;
  return `${m[1]!.toUpperCase()}:\\${m[2]!.replace(/\//g, '\\')}`;
}

function help(): void {
  console.log(`
RICKY 소싱 리서치 파이프라인

  한국 인기도 신호 × 캐나다 공식몰 신제품 × CA/KR 가격 비교

사용법
  npm run doctor                     엔드포인트 생존 확인 (먼저 실행할 것)
  npm run stock:all                  자동 + 북마클릿을 한 번에 → 리포트 하나 (권장)
                                     등록된 상품만 조회한다
  npm run stock -- --brand=arcteryx,coach
                                     한 브랜드의 등록 상품만
  npm run stock:scan                 카탈로그 무시하고 사이트맵에서 훑는다 (탐색용)
  npm run stock -- --watch           watchlist.txt 의 URL 만 조회
  npm run bookmarklet                반자동 수집 북마클릿 설치 안내
  npm run extension                  크롬 확장 생성 (막힌 브랜드를 타이머로)
                                     --all-brands 면 자동 수집 브랜드까지 넣는다
  npm run stock -- --import          북마클릿 수집분 가져오기 (차단 브랜드용)
  npm run stock:watch                다운로드 폴더를 지켜보다 수집 파일이 떨어지면
                                     stock:all → Supabase 적재까지 자동으로 돌린다
                                     (--every=20 초 · --no-load 면 적재 생략)
  npm run autostart                  위 감시를 재부팅 후에도 자동으로 켜지게 등록
  npm run manage                     재고관리.html 생성 (공식몰 주소 넣는 곳)
  npm run intake -- <공식몰 상품 URL>  상품 폴더를 받아 온다 (이미지 + 가격.txt)
  npm run intake -- --from-captures  확장이 걷어 온 캡처에서 상품 폴더를 만든다
                                     (캐나다구스·TUMI — 서버가 페이지를 못 연다)
                                     --into="Beta AR Jacket Men's" 면 기존 상품에 색상만 더한다
                                     --dry 면 무엇을 받을지만 보여 준다
  npm run disclose                   고시 항목만 다시 추출 (stock:all 이 이미 한다)
  npm run signals -- --brand=coach   한국 인기도 신호만 수집
  npm run catalog -- --brand=arcteryx --new
                                     캐나다 카탈로그만 수집
  npm run scan -- --limit=40         전체 파이프라인 → data/ 에 리포트 생성

옵션
  --brand=<key[,key]>   대상 브랜드. 기본 전체
                        ${ALL_BRAND_KEYS.join(', ')}
  --limit=<n>           브랜드당 수집 상품 수 (기본 25)
  --new                 최근 ${runtime.newProductWindowDays}일 내 신제품만
  --fresh               캐시 무시하고 새로 수집
  --no-signals          네이버 인기도 신호 생략
  --no-kr               한국 가격 수집 생략 (CA 카탈로그만)
  --watch[=파일]        재고 조회 대상을 URL 목록 파일로 지정 (기본 watchlist.txt)
  --import[=디렉터리]   북마클릿 수집 파일을 읽는다 (기본 다운로드 폴더)
  --all                 자동 수집 + 북마클릿 수집을 한 번에 돌려 리포트 하나로 합친다
  --no-catalog          카탈로그를 무시하고 사이트맵에서 훑는다 (탐색용)
                        기본은 상위 프로젝트에 등록된 상품만 조회한다
  --into=<폴더명>       intake 전용. 상품 폴더명을 직접 준다
  --dry                 intake 전용. 파일을 쓰지 않고 무엇을 할지만 보여 준다
  --from-captures       intake 전용. 확장이 걷어 온 캡처에서 폴더를 만든다
                        (서버가 못 여는 브랜드 — 캐나다구스·TUMI)
  --gender=남성|여성    intake 전용. 주소·이름에 성별이 없을 때 준다

준비
  1) npm install
  2) npm run browsers            Playwright Chromium 설치
  3) cp .env.example .env        네이버 API 키 입력
`);
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  try {
    switch (args.command) {
      case 'doctor':
        await doctor(args.brands);
        break;
      case 'signals':
        await signalsOnly(args.brands);
        break;
      case 'catalog':
        await catalogOnly(args);
        break;
      case 'stock':
        await stock(args);
        break;
      case 'bookmarklet':
        await bookmarklet();
        break;
      case 'intake':
        await intake(args);
        break;
      case 'disclose':
        await disclose(args);
        break;
      case 'kr-prices': {
        // 한국 공식몰 정발가 — 코치·폴로 (src/details/kr-prices.ts)
        const r = await collectKrPrices({ fresh: args.fresh });
        log.info(`한국 정발가 ${r.found}건 → ${r.file}`);
        for (const m of r.missed) log.info(`  - ${m}`);
        log.info('카탈로그에 실으려면: npm run catalog:import → npm run db:seed -- --commit (상위 폴더)');
        break;
      }
      case 'manage':
        await manage();
        break;
      case 'autostart':
        await autostart(args);
        break;
      case 'watch':
        await watch(args);
        break;
      case 'extension':
        await extension(args);
        break;
      case 'scan':
      case 'compare':
        await scan(args);
        break;
      default:
        help();
    }
  } catch (err) {
    if (err instanceof NaverNotConfiguredError) {
      log.error(err.message);
      process.exitCode = 1;
      return;
    }
    throw err;
  } finally {
    await closeBrowser();
  }
}

main().catch((err) => {
  log.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exitCode = 1;
});
