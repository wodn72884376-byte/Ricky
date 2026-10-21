export type FormState = { status: 'idle' | 'ok' | 'error'; message?: string };
export const IDLE: FormState = { status: 'idle' };

/**
 * 설정 키와 잎 경로의 한국어 이름. 여기 없는 경로는 경로 그대로 보인다 —
 * 시드에 키가 늘어도 화면이 빠뜨리지 않는다.
 */
export const SETTING_LABELS: Record<string, { title: string; lead: string; fields: Record<string, string> }> = {
  pricing: {
    title: '판매가 산출',
    lead: '원가에서 판매가를 계산할 때 쓰는 비율과 수수료.',
    fields: {
      default_margin_rate: '기본 마진율 (0.28 = 28%)',
      min_margin_rate: '최저 마진율 — 밑돌면 판매 중지·승인 요청',
      fx_buffer_rate: '환율 변동 버퍼',
      stripe_fee_rate: '카드 수수료율',
      stripe_fee_fixed_krw: '카드 수수료 고정액 (원)',
      stripe_fx_fee_rate: '정산 환전 수수료율',
      gst_rate: 'GST (알버타 0.05)',
      handling_fee_cad_cents: '배대지 수수료 (cent, 600 = CA$6)',
      round_to_krw: '판매가 올림 단위 (원)',
    },
  },
  customs: {
    title: '통관',
    lead: '예상 세액 계산에 쓰는 한도와 세율. 관세율은 품목별.',
    fields: {
      duty_free_threshold_usd: '목록통관 면세 한도 (USD)',
      vat_rate: '부가세율',
      default_duty_rate: '기본 관세율',
      'duty_rates.outerwear': '관세율 — 아우터',
      'duty_rates.top': '관세율 — 상의',
      'duty_rates.bottom': '관세율 — 하의',
      'duty_rates.bag': '관세율 — 가방',
      'duty_rates.shoes': '관세율 — 신발',
      'duty_rates.accessory': '관세율 — 악세서리',
    },
  },
  stock_freshness: {
    title: '재고 신선도',
    lead: '공식몰 재고 확인이 이 시간보다 오래되면 결제를 막는다 (CLAUDE.md 규칙 6).',
    fields: { hours: '임계 시간' },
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
  shipping: {
    title: '국제 배송',
    lead: '배송비 계산과 고객에게 안내하는 소요 기간.',
    fields: {
      volumetric_divisor: '부피무게 나눗수 (L×W×H cm ÷ n)',
      oversize_max_side_mm: '대형 할증 기준 최장변 (mm)',
      oversize_fee_krw: '대형 할증 (원)',
      rate_per_500g_krw: '500g당 (원)',
      base_fee_krw: '기본료 (원)',
      'lead_time_business_days.min': '소요 영업일 — 최소',
      'lead_time_business_days.max': '소요 영업일 — 최대',
    },
  },
};
