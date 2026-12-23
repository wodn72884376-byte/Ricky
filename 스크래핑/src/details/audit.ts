/**
 * 고시 누락 감지 (2026-12-23).
 *
 * 원문에는 소재·세탁 문구가 있는데 판독 결과에는 없는 것을 찾는다. 룰루레몬 Wunder Puff 는 원문이
 * 21회차 쌓여 있는데도 취급주의가 비어 있었고, 사람이 공식몰을 열어 보고서야 알았다.
 *
 * **판독기(disclose.ts)의 규칙을 가져다 쓰지 않는다.** 같은 정규식으로 검사하면 판독기가 모르는
 * 문구는 검사기도 모른다. 여기는 넓고 단순하게 보고, 틀리면 사람이 한 번 더 보면 된다.
 */
import type { DocSection } from '../stock/bookmarklet.ts';
import type { Disclosure } from './disclose.ts';

export type AuditKind =
  /** 원문에 있는데 결과에 없다 — 판독기를 고쳐야 한다 */
  | 'missed'
  /** 페이지를 읽었지만 원문에 소재·세탁 문구가 없다 — 공식몰에 없거나 수집기가 못 담았다 */
  | 'absent'
  /** 상세 구획을 한 번도 못 읽었다 — '페이지에 없다' 고 말하면 안 된다 */
  | 'unread';

export type AuditFinding = { slug: string; kind: AuditKind; field: 'material' | 'care'; items: string[] };

const CARE_SIGNALS: ReadonlyArray<readonly [string, RegExp]> = [
  ['기계 세탁', /machine[ -]wash/i],
  ['손세탁', /hand[ -]wash/i],
  ['물세탁 금지', /do not wash/i],
  ['표백 금지', /do not bleach/i],
  ['건조기', /tumble[ -]dry/i],
  ['다림질', /\biron\b/i],
  ['드라이클리닝', /dry[ -]?clean/i],
  ['뉘어서 건조', /(?:lay|dry) flat/i],
  ['걸어서 건조', /(?:line|hang|drip)[ -](?:to )?dry/i],
  ['닦기', /(?:wipe|spot)[ -]clean/i],
  ['같은 색끼리', /with like colou?rs/i],
  ['단독 세탁', /wash separately/i],
  ['뒤집어서', /(?:wash|turn)[a-z ]{0,20} inside out/i],
  ['유연제 금지', /fabric softener/i],
];

/** 세탁 지시가 아닌 표기. 목록에 섞여 와도 누락이 아니다. */
const NOT_CARE = /non-textile parts|uv protection|responsible down|certified|this (?:product|item)|recycled|\d\s?%/i;

const CARE_HEAD = /^\(?혼용률·관리|^(?:materials?|fabric)\s*(?:&|and)\s*care|^care\b|^fabrication|취급|세탁/i;
const MATERIAL_HEAD = /^\(?혼용률·관리|^materials?\b|^fabrication|^composition|소재/i;
const DETAIL = /^\(상세\)/;

const unglue = (s: string) =>
  s.replace(/([a-z)])([A-Z])/g, '$1 $2').replace(/([a-z0-9)%])\.([A-Z0-9])/g, '$1. $2');
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** 상세 목록은 줄이 살아 있다 — 세탁 문구로 **시작하는** 문장만 지시문이다. */
const CARE_LINE = /^(?:machine|hand|dry[ -]?clean|do not|tumble|lay|line|hang|wash|wipe|spot|cool|low|warm)\b/i;

function careTexts(sections: DocSection[]): string[] {
  return sections.flatMap((s) => {
    const h = (s.h ?? '').trim();
    if (CARE_HEAD.test(h)) return [unglue(s.t ?? '')];
    if (!DETAIL.test(h)) return [];
    return (s.t ?? '')
      .split(/\n+/)
      .flatMap((l) => unglue(l).split(/(?<=\.)\s+/))
      .filter((x) => x.length <= 80 && CARE_LINE.test(x.trim()));
  });
}

