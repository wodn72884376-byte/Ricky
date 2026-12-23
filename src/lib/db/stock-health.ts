/**
 * 재고 수집 기본 감시 — 규칙 판정 (순수 함수).
 *
 * scripts/stock-health.mjs 가 로그·수집 파일·DB 를 읽어 여기 넣고, 새로 생긴 경보만 윈도우 알림으로 띄운다.
 * 규칙은 2026-12-15 하루 동안 실제로 터진 것들이다 — 아크테릭스 세일가 판매가 반영,
 * 폴로 아동 '못 붙음' 145행, 룰루레몬 조기 차단, 알로 404, 감시 서비스 정지.
 */

export type HealthAlert = {
  /** 같은 사건이면 같은 키 — 이미 알린 키는 다시 알리지 않는다 */
  key: string;
  title: string;
  body: string;
};

/** 감시 로그에서 읽어 낸 한 회차 */
export type RunSummary = {
  /** 회차 시작 줄의 로그 시각 (HH:MM:SS, UTC) — 경보 키에 쓴다 */
  startedAt: string;
  unmatched: number | null;
  gone404: number | null;
  /** 이번 회차에 '✗' 로 실패한 상품 이름 */
  failed: string[];
  /** 적재·등록 단계의 오류 줄 */
  errors: string[];
};

