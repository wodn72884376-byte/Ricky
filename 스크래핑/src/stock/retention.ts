/**
 * 지난 회차가 남긴 파일을 치운다.
 *
 * 재고 수집은 회차마다 리포트·CSV·스냅샷·적재 파일을 새로 쓴다. 두면 쌓이기만 한다 —
 * 실측 2026-09-04: `data/` 가 266건 100MB, 다운로드 폴더에 캡처 31건 12MB 였다.
 *
 * **그런데 용량이 문제가 아니다.** 캡처는 회차마다 **전부** 다시 읽히므로, 사흘 전 파일이
 * 계속 지금 재고에 섞여 든다. 고친 값이 옛 캡처에 덮여 되살아나는 일을 이 프로젝트에서
 * 여러 번 겪었다(잘린 상품명·제목을 소재로 오인한 값). 오래된 입력은 정리가 아니라 **교정**이다.
 *
 * 지우는 것은 **우리가 만든 이름뿐**이다. 다운로드 폴더에는 남의 파일이 훨씬 많다.
 */
import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { StockCapture } from './bookmarklet.ts';
import { canonicalUrl } from './import.ts';

/**
 * 회차 산출물의 이름. `재고-20260904033048.html` 처럼 접두어와 시각으로 이루어진다.
 * `제품상세-*` 는 여기 없다 — 그건 회차 산출물이 아니라 **누적해서 합쳐 읽는 원본**이라
 * 지우면 아크테릭스 고시 항목이 사라진다.
 */
const RUN_ARTEFACT = /^(재고|연동|소싱리포트|소싱원자료)-(\d{8,14})\.(html|csv|json)$/;

/** 확장·북마클릿이 떨어뜨린 수집 파일. `ricky-stock-<epoch>.json` */
const CAPTURE = /^ricky-stock-(\d+)\.json$/;

export type Prune = { keep: string[]; drop: string[] };

/**
 * 회차 산출물을 시각별로 묶어 최근 `keep` 회차만 남긴다.
 *
 * 파일 단위가 아니라 **회차 단위**로 센다 — 한 회차가 html·csv·json 을 함께 내므로,
 * 파일 수로 자르면 같은 회차의 절반만 남아 리포트에서 링크가 깨진다.
 */
export function pruneRunArtefacts(names: string[], keep: number): Prune {
  const stamps = new Set<string>();
  for (const n of names) {
    const m = RUN_ARTEFACT.exec(n);
    if (m) stamps.add(m[2]!);
  }
  const survive = new Set([...stamps].sort().slice(-Math.max(keep, 1)));

  const kept: string[] = [];
  const drop: string[] = [];
  for (const n of names) {
    const m = RUN_ARTEFACT.exec(n);
    if (!m) continue; // 우리 이름이 아니면 손대지 않는다
    (survive.has(m[2]!) ? kept : drop).push(n);
  }
  return { keep: kept, drop };
}

/**
 * 수집 파일은 **더 새 파일이 같은 주소를 전부 덮을 때만** 지운다.
 *
 * 처음에는 "최근 3건만 남긴다"로 만들었다가 사고를 냈다 — 실측 2026-09-04:
 * 캐나다구스 20건·룰루레몬 4건이 든 캡처가, 랄프로렌만 든 새 캡처 3건에 밀려
 * 지워졌다. **개수로 세면 브랜드가 통째로 사라진다.**
 *
 * 캡처는 같은 것을 다시 찍은 스냅샷이 아니다. 브랜드마다·목록마다 담긴 주소가 다르다.
 * 그러니 셀 것은 파일 수가 아니라 **주소의 덮임**이다. 새 파일이 그 주소를 이미
 * 갖고 있으면 옛 파일은 할 일이 끝난 것이고, 하나라도 그 파일에만 있으면 남긴다.
 *
 * 읽지 못한 파일은 남긴다. 무엇이 들었는지 모르는 것을 지우는 게 이 사고의 원인이었다.
 */
export function pruneCaptures(files: CaptureFile[]): Prune {
  const mine = files
    .filter((f) => CAPTURE.test(f.name))
    .sort((a, b) => Number(CAPTURE.exec(b.name)![1]) - Number(CAPTURE.exec(a.name)![1]));

  const covered = new Set<string>();
  const keep: string[] = [];
  const drop: string[] = [];

  for (const f of mine) {
    // 새것부터 본다. 이 파일에만 있는 주소가 하나라도 있으면 남긴다.
    const urls = f.urls ?? null;
    if (!urls || urls.length === 0 || urls.some((u) => !covered.has(u))) {
      keep.push(f.name);
      for (const u of urls ?? []) covered.add(u);
    } else {
      drop.push(f.name);
    }
  }
  return { keep, drop };
}

/** 수집 파일 하나와 그 안에 든 상품 주소들. 읽지 못했으면 `urls` 가 없다. */
export type CaptureFile = { name: string; urls: string[] | null };

/** 수집 파일에서 상품 주소를 뽑는다. 목록수집은 파일 하나에 여러 건이 들어 있다. */
export async function readCaptureFiles(dir: string, names: string[]): Promise<CaptureFile[]> {
  const out: CaptureFile[] = [];
  for (const name of names) {
    if (!CAPTURE.test(name)) continue;
    try {
      const raw = JSON.parse(await readFile(join(dir, name), 'utf8')) as StockCapture;
      const urls = raw.batch?.length
        ? raw.batch.map((b) => b.url).filter(Boolean)
        : raw.url
          ? [raw.url]
          : [];
      out.push({ name, urls: urls.map(canonicalUrl) });
    } catch {
      // 무엇이 들었는지 모르는 파일은 지우지 않는다
      out.push({ name, urls: null });
    }
  }
  return out;
}

async function apply(dir: string, drop: string[]): Promise<number> {
  let n = 0;
  for (const name of drop) {
    try {
      await rm(join(dir, name), { force: true });
      n += 1;
    } catch {
      // 남의 손에 열려 있을 수 있다. 못 지운 것이 회차를 막을 이유는 없다.
    }
  }
  return n;
}

/** 폴더가 없으면 조용히 0 이다 — 아직 한 번도 안 돌린 것뿐이다. */
async function namesIn(dir: string): Promise<string[]> {
  try {
    if (!(await stat(dir)).isDirectory()) return [];
    return await readdir(dir);
  } catch {
    return [];
  }
}

export async function sweep(opts: {
  dataDir: string;
  captureDir: string;
  keepRuns: number;
}): Promise<{ runs: number; captures: number }> {
  const runs = await apply(
    opts.dataDir,
    pruneRunArtefacts(await namesIn(opts.dataDir), opts.keepRuns).drop,
  );
  const names = await namesIn(opts.captureDir);
  const captures = await apply(
    opts.captureDir,
    pruneCaptures(await readCaptureFiles(opts.captureDir, names)).drop,
  );
  return { runs, captures };
}
