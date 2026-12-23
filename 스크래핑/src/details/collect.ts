/**
 * 수집 파일에서 고시 항목을 뽑아 상위 프로젝트가 읽을 파일로 만든다.
 *
 *   다운로드 폴더의 ricky-stock-*.json  →  스마일리키/scripts/product-disclosure.json
 *
 * 확장이 6시간마다 여는 페이지에서 이미 걷어 온 값이라 **추가 요청이 없다.**
 * `official-urls.json` 과 같은 자리에 두는 이유도 같다 — 카탈로그 임포트가
 * 손으로 관리하는 값을 먼저 읽고, 없으면 여기서 채운다.
 *
 * 원산지도 싣는다 — 규칙 5 는 실물 라벨 또는 그 상품의 공식몰 표기를 인정한다(2026-10-08 개정).
 * 라벨이 다르면 라벨이 이기므로, 확인한 사람이 details.txt 로 덮어쓸 수 있게
 * 원문(`originText`)을 함께 남긴다.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import { BRANDS, toBrandKey } from '../config/brands.ts';
import { runtime } from '../config/runtime.ts';
import { tryFetchText } from '../core/fetcher.ts';
import { log } from '../core/logger.ts';
import { detectBlockPage } from '../extract/blockpage.ts';
import { CAPTURE_FILE_PREFIX, type DocSection, type StockCapture } from '../stock/bookmarklet.ts';
import { readDisclosure, SNIFFED, type Disclosure } from './disclose.ts';
import { auditProduct, type AuditFinding } from './audit.ts';
import { catalogProducts } from '../stock/products.ts';
import { mergeProductText, readProductText, type ProductText } from './product-text.ts';

export type DisclosureFile = Record<
  string,
  { material?: string; care?: string; origin?: string; originText?: string; region?: string; source: string }
>;

/**
 * 캡처 하나에서 (슬러그 → 구획) 을 뽑는다. 목록수집은 파일 하나에 여러 상품이 들어 있다.
 *
 * **슬러그는 확장만 붙여 준다.** 확장은 카탈로그 대상을 열기 때문에 자기가 무슨 상품을
 * 여는지 알지만, 사람이 누르는 단건 북마클릿은 그냥 지금 페이지를 읽을 뿐이라 모른다.
 * 그래서 주소로도 찾을 수 있게 `slugOfUrl` 을 받는다 — 없으면 슬러그가 붙은 것만 쓴다.
 *
 * 실측 사고: 캐나다구스 8페이지를 북마클릿으로 걷었는데 고시 항목이 한 건도 안 들어왔다.
 * 확장이 못 열어서 북마클릿으로 받은 브랜드가 정작 여기서 통째로 버려지고 있었다.
 */
/**
 * 캡처 하나 → 상품마다 **페이지별** 구획 목록. 같은 상품의 색상 페이지가 여럿이면 모두 남긴다.
 *
 * 마지막 페이지만 남기면 앞 페이지에서 읽은 항목이 사라진다 — 실측(2026-11-15): 캐나다구스
 * 아동 7개가 색상마다 페이지가 따로인데, 마지막 색상 페이지에 원산지 줄이 없어서
 * `MADE IN CANADA` 가 통째로 빠졌다. 페이지마다 한 회차로 보고 mergeRounds 가 합친다.
 */
export function roundsBySlug(
  capture: StockCapture,
  slugOfUrl?: (url: string) => string | null,
): Map<string, DocSection[][]> {
  const out = new Map<string, DocSection[][]>();
  const items: Array<{ url?: string; slug?: string; sections?: DocSection[] }> = capture.batch
    ?.length
    ? (capture.batch as Array<{ url?: string; slug?: string; sections?: DocSection[] }>)
    : [{ url: capture.url, sections: capture.sections }];
  for (const b of items) {
    if (!b.sections?.length) continue;
    const slug = b.slug || (b.url && slugOfUrl ? slugOfUrl(b.url) : null);
    if (!slug) continue;
    out.set(slug, [...(out.get(slug) ?? []), b.sections]);
  }
  return out;
}