const RUN_START = /^(\d{2}:\d{2}:\d{2}) \+ 새 수집 파일 \d+개 — 파이프라인을 돌린다/;
const UNMATCHED = /variant 대조: 붙음 \d+행 · 못 붙음 (\d+)행/;
const GONE = /페이지 없음\(404\) (\d+)/;
const FAILED = /✗ (\S+) — /;
const PIPELINE_ERROR =
  /적재 실패|적재를 시작하지 못했다|실패 \(종료|을 시작하지 못했다|판매가 갱신 실패|가격 변동 기록 실패|올리지 못했다|variant 를 읽지 못했다/;

/** 감시 로그에서 회차들을 뽑는다. 마지막 회차가 아직 도는 중이면 그것도 들어간다. */
export function parseRuns(log: string): RunSummary[] {
  const runs: RunSummary[] = [];
  let cur: RunSummary | null = null;
  for (const line of log.split(/\r?\n/)) {
    const start = RUN_START.exec(line);
    if (start) {
      cur = { startedAt: start[1]!, unmatched: null, gone404: null, failed: [], errors: [] };
      runs.push(cur);
      continue;
    }
    if (!cur) continue;
    const u = UNMATCHED.exec(line);
    if (u) cur.unmatched = Number(u[1]);
    const g = GONE.exec(line);
    if (g && cur.gone404 === null) cur.gone404 = Number(g[1]);
    const f = FAILED.exec(line);
    if (f && !cur.failed.includes(f[1]!)) cur.failed.push(f[1]!);
    if (PIPELINE_ERROR.test(line)) cur.errors.push(line.trim().slice(0, 160));
  }
  return runs;
}

export type HealthInput = {
  now: Date;
  serviceActive: boolean;
  /** 가장 최근 연동-*.json 을 만든 시각 */
  lastPayloadAt: Date | null;
  runs: RunSummary[];
  /** 가장 최근 정기 회차 확장 수집의 룰루레몬 읽힘 */
  lululemon: { capturedAt: string; visited: number; read: number } | null;
  /** 판매 중(active) 상품의 판매가 하락 기록 */
  activePriceDrops: { id: string; slug: string; color: string; beforeKrw: number | null; afterKrw: number }[];
  /** 최근 회차에서 공식몰 404 로 확인된 주소 */
  goneUrls: string[];
  /** 원문에 있는데 판독 결과에 없는 고시 항목 (스크래핑/data/고시누락.json) */
  disclosureMissed?: { slug: string; field: 'material' | 'care'; items: string[] }[];
};

export const HEALTH_LIMITS = {
  /** 이 시간 넘게 새 회차가 없으면 수집이 멈춘 것이다 (확장 주기 2시간 + 여유) */
  staleHours: 3,
  /** 못 붙음이 직전 회차보다 이만큼 늘면 알린다 */
  unmatchedJump: 10,
  /**
   * 정기 회차에서 연 페이지 중 읽은 비율이 이보다 낮으면 알린다. 회차당 상한이 30 → 16 → 10 으로
   * 바뀌어 장수로는 못 정한다. 실측(2026-12-17~23) 정상 회차는 53~94% 였다.
   */
  lululemonMinReadRatio: 0.4,
} as const;

const krw = (n: number | null) => (n == null ? '—' : `₩${n.toLocaleString('ko-KR')}`);

/** 지금 성립하는 경보 전부. 이미 알린 것을 거르는 것은 호출하는 쪽이다(newAlerts). */
export function evaluateHealth(input: HealthInput): HealthAlert[] {
  const out: HealthAlert[] = [];

  if (!input.serviceActive) {
    out.push({
      key: 'service-down',
      title: '재고 감시 서비스가 멈춤',
      body: '수집 파일이 들어와도 적재되지 않습니다. systemctl --user restart ricky-stock-watch',
    });
  }

  if (input.lastPayloadAt) {
    const hours = (input.now.getTime() - input.lastPayloadAt.getTime()) / 3_600_000;
    if (hours > HEALTH_LIMITS.staleHours) {
      out.push({
        key: 'stale',
        title: `재고 수집이 ${Math.floor(hours)}시간째 없음`,
        body: '크롬이 꺼져 있거나 확장이 멈췄을 수 있습니다. 확장 팝업의 상태를 확인해 주십시오.',
      });
    }
  }

  const last = input.runs.at(-1);
  const prev = input.runs.at(-2);
  if (last) {
    const runKey = last.startedAt;
    if (last.errors.length > 0) {
      out.push({
        key: `pipeline-error:${runKey}`,
        title: `재고 적재 오류 ${last.errors.length}건 (${runKey} UTC 회차)`,
        body: last.errors[0]!,
      });
    }
    if (last.unmatched != null && prev?.unmatched != null && last.unmatched - prev.unmatched >= HEALTH_LIMITS.unmatchedJump) {
      out.push({
        key: `unmatched-jump:${runKey}`,
        title: `'못 붙음' ${prev.unmatched} → ${last.unmatched}행`,
        body: '수집한 사이즈·색상이 DB 옵션과 안 맞습니다. 새로 등록한 상품의 옵션 표기를 확인해 주십시오.',
      });
    }
    if (prev) {
      const before = new Set(input.runs.slice(0, -1).flatMap((r) => r.failed));
      const fresh = last.failed.filter((f) => !before.has(f));
      if (fresh.length > 0) {
        out.push({
          key: `new-failed:${runKey}`,
          title: `새로 수집 실패한 상품 ${fresh.length}개`,
          body: fresh.slice(0, 4).join(', ') + (fresh.length > 4 ? ` 외 ${fresh.length - 4}개` : ''),
        });
      }
    }
  }

  for (const url of input.goneUrls) {
    out.push({
      key: `gone:${url}`,
      title: '공식몰 페이지가 없어짐 (404)',
      body: `${url.replace(/^https?:\/\//, '').slice(0, 90)} — 자동으로 단종 처리됩니다. 판매 중이면 상품 상태를 확인해 주십시오.`,
    });
  }

  if (input.lululemon && input.lululemon.read < input.lululemon.visited * HEALTH_LIMITS.lululemonMinReadRatio) {
    const l = input.lululemon;
    out.push({
      key: `lululemon-low:${l.capturedAt}`,
      title: `룰루레몬 ${l.visited}페이지 중 ${l.read}페이지만 읽음`,
      body: '접속 차단이 일찍 왔습니다. 급한 상품은 확장 팝업의 직접 열기 목록에서 열어 주십시오.',
    });
  }

  for (const m of input.disclosureMissed ?? []) {
    out.push({
      // 항목까지 키에 넣는다 — 같은 상품에서 다른 문구가 새로 빠지면 다시 알린다
      key: `disclosure-missed:${m.slug}:${m.field}:${m.items.join(',')}`,
      title: `고시 누락: ${m.slug}`,
      body: `공식몰 원문에 있는 ${m.field === 'care' ? '취급주의' : '소재'}가 결과에 없습니다 — ${m.items.join(', ').slice(0, 120)}. npm run disclose:audit 로 확인해 주십시오.`,
    });
  }

  const drops = new Map<string, typeof input.activePriceDrops>();
  for (const d of input.activePriceDrops) drops.set(d.slug, [...(drops.get(d.slug) ?? []), d]);
  for (const [slug, ds] of drops) {
    const d = ds[0]!;
    out.push({
      key: `price-drop:${ds.map((x) => x.id).sort().join(',')}`,
      title: `판매 중 상품 판매가 하락: ${slug}`,
      body: `${d.color} 등 ${ds.length}개 옵션 ${krw(d.beforeKrw)} → ${krw(d.afterKrw)}. 공식몰 세일을 놓친 것인지 확인해 주십시오.`,
    });
  }

  return out;
}

/** 이미 알린 키를 빼고 새 경보만. 사라진 사건 키는 seen 에서 지워 다음에 다시 생기면 알린다. */
export function newAlerts(
  current: readonly HealthAlert[],
  seen: readonly string[],
): { fresh: HealthAlert[]; seen: string[] } {
  const prior = new Set(seen);
  const fresh = current.filter((a) => !prior.has(a.key));
  return { fresh, seen: current.map((a) => a.key) };
}
