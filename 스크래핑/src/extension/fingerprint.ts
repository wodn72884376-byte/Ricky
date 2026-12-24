/**
 * 확장 코드의 지문.
 *
 * 크롬에 설치된 확장은 `npm run extension` 으로 새로 만들어도 **사람이 ⟳ 를 눌러야**
 * 바뀐다. 안 누르면 옛 코드가 계속 돈다 — 실측(2026-10-06~09): 랄프로렌 사이즈를 고친
 * 코드를 만들었지만 크롬은 사흘 동안 옛 확장으로 9번 수집했고, 아무 표시가 없었다.
 *
 * 확장이 실제로 싣고 다니는 코드 조각 전부로 계산한다. 같은 함수를 build(심기)와
 * import(대조)가 함께 쓴다 — 계산을 두 벌 두면 영영 안 맞는다.
 */
import { AUTH_WALL_SOURCE } from '../extract/authwall.ts';
import { collectorSource, fingerprint } from '../stock/bookmarklet.ts';
import { BACKGROUND_SOURCE } from './background.ts';
import { BUY_BACKGROUND, BUY_PAGE_SOURCE, BUY_RELAY_SOURCE, BUY_SOURCE } from './buy.ts';
import { COLLECTOR_TAIL } from './collector.ts';

export function extensionCodeFp(): string {
  return fingerprint(
    [
      AUTH_WALL_SOURCE, collectorSource(), COLLECTOR_TAIL, BACKGROUND_SOURCE,
      BUY_SOURCE, BUY_PAGE_SOURCE, BUY_BACKGROUND, BUY_RELAY_SOURCE,
    ].join('\n'),
  );
}