export function sectionsBySlug(
  capture: StockCapture,
  slugOfUrl?: (url: string) => string | null,
): Map<string, DocSection[]> {
  const out = new Map<string, DocSection[]>();
  const items: Array<{ url?: string; slug?: string; sections?: DocSection[] }> = capture.batch
    ?.length
    ? (capture.batch as Array<{ url?: string; slug?: string; sections?: DocSection[] }>)
    : [{ url: capture.url, sections: capture.sections }];

  for (const b of items) {
    if (!b.sections?.length) continue;
    const slug = b.slug || (b.url && slugOfUrl ? slugOfUrl(b.url) : null);
    if (!slug) continue;
    // 나중에 받은 것이 이긴다 — 페이지가 바뀌면 새 값이 맞다.
    out.set(slug, b.sections);
  }
  return out;
}

/**
 * 서버가 직접 읽을 수 있는 상품 페이지 중 고시가 아직 빈 것.
 *
 * 확장은 봇 방어가 있는 브랜드만 연다. 노비스처럼 서버가 바로 받는 브랜드는 확장이
 * 안 가므로, 여기서 한 번씩 받는다 — 고시는 바뀌지 않는 값이라 캐시에서 다시 쓴다.
 */
export function serverDisclosurePages(): Array<{ slug: string; url: string }> {
  return catalogProducts()
    .filter((p) => p.officialUrl && serverReadable(p.brandSlug) && (!p.material || !p.care))
    .map((p) => ({ slug: p.slug, url: p.officialUrl! }));
}

function serverReadable(brandSlug: string): boolean {
  const brand = toBrandKey(brandSlug);
  if (!brand) return false;
  const ca = BRANDS[brand].ca;
  return ca.platform === 'shopify' && ca.transport === 'http' && !ca.automation;
}

/**
 * 이번에 못 읽은 서버 상품의 직전 값을 되살린다.
 *
 * '이번에 읽으려던 페이지' 만 보면 안 된다 — 고시가 다 찬 상품은 읽을 대상에서 빠지므로, 다 채운
 * 바로 다음 회차에 값이 파일에서 지워지고 그다음 카탈로그에서 소재·취급이 빈칸이 된다.
 * 실측(2026-12-23): 노비스 헤리티지 파카.
 */
export function keepServerValues(
  data: DisclosureFile,
  previous: DisclosureFile,
  serverSlugs: Iterable<string>,
): DisclosureFile {
  const out = { ...data };
  for (const slug of serverSlugs) if (!out[slug] && previous[slug]) out[slug] = previous[slug]!;
  return out;
}

async function readServerPages(
  pages: Array<{ slug: string; url: string }>,
): Promise<Map<string, DocSection[]>> {
  const out = new Map<string, DocSection[]>();
  for (const pg of pages) {
    const html = (await tryFetchText(pg.url))?.body;
    if (!html || detectBlockPage(html)) continue;
    const sections = sectionsFromHtml(html);
    if (sections.length) out.set(pg.slug, sections);
  }
  return out;
}

export async function collectDisclosure(
  dir: string,
  slugOfUrl?: (url: string) => string | null,
  serverPages: Array<{ slug: string; url: string }> = [],
): Promise<DisclosureFile> {
  return disclosureOf(await readRounds(dir, slugOfUrl, serverPages));
}

/** 상품마다 회차별 구획. 고시와 상세 문구가 같은 회차를 읽는다 — 파일을 두 번 열지 않는다. */
export async function readRounds(
  dir: string,
  slugOfUrl?: (url: string) => string | null,
  serverPages: Array<{ slug: string; url: string }> = [],
): Promise<Map<string, DocSection[][]>> {
  const files = (await readdir(dir))
    .filter((f) => f.startsWith(CAPTURE_FILE_PREFIX) && f.endsWith('.json'))
    .sort();

  /*
   * 상품마다 **회차 순서대로** 읽고, 항목마다 비어 있지 않은 마지막 값을 쓴다.
   *
   * 예전엔 마지막 캡처의 구획을 통째로 썼다. 그러면 나중 캡처가 메뉴 잡음뿐일 때
   * 앞에서 제대로 읽은 소재가 지워진다 — 확장은 고시가 이미 찬 상품의 구획을
   * 다시 걷지 않으므로, 나중 캡처일수록 오히려 빈손인 경우가 많다.
   */
  const bySlug = new Map<string, DocSection[][]>();
  for (const f of files) {
    try {
      const capture = JSON.parse(await readFile(join(dir, f), 'utf8')) as StockCapture;
      for (const [slug, pages] of roundsBySlug(capture, slugOfUrl)) {
        bySlug.set(slug, [...(bySlug.get(slug) ?? []), ...pages]);
      }
    } catch {
      // 형식이 다른 파일은 조용히 넘긴다 — import 쪽이 이미 세고 있다
    }
  }

  // 서버에서 받은 페이지는 지금 읽은 값이라 맨 뒤 회차로 둔다.
  for (const [slug, sections] of await readServerPages(serverPages)) {
    bySlug.set(slug, [...(bySlug.get(slug) ?? []), sections]);
  }

  return bySlug;
}

