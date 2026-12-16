/**
 * 재고 수집 기본 감시 — 새로 생긴 이상만 윈도우 알림으로 띄운다.
 *
 * 사용:
 *   npm run stock:health              점검하고 새 경보만 알린다 (systemd 타이머가 15분마다 돌린다)
 *   npm run stock:health -- --dry     알리지 않고 지금 경보만 출력한다
 *
 * 규칙은 src/lib/db/stock-health.ts. 이 파일은 읽기와 알림만 한다 — **DB 에 쓰지 않는다.**
 * 이미 알린 사건은 스크래핑/data/health-state.json 에 남겨 다시 알리지 않는다.
 * 처음 돌 때는 그때 있는 경보를 알리지 않고 기억만 한다 — 설치하자마자 묵은 경보가 쏟아지지 않게.
 */
import { createClient } from '@supabase/supabase-js';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluateHealth, newAlerts, parseRuns } from '../src/lib/db/stock-health.ts';

// 프로젝트 경로에 한글이 포함되므로 URL.pathname 대신 fileURLToPath를 쓴다
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA = join(ROOT, '스크래핑/data');
const STATE = join(DATA, 'health-state.json');
const HEALTH_LOG = join(DATA, 'health.log');
const CAPTURES = '/mnt/c/Users/kjw92/Downloads/재고수집';
const DRY = process.argv.includes('--dry');
// systemd 서비스에는 윈도우 경로가 PATH 에 없다 — 절대 경로로 부른다
const POWERSHELL = '/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe';

for (const name of ['.env', '.env.local']) {
  const p = join(ROOT, name);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/i);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}

function serviceActive() {
  const r = spawnSync('systemctl', ['--user', 'is-active', 'ricky-stock-watch'], { encoding: 'utf8' });
  return r.stdout.trim() === 'active';
}

function latest(dir, re) {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => re.test(f));
  let best = null;
  for (const f of files) {
    const st = statSync(join(dir, f));
    if (!best || st.mtimeMs > best.mtimeMs) best = { path: join(dir, f), mtimeMs: st.mtimeMs };
  }
  return best;
}

/** 감시 로그의 마지막 회차 몇 개만 본다 — 파일 전체는 크다 */
function recentLog() {
  const p = join(DATA, 'watch.log');
  if (!existsSync(p)) return '';
  const text = readFileSync(p, 'utf8');
  return text.slice(-400_000);
}

