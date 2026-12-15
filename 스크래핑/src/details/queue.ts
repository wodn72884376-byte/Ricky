/**
 * 공식몰 URL 등록 대기열 처리 — 관리자 화면에 넣은 주소를 상품으로 만든다.
 *
 *   관리자 화면  →  intake_requests(queued)
 *   감시 서비스  →  여기: 브랜드별로 받아 온다
 *                    server       지금 공식몰을 열어 상품 폴더를 만든다
 *                    extension    신규상품.txt 에 넣는다 → 다음 확장 수집 때 이미지까지 걷는다 (waiting)
 *                    bookmarklet  사람이 그 페이지에서 북마클릿을 눌러야 한다 (waiting)
 *               →  수집이 끝난 회차마다 waiting 건을 캡처에서 받아 온다
 *               →  받아 온 게 있으면 catalog:import → db:seed --commit --new-only
 *               →  DB 에 생긴 상품을 찾아 요청에 연결한다 (done)
 *
 * DB 와 상위 프로젝트 스크립트는 `deps` 로 받는다 — 순서와 판단만 여기서 하고 시험한다.
 *
 * **이미 있는 상품은 건드리지 않는다.** 전체 시드는 `/admin` 에서 고친 값을 카탈로그
 * 값으로 되돌린다. 사람이 보지 않는 자동 경로라 `--new-only` 만 쓴다.
 */
import { BRANDS } from '../config/brands.ts';
import type { BrandKey } from '../core/types.ts';
import { brandFromUrl, canonicalUrl } from '../stock/import.ts';
import { LAYOUT, type IntakeResult } from './intake.ts';
import { judgeNewProduct, urlSelectsColour, type KnownProduct } from './dedupe.ts';

export type IntakeRequest = {
  id: string;
  url: string;
  gender: 'men' | 'women' | 'unisex' | 'kids' | null;
};

export type IntakeMode = 'server' | 'extension' | 'bookmarklet' | 'unsupported';

/** 이 주소를 어떻게 받아 오는가. 관리자 화면(src/lib/admin/intake.ts)과 같은 판단이어야 한다 */
export function intakeMode(url: string): IntakeMode {
  const brand: BrandKey | null = brandFromUrl(url);
  if (!brand || !LAYOUT[brand]) return 'unsupported';
  const automation = BRANDS[brand].ca.automation ?? 'auto';
  if (automation === 'manual') return 'bookmarklet';
  if (automation === 'bookmarklet') return 'extension';
  return 'server';
}

export type QueueDeps = {
  list: (status: 'queued' | 'waiting') => Promise<IntakeRequest[]>;
  set: (id: string, status: 'waiting' | 'failed', message: string) => Promise<void>;
  /**
   * DB 에서 그 상품을 찾아 연결한다. 못 찾으면 실패로 적는다.
   * `slug` 는 이미 등록된 상품에 색상을 더한 경우다 — 주소로는 못 찾는다(아래 주석).
   */
  done: (id: string, url: string, slug?: string) => Promise<void>;
  intakeServer: (url: string, gender: '남성' | '여성' | undefined) => Promise<IntakeResult>;
  /** 재고수집 폴더의 캡처 중 이미지가 실린 것을 상품 폴더로 만든다. 없으면 빈 배열 */
  intakeCaptures: () => Promise<IntakeResult[]>;
  /** 확장이 다음 수집 때 이 페이지에서 이미지까지 걷게 한다 */
  addToWishlist: (urls: string[]) => Promise<void>;
  /**
   * 끝난 요청(등록됨·이미 있음·실패)의 주소를 신규상품 목록에서 뺀다.
   * 목록이 스스로 빠지는 규칙(pendingIntakeUrls)은 색상을 고르는 주소를 '새 색상일 수 있다'며
   * 남겨 둔다 — 실측(2026-11-15): 등록이 끝난 캐나다구스 18건이 회차마다 다시 열렸다.
   * 끝났다는 것은 대기열이 정확히 안다.
   */
  dropFromWishlist: (urls: string[]) => Promise<void>;
  /** 받아 온 상품의 공식몰 주소를 상위 프로젝트에 적는다 (재고 수집이 열 페이지) */
  recordUrls: (results: IntakeResult[]) => Promise<void>;
  /** catalog:import → db:seed --commit --new-only. 둘 다 성공하면 true */
  rebuild: () => Promise<boolean>;
  /** 등록된 상품(카탈로그 + 관리자 화면). 이미 있는 상품을 다시 받지 않으려고 본다 */
  known: () => readonly KnownProduct[];
  /** 이미 등록된 상품이다 — 받지 않고 그 상품에 연결해 끝낸다 */
  alreadyRegistered: (id: string, slug: string, name: string) => Promise<void>;
  log: (line: string) => void;
};

