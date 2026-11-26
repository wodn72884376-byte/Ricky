/**
 * 다운로드 폴더를 지켜보다가 수집 파일이 떨어지면 파이프라인을 돌린다.
 *
 * 확장이 수집을 마치면 `ricky-stock-*.json` 이 다운로드 폴더에 떨어진다. 그때
 * `stock:all` 을 사람이 다시 쳐야 하는 게 성가시다는 요구에서 나왔다.
 *
 * **왜 감시(inotify)가 아니라 폴링인가.** 크롬은 윈도우에서 돌고 다운로드 폴더는
 * `/mnt/c/...` 다. WSL2 의 drvfs 는 **윈도우 쪽 변경에 inotify 를 올려 주지 않는다** —
 * `fs.watch` 를 걸면 조용히 아무 일도 일어나지 않는다. 켜 뒀는데 안 도는 게 제일
 * 나쁜 실패라 처음부터 폴링으로 간다.
 *
 * 확장이 프로세스를 직접 띄울 수는 없다(MV3 는 네이티브 메시징 호스트를 따로
 * 설치해야 한다). 그래서 '파일이 떨어지는 것'을 신호로 쓴다 — 북마클릿으로 손수
 * 받은 파일도 똑같이 잡히는 게 덤이다.
 */
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { adoptStrayCaptures } from './adopt.ts';
import { CAPTURE_FILE_PREFIX } from './bookmarklet.ts';
import { log } from '../core/logger.ts';

/** 파일 이름 → 크기. 크기가 두 번 연속 같으면 다 받아졌다고 본다. */
export type Snapshot = Map<string, number>;

export type Diff = {
  /** 크기가 안정된 새 파일 — 이제 읽어도 된다 */
  settled: string[];
  /** 아직 받는 중이거나 이번에 처음 본 파일 — 다음 회차에 다시 본다 */
  growing: string[];
};

/**
 * 이번에 처리할 파일을 고른다.
 *
 * 받는 중인 파일을 읽으면 JSON 이 잘려 수집분을 통째로 버리게 된다. 그래서
 * **한 회차를 기다려 크기가 그대로일 때만** 처리한다.
 */
export function diffCaptures(prev: Snapshot, cur: Snapshot, processed: Set<string>): Diff {
  const settled: string[] = [];
  const growing: string[] = [];

  for (const [name, size] of cur) {
    if (processed.has(name)) continue;
    const before = prev.get(name);
    if (before !== undefined && before === size) settled.push(name);
    else growing.push(name);
  }

  return { settled: settled.sort(), growing: growing.sort() };
}

/** 다운로드 폴더에서 수집 파일만 훑는다. */
export async function snapshot(dir: string): Promise<Snapshot> {
  const out: Snapshot = new Map();
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return out; // 폴더가 잠깐 없을 수 있다 — 다음 회차에 다시 본다
  }

  for (const name of names) {
    if (!name.startsWith(CAPTURE_FILE_PREFIX) || !name.endsWith('.json')) continue;
    try {
      out.set(name, (await stat(join(dir, name))).size);
    } catch {
      // 훑는 사이에 사라졌다 — 무시한다
    }
  }
  return out;
}

/**
 * 켤 때 이미 있던 파일 가운데 **이미 처리한 것**.
 *
 * 처음엔 켤 때 있던 파일을 전부 처리한 것으로 쳤다 — 재시작마다 옛 수집분으로
 * 헛돌지 않게. 그런데 실측(2026-10-06~09): WSL 이 꺼져 있는 동안 확장이 3시간마다
 * 수집 파일을 떨어뜨렸고, 감시가 다시 켜지면서 그걸 전부 "이미 본 것"으로 넘겼다.
 * 서비스는 멀쩡히 돌고 있었는데 **사흘 동안 파이프라인이 한 번도 안 돌았다.**
 *
 * 그래서 기준을 "켤 때 있었나"가 아니라 "**마지막으로 파이프라인을 돌린 뒤에 생겼나**"로
 * 바꾼다. 파일 이름의 시각(`ricky-stock-<epoch>.json`)으로 가른다. 마지막 회차를
 * 모르면(아직 한 번도 안 돌렸으면) 전부 새것이다 — 한 번 돌면 그만이다.
 */
