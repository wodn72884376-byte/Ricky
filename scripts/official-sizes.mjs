/**
 * 공식몰이 실제로 파는 사이즈 — 상품마다 **가장 최근 연동 스냅숏** 하나에서 읽는다.
 *
 * 운영자 결정(2026-12-14): 모든 상품은 공식몰의 사이즈 표기를 따른다. 예전에는 카탈로그가
 * 브랜드마다 사이즈를 손으로 박아 두었다(룰루레몬 전부 XS–XL, 폴로 남성 S–XXL …).
 * 실측으로 대조하니 브랜드 8곳 중 6곳이 공식몰과 달랐다 — 룰루레몬은 0–20 숫자로 파는
 * 상품이 대부분인데 화면에는 XS–XL 이 나왔다.
 *
 * **스냅숏을 합치지 않는다.** 예전 스냅숏에는 공식몰이 단종한 사이즈, 화면 읽기가 주워 온
 * 가짜 사이즈(룰루레몬 `5`·`7`·`11` …)가 남아 있다. 그 상품이 들어 있는 가장 최근 파일
 * 하나가 지금의 공식몰이다.
 *
 * 스냅숏은 `스크래핑` 의 감시 서비스가 쓴다(`스크래핑/data/연동-*.json`).
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ALPHA_ORDER = [
  'XXXS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '1X', '2X', '3X',
  'XXS/XS', 'XS/S', 'S/M', 'M/L', 'L/XL', 'XL/XXL',
];
const NO_SIZE = new Set(['-', '', 'OS', 'ONESIZE', 'ONE SIZE', 'ONE-SIZE', 'F', 'FREE']);

/** 2XL·2XS 는 XXL·XXS 와 같다 (seed-rows.ts canonicalSize 와 같은 규칙) */
function canonical(label) {
  const t = String(label).trim().toUpperCase();
  if (NO_SIZE.has(t)) return null;
  const n = /^([2-4])X([LS])$/.exec(t);
  return n ? `${'X'.repeat(Number(n[1]))}${n[2]}` : String(label).trim();
}

/**
 * 룰루레몬 — 화면 읽기가 사이즈가 아닌 숫자 버튼을 주워 온 스냅숏이 남아 있다(2026-12-14 이전).
 * 여성 사이즈는 0–20 짝수이거나 알파벳이고 한 상품에 섞이지 않는다.
 */
function cleanLululemon(sizes) {
  const alpha = sizes.filter((s) => !/^\d+$/.test(s));
  if (alpha.length > 0) return alpha;
  return sizes.filter((s) => Number(s) % 2 === 0 && Number(s) <= 20);
}

function order(sizes) {
  const rank = (s) => {
    // 폴로 여성은 000 · 00 · 0 · 2 … 순이다 — 숫자로 바꾸면 셋 다 0 이 된다
    if (/^0{2,3}$/.test(s)) return 1000 - s.length;
    if (/^\d+(\.5)?$/.test(s)) return 1000 + Number(s);
    const i = ALPHA_ORDER.indexOf(s.toUpperCase());
    return i === -1 ? 2000 : i;
  };
  return [...sizes].sort((a, b) => rank(a) - rank(b));
}

/** @returns {Promise<Map<string, string[]>>} slug → 공식몰 사이즈(순서대로). 사이즈 축이 없는 상품은 빠진다. */
export async function officialSizes(root) {
  const dir = join(root, '스크래핑', 'data');
  const out = new Map();
  let files;
  try {
    files = (await readdir(dir)).filter((f) => f.startsWith('연동-') && f.endsWith('.json')).sort().reverse();
  } catch {
    return out;
  }
  const done = new Set();
  for (const f of files) {
    let payload;
    try {
      payload = JSON.parse(await readFile(join(dir, f), 'utf8'));
    } catch {
      continue;
    }
    const here = new Map();
    for (const v of payload.variants ?? []) {
      if (done.has(v.slug)) continue;
      const cur = here.get(v.slug) ?? { brand: v.brand, sizes: new Set(), oneSize: false };
      const labels = (v.sizes ?? []).map((s) => canonical(s.label));
      for (const c of labels) if (c) cur.sizes.add(c);
      // 색상 하나라도 사이즈 축 없이(ONE SIZE) 팔리면 원사이즈 상품이다
      if (labels.length > 0 && labels.every((c) => c === null)) cur.oneSize = true;
      here.set(v.slug, cur);
    }
    for (const [slug, { brand, sizes, oneSize }] of here) {
      done.add(slug);
      // 룰루레몬 원사이즈 상품(집게핀 등)에 화면 읽기가 숫자 버튼(5·6·7)을 주워 온 색상이 섞여 있다
      if (brand === 'lululemon' && oneSize) {
        out.set(slug, ['ONE SIZE']);
        continue;
      }
      let list = [...sizes];
      if (brand === 'lululemon') list = cleanLululemon(list);
      if (list.length > 0) out.set(slug, order(list));
    }
  }
  return out;
}
