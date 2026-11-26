/**
 * 수집 구획에서 **상품 상세 문구**(소개 문단 + 디테일 목록)를 뽑는다.
 *
 *   readSections 의 `(상세) HIGHLIGHTS` · `(상세) DETAILS` …  →  { description, lines }
 *
 * 결과는 `스마일리키/scripts/product-text.json` 으로 가고, 카탈로그 임포트
 * (`scripts/brand-details.mjs`)가 `details.txt` 에 없는 부분을 여기서 채운다.
 * 번역은 여기서 하지 않는다 — 영문 원문 그대로다.
 */
import { DETAIL_HEAD } from './disclose.ts';
import type { DocSection } from '../stock/bookmarklet.ts';

export type ProductText = { description: string | null; lines: string[] };

/** 소개 문단을 담는 제목. 나머지(DETAILS · Features …)는 목록이다. */
const INTRO = /^(highlights|overview)$/i;
/** 목록 안에서 다시 나온 제목 줄. 줄로 싣지 않는다. */
const LABEL_LINE = /^(highlights|details|product details|features|product features|overview)$/i;

export function readProductText(sections: DocSection[]): ProductText | null {
  const detail = sections.filter((s) => (s.h ?? '').startsWith(DETAIL_HEAD));
  if (detail.length === 0) return null;

  let description: string | null = null;
  // 같은 목록이 바깥 제목(Product Details)과 안쪽 제목(Details)으로 두 번 잡힌다.
  // 줄이 가장 많은 것 하나를 쓴다 — 둘을 합치면 같은 줄이 두 번 나온다.
  let best: string[] = [];

  for (const s of detail) {
    const label = (s.h ?? '').slice(DETAIL_HEAD.length).trim();
    const rows = (s.t ?? '')
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l && !LABEL_LINE.test(l));
    if (rows.length === 0) continue;
    if (INTRO.test(label)) {
      description ??= rows.join(' ');
      continue;
    }
    if (rows.length > best.length) best = rows;
  }

  const lines = [...new Set(best)];
  if (!description && lines.length === 0) return null;
  return { description, lines };
}

/** 회차들을 합친다. 항목마다 비어 있지 않은 **마지막** 값이 이긴다 (mergeRounds 와 같은 규칙). */
export function mergeProductText(rounds: Array<ProductText | null>): ProductText | null {
  const got = rounds.filter((r): r is ProductText => r !== null);
  if (got.length === 0) return null;
  const description = [...got].reverse().find((r) => r.description)?.description ?? null;
  const lines = [...got].reverse().find((r) => r.lines.length > 0)?.lines ?? [];
  if (!description && lines.length === 0) return null;
  return { description, lines };
}