export function disclosureOf(bySlug: Map<string, DocSection[][]>): DisclosureFile {
  const out: DisclosureFile = {};
  for (const [slug, rounds] of bySlug) {
    const merged = mergeRounds(rounds.map(readDisclosure));
    const entry = toEntry(merged);
    if (entry) out[slug] = entry;
  }
  return out;
}

/** 회차들의 판독을 합친다. 항목마다 비어 있지 않은 **마지막** 값이 이긴다. */
export function mergeRounds(rounds: Disclosure[]): Disclosure {
  const last = <K extends keyof Disclosure>(k: K) =>
    [...rounds].reverse().find((r) => r[k])?.[k] ?? null;
  const withOrigin = [...rounds].reverse().find((r) => r.origin);
  return {
    material: last('material'),
    care: last('care'),
    origin: withOrigin?.origin ?? null,
    originText: withOrigin?.originText ?? null,
    region: withOrigin ? null : last('region'),
  };
}

function toEntry(d: Disclosure): DisclosureFile[string] | null {
  if (!d.material && !d.care && !d.origin && !d.region) return null;
  return {
    ...(d.material ? { material: d.material } : {}),
    ...(d.care ? { care: d.care } : {}),
    ...(d.origin ? { origin: d.origin } : {}),
    ...(d.originText ? { originText: d.originText } : {}),
    ...(d.region ? { region: d.region } : {}),
    source: 'collected',
  };
}

/**
 * 서버가 직접 받을 수 있는 페이지(노비스 같은 Shopify 상점)에서 고시 문장을 뽑는다.
 *
 * 브라우저 수집기의 `readSections` 가 하는 일을 HTML 문자열에 한다 — 머리말·메뉴·
 * 바닥글을 걷어 내고, 혼용률·관리 문장이 든 목록·문단만 구획으로 만든다.
 * 해석은 같은 `readDisclosure` 가 한다. 규칙을 두 벌 두지 않는다.
 */