const GENDER_DIR: Record<string, '남성' | '여성'> = { men: '남성', women: '여성' };

const ok = (r: IntakeResult) => !r.error && r.colours.some((c) => c.files.length > 0);

/**
 * 받아 왔지만 **새로 생긴 것이 없다** — 모든 색상이 이미 사진이 있거나 이미 등록된 색상이었다.
 * 실측(2026-11-11): Murray Parka 3색을 새 주소로 요청했는데 세 색상 모두 예전 주소로 이미 등록돼
 * 있었다. 받은 것이 없는데 '받아 옴'으로 처리해 DB 에서 주소로 찾다가 못 찾고 실패로 적었다.
 */
function nothingNew(r: IntakeResult): boolean {
  if (r.error) return false;
  return r.colours.every((c) => r.skipped.some((m) => m.startsWith(`${c.label}:`) && m.includes('이미')));
}

/**
 * 한 번 돈다. `afterCollection` 이면 확장 수집이 막 끝난 것이다 — 기다리던 건을 캡처에서 찾는다.
 * 돌려주는 값은 로그·시험용.
 */
export async function processIntakeQueue(
  deps: QueueDeps,
  opts: { afterCollection: boolean },
): Promise<{ done: number; failed: number; waiting: number }> {
  const succeeded: { req: IntakeRequest; result: IntakeResult }[] = [];
  let failed = 0;
  let waiting = 0;
  /** 끝난 요청의 주소 — 마지막에 신규상품 목록에서 뺀다 */
  const finished: string[] = [];

  const toWishlist: string[] = [];
  const known = deps.known();
  for (const req of await deps.list('queued')) {
    /*
     * 이미 등록된 상품이면 받지 않는다. 주소가 색상을 고르는 경우(캐나다구스 `?variant=`)는
     * 같은 코드라도 새 색상일 수 있어 그대로 받는다 — 받아 적는 단계가 기존 폴더에 색상으로 더하고,
     * 이미 있는 색상은 건너뛴다.
     */
    /*
     * 색상을 고르는 주소는 주소가 같아도 받으러 간다(2026-12-13). 받아 적는 단계가 이제 그 페이지의
     * **다른 색상까지** 만들고(캐나다구스 JSON-LD), 폴더가 없어진 상품은 다시 받는다 — 여기서 주소만 보고
     * 끝내면 둘 다 못 한다. 새로 생긴 것이 없으면 아래 nothingNew 가 '이미 등록된 상품' 으로 닫는다.
     */
    const v = judgeNewProduct(known, { url: req.url });
    if (v.existing && !urlSelectsColour(req.url)) {
      await deps.alreadyRegistered(req.id, v.existing.product.slug, v.existing.product.name);
      deps.log(`이미 등록된 상품이라 받지 않음: ${req.url} → ${v.existing.product.slug}`);
      finished.push(req.url);
      continue;
    }
    const mode = intakeMode(req.url);
    if (mode === 'unsupported') {
      await deps.set(req.id, 'failed', '이 브랜드는 아직 URL 등록을 지원하지 않습니다.');
      failed += 1;
      continue;
    }
    if (mode === 'extension') {
      toWishlist.push(req.url);
      await deps.set(req.id, 'waiting', '확장 수집 때 받아옵니다.');
      waiting += 1;
      continue;
    }
    if (mode === 'bookmarklet') {
      await deps.set(req.id, 'waiting', '공식몰이 자동 접근을 막습니다. 이 페이지를 열고 북마클릿을 눌러 주십시오.');
      waiting += 1;
      continue;
    }
    const result = await deps.intakeServer(req.url, req.gender ? GENDER_DIR[req.gender] : undefined);
    const prior = v.existing?.product;
    if (prior && nothingNew(result)) {
      await deps.alreadyRegistered(req.id, prior.slug, prior.name);
      finished.push(req.url);
      continue;
    }
    if (ok(result)) {
      succeeded.push({ req, result });
    } else {
      await deps.set(req.id, 'failed', result.error ?? '이미지를 한 장도 받지 못했습니다.');
      finished.push(req.url);
      failed += 1;
    }
  }
  if (toWishlist.length) await deps.addToWishlist(toWishlist);

  /*
   * 기다리는 요청도 **매번 다시 판단한다.** 넣을 때는 새 상품이었어도 그 사이에 같은 상품이
   * 다른 주소로 등록될 수 있다. 예전엔 넣을 때 한 번만 봐서, 실측(2026-11-15) 폴로 3건이
   * 이미 등록된 상품인데도 '수집 대기' 로 영영 남았다 — 확장 목록에서는 이미 빠져 있어
   * 캡처로 올 일도 없었다. 판단 규칙은 넣을 때와 같다(judgeNewProduct).
   */
  let pending = await deps.list('waiting');
  const stillWaiting: IntakeRequest[] = [];
  for (const req of pending) {
    const v = judgeNewProduct(known, { url: req.url });
    if (v.existing && !urlSelectsColour(req.url)) {
      await deps.alreadyRegistered(req.id, v.existing.product.slug, v.existing.product.name);
      deps.log(`기다리던 요청이 이미 등록된 상품이라 연결함: ${req.url} → ${v.existing.product.slug}`);
      finished.push(req.url);
    } else {
      stillWaiting.push(req);
    }
  }
  pending = stillWaiting;

  if (opts.afterCollection) {
    if (pending.length) {
      const results = await deps.intakeCaptures().catch(() => [] as IntakeResult[]);
      const allByUrl = new Map(results.map((r) => [canonicalUrl(r.url), r]));
      const byUrl = new Map(results.filter(ok).map((r) => [canonicalUrl(r.url), r]));
      /*
       * 받아 왔는데 폴더를 못 만든 건은 **실패로 알린다.** 예전엔 성공만 골라 보고 나머지는
       * 버려서, 요청이 '수집 대기' 로 영영 남았다 — 실측(2026-11-09): 캐나다구스 18건이
       * '성별을 읽지 못했다' 로 떨어졌는데 화면은 계속 다음 수집을 기다린다고 말했다.
       * 캡처에 아예 없는 건만 계속 기다린다(다음 회차에 올 수 있다).
       */
      const failedByUrl = new Map(
        results.filter((r) => !ok(r)).map((r) => [canonicalUrl(r.url), r.error ?? '이미지를 하나도 받지 못했습니다.']),
      );
      for (const req of pending) {
        const key = canonicalUrl(req.url);
        const prior = judgeNewProduct(known, { url: req.url }).existing?.product;
        const any = allByUrl.get(key);
        if (prior && any && nothingNew(any)) {
          await deps.alreadyRegistered(req.id, prior.slug, prior.name);
          finished.push(req.url);
          continue;
        }
        const result = byUrl.get(key);
        if (result) {
          succeeded.push({ req, result });
          continue;
        }
        const why = failedByUrl.get(key);
        if (why !== undefined) {
          await deps.set(req.id, 'failed', `받아 왔지만 등록하지 못했습니다: ${why}`);
          finished.push(req.url);
          failed += 1;
        }
      }
    }
  }

  if (succeeded.length === 0) {
    if (finished.length) await deps.dropFromWishlist(finished);
    return { done: 0, failed, waiting };
  }

  await deps.recordUrls(succeeded.map((s) => s.result));
  deps.log(`공식몰 URL 등록: ${succeeded.length}건 받아 옴 — 카탈로그·DB 반영`);
  const built = await deps.rebuild();
  for (const { req } of succeeded) {
    /*
     * 이미 등록된 상품에 색상을 더한 경우는 **코드로 찾은 상품**에 연결한다. DB·카탈로그에는 그 상품의
     * 예전 주소만 있어 새 주소로는 못 찾는다 — 캐나다구스가 사이트를 옮기며 주소 모양이 바뀌었다
     * (`/ca/en/pr/murray-parka-1741M.html` → `/en-ca/products/murray-parka-1741m?variant=…`).
     */
    const prior = judgeNewProduct(known, { url: req.url }).existing?.product;
    if (built) await deps.done(req.id, req.url, prior?.slug);
    else await deps.set(req.id, 'failed', '받아 왔지만 카탈로그 생성 또는 DB 반영에 실패했습니다. 수집 PC 의 watch.log 를 확인해 주십시오.');
    finished.push(req.url);
  }
  await deps.dropFromWishlist(finished);
  return built ? { done: succeeded.length, failed, waiting } : { done: 0, failed: failed + succeeded.length, waiting };
}
