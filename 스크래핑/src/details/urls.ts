/**
 * 받아 온 상품이 **어느 페이지에서 왔는지** 상위 프로젝트에 알려 준다.
 *
 *   intake 가 만든 색상 폴더  →  스마일리키/scripts/product-urls.json
 *
 * **없어서 생긴 사고.** 캐나다구스·TUMI 6건이 카탈로그에 `officialUrl = 없음` 으로
 * 들어갔다. 폴더와 이미지와 가격은 다 받아 놓고, 정작 그 값을 어디서 읽어 왔는지는
 * 아무 데도 안 적었기 때문이다. 그러면 재고 수집이 열 페이지를 모른다 —
 * 상품은 화면에 멀쩡히 있는데 재고만 영영 안 붙는다.
 *
 * `product-disclosure.json` 과 같은 자리·같은 규칙이다. 임포터는 손으로 관리하는
 * `official-urls.json` 을 먼저 읽고, 없으면 여기서 채운다.
 *
 * **슬러그가 아니라 폴더 경로로 적는다.** 슬러그를 만드는 규칙은 임포터에 있고,
 * 여기서 그걸 흉내 내면 두 곳이 서로 다르게 변해도 아무도 모른다. 폴더는 둘 다 아는 값이다.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runtime } from '../config/runtime.ts';
import { log } from '../core/logger.ts';
import type { IntakeResult } from './intake.ts';

export type UrlFile = Record<string, { url: string }>;

const NOTE = [
  'intake 가 받아 온 상품의 공식몰 주소. 키는 색상 폴더 경로다.',
  'scripts/official-urls.json 과 달리 이 파일은 자동 생성이다 — 손으로 고치면 다음 실행에 덮인다.',
  '손으로 정한 값이 필요하면 official-urls.json 에 적어라. 그쪽이 언제나 이긴다.',
];

/** 폴더 경로는 OS 와 무관하게 `/` 로 적는다 — 파일이 저장소에 들어간다. */
const asKey = (relDir: string, colour: string) => `${relDir}/${colour}`.split('\\').join('/');

/** 받아 온 결과에서 (색상 폴더 → 주소) 를 뽑는다. 실패한 건은 적지 않는다. */
export function urlsOf(results: IntakeResult[]): UrlFile {
  const out: UrlFile = {};
  for (const r of results) {
    if (r.error) continue;
    for (const c of r.colours) {
      // 이미지를 한 장도 못 받은 색상은 폴더가 비어 임포터가 건너뛴다. 적어 둘 이유가 없다.
      if (c.files.length === 0) continue;
      // 색상마다 주소가 따로인 경우(캐나다구스 `?variant=`) 그 색상의 주소를 적는다
      out[asKey(r.dir, c.label)] = { url: c.url ?? r.url };
    }
  }
  return out;
}

export async function writeIntakeUrls(
  results: IntakeResult[],
): Promise<{ path: string; count: number }> {
  const path = join(fileURLToPath(runtime.paths.app), 'scripts', 'product-urls.json');

  /*
   * 이번에 받은 것만 쓰면 지난번에 받아 둔 상품의 주소가 통째로 사라진다.
   * 캡처는 회차마다 다르므로 늘 일부만 들어온다 — 합쳐 두는 쪽이 맞다.
   */
  let existing: UrlFile = {};
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) {
      if (k.startsWith('_')) continue;
      const url = (v as { url?: unknown })?.url;
      if (typeof url === 'string' && url) existing[k] = { url };
    }
  } catch {
    existing = {}; // 파일이 없는 것은 정상이다
  }

  const merged = { ...existing, ...urlsOf(results) };
  const ordered = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)));

  await writeFile(path, `${JSON.stringify({ _주석: NOTE, ...ordered }, null, 2)}\n`, 'utf8');
  log.ok(`공식몰 주소 ${Object.keys(ordered).length}건 → ${path}`);
  return { path, count: Object.keys(ordered).length };
}
