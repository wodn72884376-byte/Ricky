/**
 * 재고 감시 알림 기록 — 관리자 모니터링 「감시 알림」 날짜별 목록 (순수 함수).
 *
 * 경보 판정은 stock-health.ts, 알림·기록은 scripts/stock-health.mjs 가 한다. 이 파일은
 * 기록(stock_health_alerts 표, 예전 health.log)을 읽고 묶는 쪽만 맡는다.
 * 날짜는 운영 기준인 MST(America/Edmonton)로 자른다 — 감시 로그는 UTC 라 밤 5시(MST) 이후가 다음 날로 넘어간다.
 */

export const ALERT_KINDS = [
  'service-down',
  'stale',
  'pipeline-error',
  'unmatched-jump',
  'new-failed',
  'gone',
  'lululemon-low',
  'price-drop',
  'disclosure-missed',
  'db-unreachable',
  'other',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** 목록에서 경보 종류를 붙이는 짧은 이름 */
export const ALERT_KIND_KO: Record<AlertKind, string> = {
  'service-down': '감시 정지',
  stale: '수집 멈춤',
  'pipeline-error': '적재 오류',
  'unmatched-jump': '옵션 불일치',
  'new-failed': '수집 실패',
  gone: '페이지 없음',
  'lululemon-low': '룰루레몬 차단',
  'price-drop': '판매가 하락',
  'disclosure-missed': '고시 누락',
  'db-unreachable': 'DB 연결',
  other: '기타',
};

/** 경보 키(stock-health.ts evaluateHealth 의 key) → 종류. 접두어가 종류다. */
export function kindOfKey(key: string): AlertKind {
  const head = key.split(':')[0]!;
  return (ALERT_KINDS as readonly string[]).includes(head) ? (head as AlertKind) : 'other';
}

/**
 * 예전 health.log 줄에는 키가 없다 — 제목으로 종류를 되짚는다(백필 전용).
 * 제목 문구는 stock-health.ts evaluateHealth 가 만든 그대로다.
 */
export function kindOfTitle(title: string): AlertKind {
  if (title.startsWith('재고 감시 서비스가 멈춤')) return 'service-down';
  if (/^재고 수집이 \d+시간째 없음/.test(title)) return 'stale';
  if (title.startsWith('재고 적재 오류')) return 'pipeline-error';
  if (title.startsWith("'못 붙음'")) return 'unmatched-jump';
  if (title.startsWith('새로 수집 실패한 상품')) return 'new-failed';
  if (title.startsWith('공식몰 페이지가 없어짐')) return 'gone';
  if (/^룰루레몬 \d+페이지 중/.test(title)) return 'lululemon-low';
  if (title.startsWith('판매 중 상품 판매가 하락')) return 'price-drop';
  if (title.startsWith('고시 누락')) return 'disclosure-missed';
  if (title.startsWith('감시가 DB 를 못 읽음')) return 'db-unreachable';
  return 'other';
}

export type LoggedAlert = { raisedAt: string; title: string; body: string; kind: AlertKind };

const LOG_LINE = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC {2}(.+)$/;

/**
 * health.log → 경보 목록. 한 줄 형식은 `YYYY-MM-DD HH:MM UTC  제목 — 본문`.
 * 제목에도 ' — ' 가 없으니 처음 나오는 ' — ' 에서 가른다.
 */
export function parseHealthLog(text: string): LoggedAlert[] {
  const out: LoggedAlert[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = LOG_LINE.exec(line.trimEnd());
    if (!m) continue;
    const rest = m[3]!;
    const cut = rest.indexOf(' — ');
    const title = cut >= 0 ? rest.slice(0, cut) : rest;
    const body = cut >= 0 ? rest.slice(cut + 3) : '';
    out.push({ raisedAt: `${m[1]}T${m[2]}:00.000Z`, title, body, kind: kindOfTitle(title) });
  }
  return out;
}

/** 백필 줄의 키. 실시간 줄의 키(evaluateHealth)와 겹치지 않게 `log:` 로 시작한다. */
export function logKey(a: LoggedAlert): string {
  return `log:${a.kind}:${a.title} — ${a.body}`.slice(0, 500);
}

const TZ = 'America/Edmonton';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });

/** MST 날짜 `YYYY-MM-DD` */
export function edmontonDay(iso: string | Date): string {
  return dayFmt.format(new Date(iso));
}

/** MST 시각 `HH:MM` */
export function edmontonTime(iso: string | Date): string {
  return timeFmt.format(new Date(iso));
}

/** 날짜(MST)별로 묶는다. 최신 날짜가 위, 날짜 안에서도 최신이 위. */
export function groupByEdmontonDay<T extends { raised_at: string }>(rows: readonly T[]): { day: string; rows: T[] }[] {
  const sorted = [...rows].sort((a, b) => b.raised_at.localeCompare(a.raised_at));
  const groups: { day: string; rows: T[] }[] = [];
  for (const r of sorted) {
    const day = edmontonDay(r.raised_at);
    const g = groups.at(-1);
    if (g && g.day === day) g.rows.push(r);
    else groups.push({ day, rows: [r] });
  }
  return groups;
}