export function alreadyProcessed(names: Iterable<string>, lastRunAt: number | null): Set<string> {
  const out = new Set<string>();
  if (lastRunAt === null) return out;
  for (const name of names) {
    const epoch = Number(/^ricky-stock-(\d+)\.json$/.exec(name)?.[1]);
    // 이름에 시각이 없으면 언제 생겼는지 모른다 — 처리한 것으로 쳐서 헛돌지 않게 한다
    if (!Number.isFinite(epoch) || epoch <= lastRunAt) out.add(name);
  }
  return out;
}

export type WatchOptions = {
  dir: string;
  /**
   * 크롬이 이름·위치를 무시하고 떨어뜨린 수집 파일을 찾을 곳(다운로드 폴더). 주면 회차마다
   * 여기서 수집 파일을 내용으로 알아보고 `dir` 로 옮긴 뒤 훑는다 (stock/adopt.ts).
   */
  strayDir?: string;
  /**
   * 마지막으로 파이프라인을 돌린 시각(epoch ms). 이보다 새 파일은 켜자마자 처리한다.
   * 없으면 예전처럼 켤 때 있던 파일을 전부 건너뛴다.
   */
  lastRunAt?: number | null;
  /** 폴링 간격(ms). 기본 20초 — 사람이 기다리는 일이 아니라 자주 볼 이유가 없다. */
  everyMs?: number;
  /** 파일이 안정되면 부르는 것. 여기서 파이프라인을 돌린다. */
  onSettled: (files: string[]) => Promise<void>;
  /** 시험용. 몇 회차 돌고 멈춘다. */
  maxTicks?: number;
  sleep?: (ms: number) => Promise<void>;
};

export async function watchCaptures(opts: WatchOptions): Promise<void> {
  const everyMs = opts.everyMs ?? 20_000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  /*
   * 켤 때 이미 있던 파일 중 마지막 회차 **이전** 것만 처리한 것으로 친다.
   * 그 뒤에 생긴 파일(감시가 꺼져 있는 동안 들어온 것)은 첫 회차에 바로 돌린다.
   */
  const adopt = async () => {
    if (!opts.strayDir) return;
    const moved = await adoptStrayCaptures(opts.strayDir, opts.dir).catch(() => []);
    for (const m of moved) log.info(`  수집 파일 옮김: ${m.from} → ${m.to}`);
  };

  await adopt();
  const initial = await snapshot(opts.dir);
  const processed =
    opts.lastRunAt === undefined ? new Set<string>(initial.keys()) : alreadyProcessed(initial.keys(), opts.lastRunAt);
  let prev = initial;
  const pending = initial.size - processed.size;

  log.info(
    `지켜보는 중: ${opts.dir}\n` +
      `  ${everyMs / 1000}초마다 ${CAPTURE_FILE_PREFIX}*.json 을 확인한다 (이미 처리한 ${processed.size}개는 건너뛴다).\n` +
      (pending > 0 ? `  꺼져 있는 동안 들어온 ${pending}개를 첫 회차에 처리한다.\n` : '') +
      '  멈추려면 Ctrl+C.',
  );

  for (let tick = 0; opts.maxTicks === undefined || tick < opts.maxTicks; tick += 1) {
    await sleep(everyMs);

    await adopt();
    const cur = await snapshot(opts.dir);
    const { settled } = diffCaptures(prev, cur, processed);
    prev = cur;
    if (settled.length === 0) continue;

    for (const f of settled) processed.add(f);
    log.ok(`새 수집 파일 ${settled.length}개 — 파이프라인을 돌린다`);

    try {
      await opts.onSettled(settled);
    } catch (err) {
      /*
       * 한 번 실패했다고 감시를 끄지 않는다. 켜 두는 게 목적인데 조용히 죽으면
       * 사용자는 돌고 있는 줄 안다.
       */
      log.error(`파이프라인 실패 — 계속 지켜본다: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