export function sectionsFromHtml(html: string): DocSection[] {
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(header|nav|footer)\b[\s\S]*?<\/\1>/gi, ' ');
  const text = (s: string) =>
    s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const out: DocSection[] = [];
  const seen = new Set<string>();
  for (const m of body.matchAll(/<(li|p|dd|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const t = text(m[2]!);
    if (t.length < 6 || t.length > 500 || seen.has(t)) continue;
    if (!/\d{1,3}\s?%\s*[A-Za-z]|machine wash|hand wash|dry clean|do not (bleach|iron|tumble|wash)|tumble dry|lay flat|wipe clean|spot clean/i.test(t)) continue;
    seen.add(t);
    out.push({ h: SNIFFED, t });
  }
  return out;
}

export async function writeDisclosure(
  dir: string,
  slugOfUrl?: (url: string) => string | null,
  serverPages: Array<{ slug: string; url: string }> = serverDisclosurePages(),
): Promise<{ path: string; count: number }> {
  const rounds = await readRounds(dir, slugOfUrl, serverPages);
  const path = join(fileURLToPath(runtime.paths.app), 'scripts', 'product-disclosure.json');
  await writeProductText(rounds);

  /*
   * 서버에서 받는 페이지가 이번에 실패했으면 **직전 값을 남긴다.**
   * 서버 페이지는 캡처 파일이 없어 그 회차가 유일한 출처다 — 실패를 빈손으로 쓰면
   * 예전에 제대로 읽은 고시가 지워진다. 실측(2026-11-14): 노비스가 429 를 돌려줘
   * 3개 상품의 소재·관리가 파일에서 통째로 빠졌다.
   */
  const previous = await readFile(path, 'utf8')
    .then((t) => JSON.parse(t) as DisclosureFile)
    .catch(() => ({}) as DisclosureFile);
  const data = keepServerValues(disclosureOf(rounds), previous, [
    ...serverPages.map((p) => p.slug),
    ...catalogProducts().filter((p) => serverReadable(p.brandSlug)).map((p) => p.slug),
  ]);

  await writeAudit(auditRounds(rounds, data));

  const withNote = {
    _주석: [
      '확장·북마클릿이 상품 페이지에서 걷어 온 고시 항목. npm run disclose 로 다시 만든다.',
      'scripts/official-urls.json 과 달리 이 파일은 자동 생성이다 — 손으로 고치면 다음 실행에 덮인다.',
      '원산지(origin)는 그 상품 페이지가 말한 값이다 — 규칙 5 가 인정하는 출처라 카탈로그에 들어간다.',
      '실물 라벨이 다르면 라벨이 우선이다. 원본 폴더의 details.txt 에 적으면 이 값을 덮는다 (CLAUDE.md 규칙 5).',
    ],
    ...data,
  };

  await writeFile(path, `${JSON.stringify(withNote, null, 2)}\n`, 'utf8');
  const count = Object.keys(data).length;
  log.ok(`고시 항목 ${count}건 → ${path}`);
  return { path, count };
}

/**
 * 이번에 읽은 원문과 판독 결과를 견줘 빠진 것을 찾는다 (audit.ts).
 * 한 번도 못 읽은 상품은 원문이 없어 견줄 수 없다 — 카탈로그에서 고시가 빈 것만 '미수집' 으로 센다.
 */
export function auditRounds(rounds: Map<string, DocSection[][]>, data: DisclosureFile): AuditFinding[] {
  const out: AuditFinding[] = [];
  for (const [slug, r] of rounds) {
    const d = data[slug];
    out.push(
      ...auditProduct(slug, r, {
        material: d?.material ?? null,
        care: d?.care ?? null,
        origin: d?.origin ?? null,
        originText: d?.originText ?? null,
      }),
    );
  }
  for (const p of catalogProducts()) {
    if (rounds.has(p.slug) || data[p.slug]) continue;
    // 코치는 상품 페이지에 취급주의가 없고 소재는 색상별 사양으로 따로 받는다 — 여기서 열 페이지가 없다
    if (p.brandSlug === 'coach') continue;
    out.push(...auditProduct(p.slug, [], { material: p.material, care: p.care, origin: null, originText: null }));
  }
  return out;
}

/** `npm run stock:health` 가 읽어 새 누락을 알린다. */
export const AUDIT_FILE = '고시누락.json';

async function writeAudit(findings: AuditFinding[]): Promise<void> {
  const of = (kind: AuditFinding['kind']) => findings.filter((f) => f.kind === kind);
  const products = (kind: AuditFinding['kind']) => new Set(of(kind).map((f) => f.slug)).size;
  for (const f of of('missed')) {
    log.warn(`고시 누락 ${f.slug} · ${f.field === 'care' ? '취급주의' : '소재'}: 원문에 있는데 결과에 없다 — ${f.items.join(', ')}`);
  }
  log.info(
    `고시 점검: 누락 ${products('missed')}개 · 읽은 적 없음 ${products('unread')}개 · 공식몰에 표기 없음 ${products('absent')}개`,
  );
  await writeFile(
    join(fileURLToPath(runtime.paths.data), AUDIT_FILE),
    `${JSON.stringify({ checkedAt: new Date().toISOString(), findings }, null, 2)}\n`,
    'utf8',
  );
}

/**
 * 상품 상세 문구(소개 문단 · 디테일 목록) → `스마일리키/scripts/product-text.json`.
 * 카탈로그 임포트가 `details.txt` 에 없는 부분을 여기서 채운다 (scripts/brand-details.mjs).
 */
async function writeProductText(bySlug: Map<string, DocSection[][]>): Promise<void> {
  const data: Record<string, ProductText> = {};
  for (const [slug, rounds] of bySlug) {
    const t = mergeProductText(rounds.map(readProductText));
    if (t) data[slug] = t;
  }
  const path = join(fileURLToPath(runtime.paths.app), 'scripts', 'product-text.json');
  const withNote = {
    _주석: [
      '확장·북마클릿이 상품 페이지에서 걷어 온 상세 문구(HIGHLIGHTS · DETAILS). npm run disclose 로 다시 만든다.',
      '자동 생성 파일이다 — 손으로 고치면 다음 실행에 덮인다. 고칠 값은 상품 폴더의 details.txt 에 적는다(그쪽이 이긴다).',
      '영문 원문 그대로다. 한국어는 scripts/brand-details.mjs 의 문장 사전이 붙인다.',
    ],
    ...data,
  };
  await writeFile(path, `${JSON.stringify(withNote, null, 2)}\n`, 'utf8');
  log.ok(`상세 문구 ${Object.keys(data).length}건 → ${path}`);
}
