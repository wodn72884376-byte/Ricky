export type FormState = { status: 'idle' | 'ok' | 'error'; message?: string };
export const IDLE: FormState = { status: 'idle' };

/**
 * 설정 키와 잎 경로의 한국어 이름. 여기 없는 경로는 경로 그대로 보인다 —
 * 시드에 키가 늘어도 화면이 빠뜨리지 않는다.
 */
export const SETTING_LABELS: Record<string, { title: string; lead: string; fields: Record<string, string> }> = {
  pricing: {
    title: '매입',
    lead:
      '매입 기록에 쓰는 값. 판매가 공식(환율 960원 고정 · 수수료 6.63% · 배대지 없음 · 목표 마진)은 코드(src/lib/pricing STORE_PRICING)에 있어 여기서 바뀌지 않습니다.',
    fields: {
      gst_rate: 'GST (알버타 0.05) — 매입 GST 자동 계산',
      handling_fee_cad_cents: '배대지 수수료 기본값 (cent). 공식몰 주문을 직접 받아 보내므로 0',
    },
  },
  stock_sell_window: {
    title: '판매 유효 기간',
    lead: '공식몰 재고를 마지막으로 확인한 지 이 시간이 지나면 다시 확인될 때까지 구매할 수 없습니다.',
    fields: { hours: '판매 유효 시간' },
  },
  stock_freshness: {
    title: '재고 확인 경보',
    lead: '모니터링 경보 기준 시간입니다. 초과해도 결제는 막지 않습니다.',
    fields: { hours: '경보 기준 시간' },
  },
  monitor: {
    title: '공급처 수집',
    lead: '등급별 수집 주기와 정중한 크롤링 제한 (CLAUDE.md 규칙 8).',
    fields: {
      'interval_minutes.hot': '수집 주기 — hot (분)',
      'interval_minutes.normal': '수집 주기 — normal (분)',
      'interval_minutes.cold': '수집 주기 — cold (분)',
      max_concurrency: '동시 요청 수',
      min_delay_ms: '요청 간 최소 지연 (ms)',
      max_fail_before_alert: '경보까지 연속 실패 횟수',
    },
  },
};