/** 가장 최근 **정기 회차** 확장 수집(100페이지 이상)의 룰루레몬 읽힘. 수동으로 몇 장 연 것은 빼고 본다 */
function lululemonReads() {
  if (!existsSync(CAPTURES)) return null;
  const files = readdirSync(CAPTURES)
    .filter((f) => /^ricky-stock-\d+\.json$/.test(f))
    .map((f) => ({ f, t: statSync(join(CAPTURES, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
    .slice(0, 6);
  for (const { f } of files) {
    let d;
    try {
      d = JSON.parse(readFileSync(join(CAPTURES, f), 'utf8'));
    } catch {
      continue;
    }
    const batch = Array.isArray(d.batch) ? d.batch : [];
    if (batch.length < 100) continue;
    const lulu = batch.filter((p) => String(p.url).includes('lululemon.com'));
    if (lulu.length === 0) return null;
    return {
      capturedAt: String(d.capturedAt).slice(0, 16),
      visited: lulu.length,
      read: lulu.filter((p) => !p.error && Array.isArray(p.jsonld) && p.jsonld.length > 0).length,
    };
  }
  return null;
}

async function activePriceDrops(since) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { drops: [], error: 'Supabase 환경변수 없음' };
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db
    .from('listing_events')
    .select('id, before, after, supplier_listings(product_variants(color, products(slug, status)))')
    .eq('type', 'price_down')
    .gte('occurred_at', since)
    .limit(1000);
  if (error) return { drops: [], error: error.message };
  const drops = [];
  for (const e of data ?? []) {
    const v = e.supplier_listings?.product_variants;
    const p = v?.products;
    if (p?.status !== 'active') continue;
    // 공식몰 원가가 내려간 것만 — 판매가 공식·환율을 바꿔 판매가만 내려간 것은 공급처 이상이 아니다
    // (실측 2026-12-15 20:38 MST 공식 개편: 원가 380→380, 판매가 ₩488,700→₩447,700 이 수백 건)
    const beforeCad = e.before?.cost_cad_cents;
    const afterCad = e.after?.cost_cad_cents;
    if (beforeCad == null || afterCad == null || afterCad >= beforeCad) continue;
    drops.push({
      id: String(e.id),
      slug: p.slug,
      color: v.color,
      beforeKrw: e.before?.price_krw ?? null,
      afterKrw: e.after?.price_krw,
    });
  }
  return { drops, error: null };
}

function goneUrls(payloadPath) {
  if (!payloadPath) return [];
  try {
    const d = JSON.parse(readFileSync(payloadPath, 'utf8'));
    return (d.goneUrls ?? []).map((g) => g.url);
  } catch {
    return [];
  }
}

/** 윈도우 토스트. 한글이 깨지지 않게 스크립트 전체를 UTF-16LE base64 로 넘긴다 */
function notify(title, body) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&apos;').replace(/"/g, '&quot;');
  const ps = `
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$x = New-Object Windows.Data.Xml.Dom.XmlDocument
$x.LoadXml('<toast><visual><binding template="ToastGeneric"><text>${esc(title).replace(/'/g, "''")}</text><text>${esc(body).replace(/'/g, "''")}</text></binding></visual></toast>')
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($x))
`;
  const encoded = Buffer.from(ps, 'utf16le').toString('base64');
  try {
    execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { stdio: 'ignore', timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
}

// ── 점검 ────────────────────────────────────────────────────────
const now = new Date();
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null;
// 판매가 하락은 지난 점검 이후 것만 본다. 처음이면 최근 하루
const since = state?.checkedAt ?? new Date(now.getTime() - 86_400_000).toISOString();

const payload = latest(DATA, /^연동-\d+\.json$/);
const { drops, error: dbError } = await activePriceDrops(since);

const alerts = evaluateHealth({
  now,
  serviceActive: serviceActive(),
  lastPayloadAt: payload ? new Date(payload.mtimeMs) : null,
  runs: parseRuns(recentLog()).slice(-6),
  lululemon: lululemonReads(),
  activePriceDrops: drops,
  goneUrls: goneUrls(payload?.path),
});
if (dbError) alerts.push({ key: 'db-unreachable', title: '감시가 DB 를 못 읽음', body: dbError.slice(0, 120) });

// 판매가 하락은 '지난 점검 이후' 창이라 다음 점검에선 안 보인다 — 키를 따로 오래 기억한다
const seenDrops = new Set(state?.seenDrops ?? []);
const { fresh, seen } = newAlerts(
  alerts.filter((a) => !(a.key.startsWith('price-drop:') && seenDrops.has(a.key))),
  state?.seen ?? [],
);
for (const a of alerts) if (a.key.startsWith('price-drop:')) seenDrops.add(a.key);

const first = state === null;
const stamp = now.toISOString().slice(0, 16).replace('T', ' ');
if (alerts.length === 0) console.log(`${stamp} 이상 없음`);
for (const a of alerts) console.log(`${fresh.includes(a) ? '새 경보' : '이미 알림'}  ${a.title} — ${a.body}`);

if (DRY) process.exit(0);

let sent = 0;
if (!first) {
  if (fresh.length > 3) {
    // 한꺼번에 여러 개면 하나로 묶는다 — 알림이 화면을 덮지 않게
    if (notify(`RICKY 재고 경보 ${fresh.length}건`, fresh.map((a) => a.title).join(' · ').slice(0, 220))) sent = fresh.length;
  } else {
    for (const a of fresh) if (notify(`RICKY 재고: ${a.title}`, a.body)) sent += 1;
  }
}
for (const a of fresh) appendFileSync(HEALTH_LOG, `${stamp} UTC  ${a.title} — ${a.body}\n`);

writeFileSync(
  STATE,
  `${JSON.stringify({ checkedAt: now.toISOString(), seen, seenDrops: [...seenDrops].slice(-500) }, null, 2)}\n`,
);
if (first) console.log(`처음 실행 — 지금 경보 ${alerts.length}건은 알리지 않고 기억만 했다. 다음 점검부터 새 경보를 알린다.`);
else console.log(`새 경보 ${fresh.length}건 · 알림 ${sent}건`);
