import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { CAPTURE_SUBDIR } from './bookmarklet.ts';

/**
 * 북마클릿 수집 파일이 떨어지는 기본 위치.
 * WSL 에서는 브라우저가 Windows 쪽에서 돌기 때문에 리눅스 홈이 아니라
 * /mnt/c/Users/<사용자>/Downloads 에 저장된다.
 */
export function defaultCaptureDir(): string {
  return join(defaultDownloadsDir(), CAPTURE_SUBDIR);
}

/** 다운로드 폴더. 수집 파일은 그 아래 `재고수집` 에 모인다 (defaultCaptureDir). */
export function defaultDownloadsDir(): string {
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
