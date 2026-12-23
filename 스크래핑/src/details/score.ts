/**
 * 판독 규칙 채점 (2026-12-23). 규칙을 고치기 전 결과와 고친 뒤 결과를 견준다.
 *
 * 문장이 다듬어지는 것은 괜찮고 **낱말이 사라지는 것**은 안 된다. 그래서 낱말 단위로 본다 —
 * `Do not bleach` 가 빠지거나 `38% Lycra` 가 빠지면 어느 자리든 걸린다.
 */
import type { Disclosure } from './disclose.ts';

const FIELDS = ['material', 'care', 'origin', 'region'] as const;
export type Reading = Partial<Record<(typeof FIELDS)[number], string | null>>;
export type Change = {
  slug: string;
  field: (typeof FIELDS)[number];
  kind: 'lost' | 'changed' | 'gained';
  /** 사라진 낱말. lost 일 때만 찬다 */
  words: string[];
  before: string | null;
  after: string | null;
};

export const reading = (d: Disclosure): Reading =>
  Object.fromEntries(FIELDS.flatMap((f) => (d[f] ? [[f, d[f]]] : [])));

/** 낱말마다 **몇 번** 나왔는지 센다 — `100% Nylon` 이 겉감·안감 둘인데 하나만 남은 것도 잡는다. */
function counts(s: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const w of s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) out.set(w, (out.get(w) ?? 0) + 1);
  return out;
}

export function compareReading(slug: string, before: Reading, after: Reading): Change[] {
  const out: Change[] = [];
  for (const field of FIELDS) {
    const b = before[field] ?? null;
    const a = after[field] ?? null;
    if (b === a) continue;
    if (!b) {
      out.push({ slug, field, kind: 'gained', words: [], before: b, after: a });
      continue;
    }
    const have = counts(a ?? '');
    const words = [...counts(b)].filter(([w, n]) => (have.get(w) ?? 0) < n).map(([w]) => w);
    // 원산지는 나라 이름이라 '낱말이 늘어난 것' 도 다른 값이다
    const lost = words.length > 0 || field === 'origin';
    out.push({ slug, field, kind: lost ? 'lost' : 'changed', words, before: b, after: a });
  }
  return out;
}
