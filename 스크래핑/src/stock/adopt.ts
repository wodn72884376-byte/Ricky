/**
 * 이름이 바뀐 채 떨어진 수집 파일을 알아보고 재고수집 폴더로 옮긴다.
 *
 * **실측(2026-10-14 ~ 11-06).** 확장은 `ricky-stock-<epoch>.json` 으로 저장하라고 했는데
 * 크롬이 그 이름을 무시하고 `다운로드 (5).json` 으로 저장했다(다운로드 이름을 가로채는
 * 다른 확장이 있으면 이렇게 된다). 감시는 이름으로만 파일을 골랐으므로 **수집은 3시간마다
 * 정상으로 돌았는데 3주 동안 파이프라인이 한 번도 안 돌았다.** 재고 확인 시각이 멈춰
 * 신선도 게이트(규칙 6)에 걸려 결제가 열릴 수 없는 상태였다.
 *
 * 그래서 이름이 아니라 **내용**으로 알아본다. 수집 파일은 `{"v":2,...,"capturedAt":"…"`
 * 로 시작하는 한 줄 JSON 이다. 앞부분만 읽어 확인하고, 수집 시각으로 정식 이름을 붙여
 * 재고수집 폴더로 옮긴다. 이름이 맞는 파일(`ricky-stock-*.json`)도 다운로드 폴더 바로 아래에
 * 있으면 함께 옮긴다 — 예전 위치에 남은 것과 북마클릿으로 받은 것.
 */
import { mkdir, open, readdir, rename, stat, copyFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

import { CAPTURE_FILE_PREFIX } from './bookmarklet.ts';

/** 앞부분만 읽는다. 수집 파일은 1~2MB 지만 표지는 첫 몇백 바이트 안에 있다 */
const HEAD_BYTES = 4096;
/** 이보다 큰 JSON 은 수집 파일이 아니라고 본다 — 엉뚱한 대용량 파일을 열지 않는다 */
const MAX_BYTES = 64 * 1024 * 1024;
/** 막 생긴 파일은 다음 회차에 본다. 크롬이 다 쓰기 전에 옮기지 않게 */
const MIN_AGE_MS = 10_000;

const NAMED = /^ricky-stock-(\d+)\.json$/;

/**
 * 파일 앞부분이 수집 파일인지 보고, 맞으면 수집 시각(epoch ms)을 돌려준다.
 * 표지: `{"v":<숫자>` 로 시작하고 `"capturedAt":"<ISO>"` 와 `"jsonld":` 가 있다.
 */
export function captureEpochFromHead(head: string): number | null {
  if (!/^\{\s*"v"\s*:\s*\d+\s*,/.test(head)) return null;
  if (!head.includes('"jsonld"')) return null;
  const m = /"capturedAt"\s*:\s*"([^"]+)"/.exec(head);
  if (!m?.[1]) return null;
  const t = Date.parse(m[1]);
  return Number.isFinite(t) ? t : null;
}

/** 같은 시각 파일이 이미 있으면 1ms 씩 밀어 겹치지 않는 이름을 고른다 */
function freeName(epoch: number, taken: Set<string>): string {
  let e = epoch;
  while (taken.has(`${CAPTURE_FILE_PREFIX}${e}.json`)) e += 1;
  return `${CAPTURE_FILE_PREFIX}${e}.json`;
}

async function move(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch (e) {
    // 드라이브가 달라 rename 이 안 되면 복사 후 지운다
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
    await copyFile(from, to);
    await unlink(from);
  }
}

export type Adopted = { from: string; to: string };

/**
 * `downloadsDir` 바로 아래의 수집 파일을 `captureDir` 로 옮긴다. 옮긴 목록을 돌려준다.
 * 실패한 파일은 건너뛴다 — 감시를 멈추지 않는다.
 */
export async function adoptStrayCaptures(
  downloadsDir: string,
  captureDir: string,
  now: number = Date.now(),
): Promise<Adopted[]> {
  await mkdir(captureDir, { recursive: true });

  let names: string[];
  try {
    names = await readdir(downloadsDir);
  } catch {
    return [];
  }
  const taken = new Set(await readdir(captureDir).catch(() => [] as string[]));
  const out: Adopted[] = [];

  for (const name of names.sort()) {
    if (!name.toLowerCase().endsWith('.json')) continue;
    const from = join(downloadsDir, name);
    try {
      const st = await stat(from);
      if (!st.isFile() || st.size > MAX_BYTES || now - st.mtimeMs < MIN_AGE_MS) continue;

      let target: string;
      const named = NAMED.exec(name);
      if (named) {
        target = taken.has(name) ? freeName(Number(named[1]), taken) : name;
      } else {
        const fh = await open(from, 'r');
        let head = '';
        try {
          const buf = Buffer.alloc(Math.min(HEAD_BYTES, st.size));
          await fh.read(buf, 0, buf.length, 0);
          head = buf.toString('utf8');
        } finally {
          await fh.close();
        }
        const epoch = captureEpochFromHead(head);
        if (epoch === null) continue; // 수집 파일이 아니다 — 손대지 않는다
        target = freeName(epoch, taken);
      }

      await move(from, join(captureDir, target));
      taken.add(target);
      out.push({ from: name, to: target });
    } catch {
      // 다른 프로그램이 잡고 있거나 사라졌다 — 다음 회차에 다시 본다
    }
  }
  return out;
}
