/**
 * 캡처에 실려 온 **아직 모르는 색상 주소**를 모은다.
 *
 * 색상이 곧 주소인 브랜드(캐나다구스·TUMI)는 주소 하나에 색상 하나뿐이다. 그래서
 * 상품을 등록해도 색상이 한두 개로 끝나는데, 그 사실이 어디에도 안 나타난다 —
 * 실측: 캐나다구스 3상품이 색상 1~2개로, TUMI 3상품이 1개로 등록을 마쳤고
 * 사장님이 화면을 보고서야 알았다.
 *
 * 수집기는 이미 페이지에서 색상 주소를 걷어 온다. 여기서는 **카탈로그가 모르는 것만**
 * 골라 낸다. 값을 만들지 않는다 — 화면에 있던 링크를 그대로 되돌려 줄 뿐이다.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CAPTURE_FILE_PREFIX, type BatchItem, type StockCapture } from './bookmarklet.ts';

export type UnknownColour = { label: string | null; url: string; from: string };

/**
 * **한 색상을 가리키는 페이지**의 열쇠. 쿼리를 살려 둔다.
 *
 * `canonicalUrl` 은 쓸 수 없다 — 그건 재고를 상품 단위로 묶으려고 쿼리를 떼는데,
 * 캐나다구스는 **쿼리가 곧 색상**이다(`?Color=9061` / `?Color=9955`).
 * 떼고 보면 모든 색상이 한 주소가 되어 새 색상이 하나도 안 남는다.
 *
 * 확장 대상 목록(`신규상품.txt`)도 같은 뜻의 열쇠를 써야 한다 — 거기서 쿼리를 떼면
 * 한 색상만 등록된 상품의 **나머지 색상 주소가 전부 "이미 아는 것"으로 걸러진다.**
 */
export function colourKey(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    /*
     * 검색·추적 꼬리는 페이지를 바꾸지 않는다. 남겨 두면 같은 상품이 다른 주소로 보여
     * 중복 등록된다 — 실측: 폴로 Quarter-Zip 이 검색 결과 주소(`…&q=…&start=1`)로 등록돼 있었다.
     * 색상을 고르는 쿼리(`variant` · `Color` · `dwvar_…`)는 남긴다.
     */
    for (const k of [...u.searchParams.keys()]) {
      if (/^(q|start|lang|rootlevelcat|br|srsltid|gclid|fbclid|ref|utm_.*)$/i.test(k)) u.searchParams.delete(k);
    }
    u.searchParams.sort();
    return u.href.replace(/\/$/, '');
  } catch {
    return url.split('#')[0] ?? url;
  }
}

/** 캡처 하나에서 (상품 → 색상 주소) 를 꺼낸다. 단건·목록 어느 모양이든 같다. */
export function colourLinksOf(capture: StockCapture): BatchItem[] {
  const items: BatchItem[] = capture.batch?.length
    ? capture.batch
    : [{ url: capture.url, title: capture.title, jsonld: capture.jsonld ?? [], ...(capture.colourUrls ? { colourUrls: capture.colourUrls } : {}) }];
  return items.filter((i) => i.colourUrls?.length);
}

/**
 * 카탈로그가 모르는 색상 주소만 남긴다.
 *
 * `known` 은 카탈로그가 아는 주소 전부다. 같은 주소를 색상 링크로 다시 보고하면
 * 목록이 이미 가진 것으로 채워지고, 그러면 아무도 안 본다.
 */
/**
 * 색상이 아니라 **사이즈** 링크인가.
 *
 * 캐나다구스 사이즈 스와치도 주소에 색상을 달고 다닌다 — `?Color=9394&Size=XS`.
 * 수집기에서도 거르지만 **이미 받아 둔 캡처**에는 남아 있다(실측: 48건 중 절반).
 * 목록이 사이즈로 채워지면 그걸 신규상품.txt 에 넣는 순간 같은 색을 사이즈 수만큼 받는다.
 */
const SIZE_LABEL = /^(XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-4]XL|[2-4]XS|([5-9]|1[0-5])(\.5)?)$/i;

export function isSizeLink(c: { label: string | null; url: string }): boolean {
  if (/[?&]size=/i.test(c.url)) return true;
  return c.label !== null && SIZE_LABEL.test(c.label.trim());
}

export function pickUnknown(items: BatchItem[], known: Iterable<string>): UnknownColour[] {
  const have = new Set([...known].map(colourKey));
  const out = new Map<string, UnknownColour>();
  for (const item of items) {
    have.add(colourKey(item.url));
    for (const c of item.colourUrls ?? []) {
      if (isSizeLink(c)) continue;
      const key = colourKey(c.url);
      if (have.has(key) || out.has(key)) continue;
      out.set(key, { label: c.label, url: c.url, from: item.url });
    }
  }
  return [...out.values()];
}

export async function unknownColourUrls(
  dir: string,
  known: Iterable<string>,
): Promise<UnknownColour[]> {
  let files: string[];
  try {
    files = (await readdir(dir)).filter(
      (f) => f.startsWith(CAPTURE_FILE_PREFIX) && f.endsWith('.json'),
    );
  } catch {
    return [];
  }

  const items: BatchItem[] = [];
  for (const f of files.sort()) {
    try {
      items.push(...colourLinksOf(JSON.parse(await readFile(join(dir, f), 'utf8')) as StockCapture));
    } catch {
      // 깨진 파일은 건너뛴다 — 여기서 멈출 이유가 없다.
    }
  }
  return pickUnknown(items, known);
}
