/**
 * 공식몰 URL 등록 대기열(`intake_requests`)을 감시 서비스가 읽고 쓰는 창구.
 *
 * 스크래핑 쪽은 DB 키를 들고 있지 않다(다른 DB 단계도 전부 이 프로젝트의 스크립트를 부른다).
 * 그래서 감시 서비스가 이 스크립트를 띄워 대기열을 받고, 결과를 적는다.
 *
 *   node scripts/intake-queue.mjs list <queued|waiting>     → 마지막 줄에 JSON 배열
 *   node scripts/intake-queue.mjs set <id> <status> [메시지]
 *   node scripts/intake-queue.mjs done <id> <url> [slug]    → 그 상품을 찾아 연결한다 (slug 가 있으면 그것이 먼저)
 *   node scripts/intake-queue.mjs known <id> <slug> <이름…> → 이미 등록된 상품이다. 받지 않고 그 상품에 연결한다
 *   node scripts/intake-queue.mjs relink [--commit]         → '카탈로그·DB 반영 실패' 로 남은 요청 중
 *                                                             지금은 상품이 있는 것을 그 상품에 연결한다 (기본은 미리보기)
 *
 * 상태 뜻은 20261107000020_intake_requests.sql 참고.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();
const db = adminClient();
const [cmd, ...rest] = process.argv.slice(2);

/** 비교용 주소. 호스트+경로만 본다 — 끝의 / 와 쿼리는 같은 상품 페이지다 */
const canon = (u) => {
  try {
    const x = new URL(u);
    return `${x.host}${x.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return '';
  }
};

/**
 * 요청 주소에 해당하는 DB 상품을 찾는다. `slug` 가 있으면 그것이 먼저다.
 * 주소로 못 찾으면 카탈로그에서 찾는다. 카탈로그는 intake 가 적은 주소를 들고 있고,
 * DB 의 official_url 이 비어 있어도(예전 임포터 버그) 상품은 들어가 있을 수 있다 —
 * 그때 "실패"로 적으면 등록된 상품을 실패라고 말하게 된다 (실측 2026-11-07: 7건).
 */
async function findProduct(products, url, slug) {
  const want = canon(url);
  const hit =
    (slug && products.find((p) => p.slug === slug)) ||
    products.find(
      (p) => canon(p.official_url ?? '') === want || (p.product_variants ?? []).some((v) => canon(v.official_url ?? '') === want),
    );
  if (hit) return hit;
  const { CATALOG } = await import('../src/lib/catalog.generated.ts');
  const fromCatalog = CATALOG.find(
    (c) => canon(c.officialUrl ?? '') === want || c.variants.some((v) => canon(v.officialUrl ?? '') === want),
  );
  if (fromCatalog) return products.find((p) => p.slug === fromCatalog.slug);
  /*
   * 캐나다구스는 사이트를 옮기며 주소 모양이 바뀌었다 — 새 주소(`/products/murray-parka-1741m?variant=…`)로
   * 기존 상품(`/pr/murray-parka-1741M.html`)에 색상을 더한 요청은 주소가 안 맞는다. 모델 코드로 찾는다.
   */
  const code = /canadagoose\.com\/en-ca\/products\/[a-z0-9-]*-([0-9]{3,5}[a-z]*)$/.exec(want)?.[1];
  if (!code) return undefined;
  const sameCode = (u) => new RegExp(`canadagoose\\.com/.*-${code}\\.html$`).test(canon(u ?? ''));
  return products.find((p) => sameCode(p.official_url) || (p.product_variants ?? []).some((v) => sameCode(v.official_url)));
}

if (cmd === 'list') {
  const status = rest[0];
  const { data, error } = await db
    .from('intake_requests')
    .select('id, url, brand_slug, gender, status, created_at')
    .eq('status', status)
    .order('created_at')
    /*
     * queued 는 한 번에 30건까지만 처리한다(서버 브랜드는 한 건에 수십 초). waiting 은 캡처와
     * 대조만 하므로 전부 본다 — 30건으로 자르면 31번째부터는 캡처에 와도 영영 연결되지 않는다
     * (실측 2026-11-15: 대기 71건).
     */
    .limit(status === 'waiting' ? 1000 : 30);
  if (error) dbUnreachable('대기열 조회', error);
  console.log(JSON.stringify(data));
} else if (cmd === 'set') {
  const [id, status, ...msg] = rest;
  const finished = status === 'done' || status === 'failed';
  const { error } = await db
    .from('intake_requests')
    .update({ status, message: msg.join(' ') || null, ...(finished ? { finished_at: new Date().toISOString() } : {}) })
    .eq('id', id);
  if (error) dbUnreachable('대기열 갱신', error);
} else if (cmd === 'done') {
  const [id, url, slug] = rest;
  const want = canon(url);
  const { data: products, error } = await db.from('products').select('slug, name, official_url, product_variants(official_url)');
  if (error) dbUnreachable('상품 조회', error);
  /*
   * 이미 등록된 상품에 색상을 더한 경우 감시 서비스가 코드로 찾은 slug 를 준다.
   * 주소로는 못 찾는다 — 그 상품은 예전 주소로 등록돼 있다(캐나다구스 사이트 이전, 2026-11).
   */
  const hit = await findProduct(products, url, slug);
  const patch = hit
    ? { status: 'done', product_slug: hit.slug, message: `임시저장으로 등록됨 — ${hit.name}`, finished_at: new Date().toISOString() }
    : { status: 'failed', message: '받아 왔지만 DB 에 상품이 생기지 않았습니다. 수집 PC 의 watch.log 를 확인해 주십시오.', finished_at: new Date().toISOString() };
  const { error: upErr } = await db.from('intake_requests').update(patch).eq('id', id);
  if (upErr) dbUnreachable('대기열 갱신', upErr);

  /*
   * 등록일을 적는다 — 상품 카드의 NEW 표시와 신상품순 정렬이 이 값을 쓴다 (src/lib/new-products.ts).
   * 이미 있으면 그대로 둔다. 기존 상품에 색상만 더한 것도 '새로 들어온 것'이라 처음 한 번은 적는다.
   */
  if (hit) {
    const path = join(ROOT, 'scripts', 'new-products.json');
    const added = JSON.parse(await readFile(path, 'utf8').catch(() => '{}'));
    if (!added[hit.slug]) {
      added[hit.slug] = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10); // KST 날짜
      await writeFile(path, `${JSON.stringify(added, null, 2)}\n`, 'utf8');
    }
  }
  console.log(JSON.stringify({ found: Boolean(hit), slug: hit?.slug ?? null }));
} else if (cmd === 'known') {
  /*
   * 이미 등록된 상품을 다시 요청했다 (스크래핑 src/details/dedupe.ts 가 판정한다).
   * 받지 않았으므로 등록일(new-products.json)은 적지 않는다 — 새로 들어온 상품이 아니다.
   */
  const [id, slug, ...name] = rest;
  const { error } = await db
    .from('intake_requests')
    .update({
      status: 'done',
      product_slug: slug,
      message: `이미 등록된 상품입니다 — ${name.join(' ')}. 새로 받지 않았습니다.`,
      finished_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) dbUnreachable('대기열 갱신', error);
} else if (cmd === 'relink') {
  /*
   * 받아 온 뒤 카탈로그·DB 단계에서만 실패한 요청을 다시 맞춘다. 그 단계는 다음 등록 때 다시 돌아
   * 상품이 결국 들어가는데, 요청은 '실패' 로 남는다 (실측 2026-11-16: 30건 — catalog:import 잠금 충돌).
   * 상품이 아직 없는 요청은 건드리지 않는다.
   */
  const commit = rest.includes('--commit');
  const { data: reqs, error } = await db
    .from('intake_requests')
    .select('id, url, message')
    .eq('status', 'failed')
    .like('message', '받아 왔지만%')
    .order('created_at');
  if (error) dbUnreachable('대기열 조회', error);
  const { data: products, error: pErr } = await db.from('products').select('slug, name, official_url, product_variants(official_url)');
  if (pErr) dbUnreachable('상품 조회', pErr);
  let linked = 0;
  let missing = 0;
  for (const r of reqs) {
    // 성별을 못 읽은 경우처럼 폴더 자체를 못 만든 실패는 다시 받아야 한다 — 여기서 연결하지 않는다
    if (!/카탈로그 생성 또는 DB 반영|DB 에 상품이 생기지/.test(r.message ?? '')) continue;
    const hit = await findProduct(products, r.url);
    if (!hit) {
      missing += 1;
      console.log(`  상품 없음  ${r.url}`);
      continue;
    }
    linked += 1;
    console.log(`  연결      ${r.url} → ${hit.slug}`);
    if (!commit) continue;
    const { error: upErr } = await db
      .from('intake_requests')
      .update({ status: 'done', product_slug: hit.slug, message: `임시저장으로 등록됨 — ${hit.name}`, finished_at: new Date().toISOString() })
      .eq('id', r.id);
    if (upErr) dbUnreachable('대기열 갱신', upErr);
  }
  console.log(`${commit ? '연결함' : '미리보기'} — 연결 ${linked}건 · 상품 없음 ${missing}건${commit ? '' : ' (적용: --commit)'}`);
} else {
  console.error('사용: list <status> | set <id> <status> [메시지] | done <id> <url> | known <id> <slug> <이름> | relink [--commit]');
  process.exit(1);
}
