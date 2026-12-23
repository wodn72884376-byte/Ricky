/**
 * 고시 판독 점검 명령. 네트워크도 DB 도 쓰지 않는다.
 *
 *   npm run disclose:audit                 원문에 있는데 결과에 없는 항목 · 읽은 적 없는 상품
 *   npm run disclose:check                 규칙을 고친 뒤 채점 — 사라진 값이 있으면 실패로 끝난다
 *   npm run disclose:check -- --accept     지금 결과를 새 정답으로 저장 (사라진 값이 있으면 거절)
 *   npm run disclose:check -- --accept --allow=<slug>[,<slug>]
 *                                          잘못 읽던 값을 일부러 지운 상품만 예외로 인정
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import { runtime } from '../config/runtime.ts';
import { catalogTargets } from '../stock/catalog.ts';
import { canonicalUrl } from '../stock/import.ts';
import { defaultCaptureDir } from '../stock/capture-dir.ts';
import { auditRounds, disclosureOf, readRounds, type DisclosureFile } from './collect.ts';
import { judge, readGolden, scoreGolden, trimRounds, writeGolden, type Golden } from './golden.ts';
import { compareReading, type Change } from './score.ts';

const FIELD = { material: '소재', care: '취급주의', origin: '원산지', region: '원산지(지역)' } as const;
const [mode, ...flags] = process.argv.slice(2);

const slugByUrl = new Map<string, string>();
for (const t of catalogTargets()) for (const u of t.officialUrls) slugByUrl.set(canonicalUrl(u), t.slug);
const slugOf = (u: string) => slugByUrl.get(canonicalUrl(u)) ?? null;

const rounds = await readRounds(defaultCaptureDir(), slugOf);

function print(changes: Change[]): void {
  const title = { lost: '사라짐', changed: '바뀜', gained: '새로 읽음' } as const;
  for (const kind of ['lost', 'changed', 'gained'] as const) {
    for (const c of changes.filter((x) => x.kind === kind)) {
      console.log(`  [${title[kind]}] ${c.slug} · ${FIELD[c.field]}${c.words.length ? ` (${c.words.join(', ')})` : ''}`);
      console.log(`      전: ${c.before ?? '—'}\n      후: ${c.after ?? '—'}`);
    }
  }
}

if (mode === 'audit') {
  const file = join(fileURLToPath(runtime.paths.app), 'scripts', 'product-disclosure.json');
  // 서버로 읽는 브랜드(노비스)는 수집 파일이 없다 — 직전에 읽어 둔 값으로 '읽은 적 없음' 을 가린다
  const previous = JSON.parse(await readFile(file, 'utf8').catch(() => '{}')) as DisclosureFile;
  const findings = auditRounds(rounds, { ...previous, ...disclosureOf(rounds) });
  for (const [kind, title] of [
    ['missed', '누락 — 원문에 있는데 결과에 없다 (판독 규칙을 고쳐야 한다)'],
    ['unread', '읽은 적 없음 — 상품 페이지를 아직 못 열었다'],
    ['absent', '공식몰에 표기 없음 — 읽었지만 문구가 없었다'],
  ] as const) {
    const list = findings.filter((f) => f.kind === kind);
    console.log(`\n${title}: ${new Set(list.map((f) => f.slug)).size}개 상품`);
    for (const f of list) console.log(`  ${f.slug} · ${FIELD[f.field]}${f.items.length ? ` — ${f.items.join(', ')}` : ''}`);
  }
} else if (mode === 'check') {
  const golden = readGolden();
  /*
   * 정답지의 원문(커밋된 것)과 이 컴퓨터에 쌓인 전체 원문을 **둘 다** 본다. 정답지는 만든 날의
   * 페이지라, 그 뒤 새로 들어온 표기에서 값이 사라지는 것은 전체 원문만 안다.
   */
  const live: Golden = {};
  for (const [slug, r] of rounds) live[slug] = { expect: judge(r), rounds: r };
  const changes = new Map<string, Change>();
  for (const c of [
    ...scoreGolden(golden),
    ...Object.entries(golden).flatMap(([slug, g]) => (live[slug] ? compareReading(slug, g.expect, live[slug].expect) : [])),
  ]) changes.set(`${c.slug}|${c.field}|${c.kind}`, c);

  const all = [...changes.values()];
  const allow = new Set((flags.find((f) => f.startsWith('--allow='))?.slice(8) ?? '').split(',').filter(Boolean));
  const lost = all.filter((c) => c.kind === 'lost' && !allow.has(c.slug));
  const n = (k: Change['kind']) => all.filter((c) => c.kind === k).length;
  print(all);
  console.log(
    `\n채점: 정답 ${Object.keys(golden).length}개 상품 · 사라짐 ${n('lost')} · 바뀜 ${n('changed')} · 새로 읽음 ${n('gained')} · 정답에 없던 상품 ${Object.keys(live).filter((s) => !golden[s]).length}`,
  );
  if (lost.length > 0) {
    console.log(`실패: 사라진 값이 ${lost.length}건 있다. 규칙을 고치거나, 원래 잘못 읽던 값이면 --allow=<slug> 로 이름을 적는다.`);
    process.exitCode = 1;
  } else if (flags.includes('--accept')) {
    const next: Golden = { ...golden };
    for (const [slug, l] of Object.entries(live)) next[slug] = { expect: l.expect, rounds: trimRounds(l.rounds) };
    // 원문이 이 컴퓨터에 더 없는 상품은 정답지의 원문을 그대로 두고 답만 새로 적는다
    for (const [slug, g] of Object.entries(golden)) if (!live[slug]) next[slug] = { ...g, expect: judge(g.rounds) };
    writeGolden(next);
    console.log(`정답지를 다시 썼다: ${Object.keys(next).length}개 상품`);
  }
} else {
  console.log('사용: npm run disclose:audit | npm run disclose:check [-- --accept]');
  process.exitCode = 1;
}
