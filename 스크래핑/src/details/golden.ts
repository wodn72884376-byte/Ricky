/**
 * 채점용 정답지 — 실제로 걷은 원문과 그때의 판독 결과 (2026-12-23).
 *
 * 수집 파일은 300MB 가 넘고 이 컴퓨터에만 있다. 상품마다 **서로 다른 판독을 낸 회차**만 남기고
 * 고시와 상관없는 구획(리뷰 CSS·메뉴)을 덜어 저장소에 둔다. 추천 상품·할인 문구처럼 판독기를
 * 헷갈리게 하는 구획은 남긴다 — 그게 시험의 절반이다.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { DocSection } from '../stock/bookmarklet.ts';
import { mergeRounds } from './collect.ts';
import { readDisclosure } from './disclose.ts';
import { compareReading, reading, type Change, type Reading } from './score.ts';

export type Golden = Record<string, { expect: Reading; rounds: DocSection[][] }>;

export const GOLDEN_PATH = fileURLToPath(new URL('../__tests__/fixtures/disclosure-golden.json', import.meta.url));

export const readGolden = (): Golden =>
  existsSync(GOLDEN_PATH) ? (JSON.parse(readFileSync(GOLDEN_PATH, 'utf8')) as Golden) : {};

export const judge = (rounds: DocSection[][]): Reading => reading(mergeRounds(rounds.map(readDisclosure)));

/** 정답지의 원문을 지금 규칙으로 다시 읽어 견준다. */
export function scoreGolden(golden: Golden): Change[] {
  return Object.entries(golden).flatMap(([slug, g]) => compareReading(slug, g.expect, judge(g.rounds)));
}

const RELEVANT =
  /\d\s?%|wash|bleach|\biron\b|tumble|dry ?clean|wipe|made in|import|origin|material|fabric|composition|care|softener|소재|세탁|취급|원산지/i;
const MAX_TEXT = 2500;

/** 회차를 줄인다. 줄인 원문이 **같은 판독**을 내지 않으면 덜 줄인 것을 쓴다. */
export function trimRounds(rounds: DocSection[][]): DocSection[][] {
  const want = JSON.stringify(judge(rounds));
  const same = (r: DocSection[][]) => JSON.stringify(judge(r)) === want;

  const byReading = new Map<string, DocSection[]>();
  for (const r of rounds) {
    const k = JSON.stringify(readDisclosure(r));
    byReading.delete(k); // 마지막으로 나온 자리로 옮긴다 — 합칠 때 순서가 뜻을 갖는다
    byReading.set(k, r);
  }
  const distinct = [...byReading.values()];
  const base = same(distinct) ? distinct : rounds;
  const slim = base
    .map((r) => r.filter((s) => (s.t ?? '').length <= MAX_TEXT && RELEVANT.test(`${s.h}\n${s.t}`)))
    .filter((r) => r.length > 0);
  return same(slim) ? slim : base;
}

export function writeGolden(golden: Golden): void {
  const lines = Object.keys(golden)
    .sort()
    .map((slug) => `${JSON.stringify(slug)}: ${JSON.stringify(golden[slug])}`);
  // 상품마다 한 줄 — 바뀐 상품만 diff 에 보인다
  writeFileSync(GOLDEN_PATH, `{\n${lines.join(',\n')}\n}\n`, 'utf8');
}