/** `Materials & Care` 가 붙어서 온 글자를 원래 항목으로 되돌린다. 모르는 새 문구를 잡는 자리다. */
function careItems(sections: DocSection[]): string[] {
  const out: string[] = [];
  for (const s of sections) {
    if (!/^materials?\s*(?:&|and)\s*care/i.test((s.h ?? '').trim())) continue;
    // 혼용률이 끝난 자리부터가 관리 목록이다. 뒤의 안내 문장(`100% of our …`)은 자른다
    const body = (s.t ?? '').replace(/\s\d{1,3}\s?% of\b.*$/i, '').replace(/\sThis (?:product|item)\b.*$/i, '');
    const parts = body.split(/(?<=[a-z)])(?=[A-Z])/).map((x) => x.trim());
    const from = parts.findIndex((x) => /(?:machine|hand) wash|dry clean|do not wash|wipe clean/i.test(x));
    if (from < 0) continue;
    out.push(...parts.slice(from + 1).filter((x) => x.length >= 6 && x.length <= 60 && !NOT_CARE.test(x)));
  }
  return out;
}

export function missedCare(sections: DocSection[], care: string | null): string[] {
  const raw = careTexts(sections).join('\n');
  const have = care ?? '';
  const missed = CARE_SIGNALS.filter(([, re]) => re.test(raw) && !re.test(have)).map(([name]) => name);
  const haveKey = key(have);
  for (const item of careItems(sections)) {
    if (haveKey.includes(key(item))) continue;
    // 위에서 이미 이름으로 잡은 항목은 두 번 적지 않는다
    if (CARE_SIGNALS.some(([name, re]) => re.test(item) && missed.includes(name))) continue;
    missed.push(item);
  }
  return [...new Set(missed)];
}

/** 혼용률 줄만 본다. 160자를 넘는 문단의 숫자는 홍보 문구이고 라벨과 다르기도 하다(캐나다구스). */
export function missedMaterial(sections: DocSection[], material: string | null): string[] {
  const haveKey = key(material ?? '');
  const out = new Set<string>();
  for (const s of sections) {
    const h = (s.h ?? '').trim();
    if (!MATERIAL_HEAD.test(h)) continue;
    const t = unglue(s.t ?? '');
    const joined = /^materials?\s*(?:&|and)\s*care/i.test(h);
    if (!joined && t.length > 160) continue;
    // 숫자가 하나뿐인 긴 문장은 라벨이 아니라 소개 글이다 (실측 노비스: `Premium 100% Canadian origin White Duck Down traps …`)
    if (!joined && (t.match(/%/g) ?? []).length === 1 && t.split(/\s+/).length >= 15) continue;
    // 앞에 빼기표가 붙으면 할인율이다 (실측 노비스 색상 칩: `-40% Clover`)
    for (const m of t.matchAll(/(?<![-–−]\s?)(?<!\d)(\d{1,3})\s?%\s+(?!(?:of|off)\b)([A-Za-z]+)/gi)) {
      if (!haveKey.includes(key(`${m[1]}${m[2]}`))) out.add(`${m[1]}% ${m[2]}`);
    }
  }
  return [...out];
}

/**
 * 상품 하나를 검사한다. `rounds` 는 오래된 것부터, `result` 는 회차를 합친 최종 판독이다.
 * 원문은 신호가 있는 **가장 최근 회차**와 견준다 — 최종 판독도 마지막 값을 쓴다.
 */
export function auditProduct(slug: string, rounds: DocSection[][], result: Disclosure): AuditFinding[] {
  const read = rounds.filter((r) => r.length > 0);
  if (read.length === 0) {
    return (['material', 'care'] as const).filter((f) => !result[f]).map((field) => ({ slug, kind: 'unread', field, items: [] }));
  }
  const latest = (missed: (r: DocSection[], v: string | null) => string[]) =>
    [...read].reverse().find((r) => missed(r, null).length > 0) ?? null;

  const out: AuditFinding[] = [];
  for (const [field, missed] of [['material', missedMaterial], ['care', missedCare]] as const) {
    const round = latest(missed);
    if (!round) {
      if (!result[field]) out.push({ slug, kind: 'absent', field, items: [] });
      continue;
    }
    const items = missed(round, result[field]);
    if (items.length) out.push({ slug, kind: 'missed', field, items });
  }
  return out;
}
