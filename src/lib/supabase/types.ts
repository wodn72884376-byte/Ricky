/**
 * Supabase 데이터베이스 타입.
 *
 * 현재는 supabase/migrations 를 기준으로 손으로 유지한다.
 * Supabase 프로젝트를 연결한 뒤에는 아래 명령으로 자동 생성본으로 교체할 것:
 *   npm run db:types
 *
 * 규칙: KRW는 정수(원), CAD/USD는 정수(cent). 금액에 number 소수 사용 금지.
 */

export type ProductStatus = 'draft' | 'active' | 'paused' | 'archived';
export type ProductGender = 'men' | 'women' | 'unisex' | 'kids';
/** 내비게이션이 이 값으로 라우팅된다. DB에 check 제약이 걸려 있다. */
export type ProductCategory =
  | 'outerwear' | 'top' | 'bottom' | 'bag' | 'wallet' | 'shoes' | 'accessory';
export type StockType = 'preheld' | 'on_demand';
export type AvailabilityState = 'in_stock' | 'low_stock' | 'out_of_stock' | 'discontinued' | 'unknown';
export type MonitorTier = 'hot' | 'normal' | 'cold';
export type CheckStatus = 'ok' | 'blocked' | 'parse_error' | 'not_found' | 'network_error';
export type ListingEventType =
  | 'out_of_stock' | 'restock' | 'price_up' | 'price_down'
  | 'sale_start' | 'sale_end' | 'origin_change' | 'delisted';
export type OrderStatus =
  | 'pending_payment' | 'paid' | 'sourcing' | 'at_forwarder'
  | 'shipped' | 'in_customs' | 'delivered' | 'cancelled' | 'refunded';
export type CustomsStatus = 'not_started' | 'list_clearance' | 'formal_clearance' | 'cleared' | 'held';
export type PurchaseSource = 'official_online' | 'official_store' | 'outlet' | 'other';
export type InquiryStatus = 'open' | 'answered' | 'closed';
export type InquiryCategory = 'general' | 'order' | 'shipping' | 'customs' | 'sizing' | 'return';
export type InspectionKind =
  | 'tag' | 'serial' | 'size_label' | 'stitching'
  | 'packaging' | 'receipt' | 'invoice' | 'other';
export type ReviewStatus = 'pending' | 'published' | 'hidden';

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export type BrandRow = {
  id: string;
  name: string;
  slug: string;
  official_site_url: string | null;
  monitor_adapter: string | null;
  active: boolean;
  created_at: string;
}

export type ProductRow = {
  id: string;
  brand_id: string;
  name: string;
  name_en: string | null;
  slug: string;
  category: ProductCategory;
  /** unisex는 Men's·Women's 양쪽에 노출된다 */
  gender: ProductGender;
  /** BEST 큐레이션 순서. null이면 BEST가 아니다 */
  featured_rank: number | null;
  hs_code: string | null;
  /** 원산지 — 실물 라벨 또는 그 상품의 공식몰 표기. 브랜드 국적으로 추정 금지. */
  origin_country: string | null;
  /** 판매가를 관리자가 직접 정함 — 재고 적재가 판매가를 공식으로 다시 계산하지 않는다 (20261116000022) */
  price_manual: boolean;
  /** 제조국 나열 표기 — origin_country 를 모를 때 고시 표에만 쓴다. 관세 계산에는 안 쓴다 (20261116000021) */
  origin_note: string | null;
  /** origin_country = 'CA' 일 때만 true (DB generated column). 관세 0%, 부가세는 별도 부과. */
  ckfta_eligible: boolean | null;
  description: string | null;
  images: Json;
  /** 상품 정보 제공 고시 — active 상태에는 아래 넷과 origin_country 또는 origin_note 가 있어야 한다 (DB check) */
  material: string | null;
  care: string | null;
  manufacturer: string | null;
  as_contact: string | null;
  /** 한국 공식 정발가(원). 확인된 경우에만 채운다 — 추정치를 넣지 않는다 */
  kr_retail_krw: number | null;
  /** 이 상품 한 점의 국제 배송비(원). null이면 무게 기반 계산값, 0은 무료배송 */
  shipping_krw: number | null;
  /** 네이버 스마트스토어 상품 URL. active 상태에는 반드시 있어야 한다 (DB check) */
  smartstore_url: string | null;
  /** 캐나다 공식몰 상품 페이지 (20260830000009). 재고·가격 수집기가 이 주소를 연다 */
  official_url: string | null;
  status: ProductStatus;
  created_at: string;
  updated_at: string;
}

export type ProductVariantRow = {
  id: string;
  product_id: string;
  sku: string;
  size: string | null;
  color: string | null;
  /** 관리자 전용. 고객 응답에 절대 포함하지 않는다. */
  cost_cad_cents: number | null;
  /** 고객 노출 통합 단일가(원). */
  price_krw: number | null;
  weight_g: number | null;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  stock_type: StockType;
  active: boolean;
  /** 이 색상만의 스마트스토어 상품 URL. null이면 products.smartstore_url로 떨어진다 */
  smartstore_url: string | null;
  /** 이 색상만의 공식몰 페이지 (20260830000010). null이면 products.official_url */
  official_url: string | null;
  created_at: string;
  updated_at: string;
}

export type InventoryRow = {
  variant_id: string;
  on_hand: number;
  reserved: number;
  safety_stock: number;
  available: number;
  location: string | null;
  updated_at: string;
}

export type PurchaseRow = {
  id: string;
  variant_id: string;
  qty: number;
  unit_cost_cad_cents: number;
  gst_cad_cents: number;
  handling_fee_cad_cents: number;
  source: PurchaseSource;
  order_id: string | null;
  purchased_at: string;
  note: string | null;
  created_at: string;
}

export type SupplierListingRow = {
  id: string;
  variant_id: string;
  brand_id: string;
  product_url: string;
  supplier_sku: string | null;
  size_code: string | null;
  color_code: string | null;
  list_price_cad_cents: number | null;
  current_price_cad_cents: number | null;
  on_sale: boolean;
  availability: AvailabilityState;
  origin_country: string | null;
  tier: MonitorTier;
  last_checked_at: string | null;
  last_success_at: string | null;
  fail_count: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type StockCheckRow = {
  id: number;
  listing_id: string;
  checked_at: string;
  status: CheckStatus;
  availability: AvailabilityState | null;
  price_cad_cents: number | null;
  on_sale: boolean | null;
  raw: Json | null;
  duration_ms: number | null;
}

/** 20261008000018 — 스크래퍼 재고 리포트. 원가(CAD)가 들어 있어 관리자 전용 */
export type StockReportRow = {
  tag: string;
  generated_at: string;
  summary: Json;
  html: string;
  created_at: string;
}

export type ListingEventRow = {
  id: number;
  listing_id: string;
  type: ListingEventType;
  before: Json | null;
  after: Json | null;
  occurred_at: string;
  action_taken: string | null;
  needs_review: boolean;
  resolved_at: string | null;
  resolved_by: string | null;
}

export type FxRateRow = {
  id: number;
  pair: string;
  rate: number;
  source: string;
  effective_date: string;
  fetched_at: string;
}

export type OrderRow = {
  id: string;
  order_no: string;
  /** 게스트 주문의 연락 수단. 회원 주문이면 null (customers.email 사용). */
  contact_email: string | null;
  customer_id: string | null;
  status: OrderStatus;
  receiver_name: string;
  receiver_phone: string;
  postcode: string;
  address1: string;
  address2: string | null;
  /** 개인통관고유부호. 민감정보 — 로그/에러리포트에 남기지 않는다. */
  pccc: string;
  subtotal_krw: number;
  shipping_krw: number;
  discount_krw: number;
  total_krw: number;
  fx_cad_krw: number | null;
  fx_usd_krw_customs: number | null;
  declared_value_usd_cents: number | null;
  duty_free_expected: boolean | null;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  stripe_balance_txn_id: string | null;
  settled_gross_cad_cents: number | null;
  stripe_fee_cad_cents: number | null;
  settled_net_cad_cents: number | null;
  stripe_fx_rate: number | null;
  refunded_krw: number;
  refunded_at: string | null;
  refunded_cad_cents: number;
  dispute_status: string | null;
  dispute_opened_at: string | null;
  /** 실결제 true · 테스트 false · 카드 결제가 아니거나 옛 주문 null */
  stripe_livemode: boolean | null;
  dispute_loss_cad_cents: number;
  dispute_fee_cad_cents: number;
  /** 고객이 누른 취소 (20261224000038). 규칙은 src/lib/order-cancel.ts */
  cancel_requested_at: string | null;
  cancel_reason: string | null;
  cancel_declined_at: string | null;
  /** 배송 메일을 보낸 시각 (20261224000040). service_role 만 쓴다 */
  shipped_email_sent_at: string | null;
  delivered_email_sent_at: string | null;
  paid_at: string | null;
  placed_at: string;
  updated_at: string;
}

/** Stripe 에서 돈은 움직였는데 주문에 반영하지 못한 건 (20261223000035). 관리자 전용 */
export type PaymentIssueRow = {
  id: string;
  kind: string;
  stripe_ref: string;
  order_id: string | null;
  amount: number | null;
  currency: string | null;
  livemode: boolean;
  detail: string;
  created_at: string;
  resolved_at: string | null;
};

export type OrderItemRow = {
  id: string;
  order_id: string;
  variant_id: string;
  qty: number;
  unit_price_krw: number;
  cost_snapshot_cad_cents: number | null;
  product_name_snapshot: string;
  option_snapshot: string | null;
  origin_snapshot: string | null;
  created_at: string;
}

export type ShipmentRow = {
  id: string;
  order_id: string;
  carrier: string | null;
  tracking_no: string | null;
  actual_weight_g: number | null;
  volumetric_weight_g: number | null;
  chargeable_weight_g: number | null;
  oversize: boolean;
  shipping_cost_cad_cents: number | null;
  customs_state: CustomsStatus;
  shipped_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
}

/** 주문이 진행 단계에 들어간 시각 (20261224000041). 트리거만 쓴다 */
export type OrderStatusEventRow = {
  order_id: string;
  status: OrderStatus;
  entered_at: string;
};

export type CustomerRow = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  /** 환영 메일을 보낸 시각 (20261220000030). null 이면 아직 */
  welcome_email_sent_at: string | null;
  /** 가입 화면에서 약관에 동의하고 마친 시각 (20261225000042). null 이면 아직 */
  signup_completed_at: string | null;
  /** 광고성 정보 수신 동의. true 인 회원에게만 보낸다 */
  marketing_opt_in: boolean;
  marketing_changed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type AdminUserRow = {
  user_id: string;
  role: 'owner' | 'operator';
  created_at: string;
}

export type SettingRow = {
  key: string;
  value: Json;
  updated_at: string;
}

/** 스토어 노출용 뷰 — 원가/마진 제외, 마지막 확인 재고 기준 판매 가능 판정 */
export type StoreVariantRow = {
  variant_id: string;
  product_id: string;
  sku: string;
  size: string | null;
  color: string | null;
  price_krw: number | null;
  /** 비교가. 원가·마진과 달리 고객 노출 대상이다 */
  kr_retail_krw: number | null;
  /** 상품별 배송비(원). null이면 무게 기반 계산값 */
  shipping_krw: number | null;
  /** 결제로 가는 유일한 경로. 옵션 전용 주소가 있으면 그것이 이긴다 */
  smartstore_url: string | null;
  /** 위 주소가 이 색상 전용인가. false면 상품 주소로 떨어진 것이라 색상을 다시 골라야 한다 */
  smartstore_url_is_variant: boolean | null;
  stock_type: StockType;
  purchasable: boolean | null;
  supplier_checked_at: string | null;
  gender: ProductGender;
  category: ProductCategory;
  featured_rank: number | null;
}

/* ── 20261215000027: 경쟁사 가격 (관리자 전용 — CLAUDE.md 규칙 1) ── */

export type CompetitorPriceRow = {
  id: string;
  product_id: string;
  /** 판매처 (찰스월드 · 세레나마켓 …) */
  mall: string;
  title: string;
  url: string;
  price_krw: number;
  shipping_krw: number;
  /** 관부가세 포함가인가. 모르면 null */
  tax_included: boolean | null;
  /** 같은 상품이라고 사람이 확인했나 — 판매가 계산은 이것만 쓴다 */
  confirmed: boolean;
  /** manual · naver_capture · csv */
  source: string;
  checked_at: string;
};

/** 재고 감시(scripts/stock-health.mjs)가 새로 알린 경보 — 관리자 모니터링 「감시 알림」 */
export type StockHealthAlertRow = {
  id: string;
  /** 경보 키(stock-health.ts). 예전 health.log 에서 옮긴 줄은 `log:` 로 시작 */
  key: string;
  /** 키 접두어 — service-down · stale · gone · price-drop … */
  kind: string;
  title: string;
  body: string;
  /** 윈도우 알림을 띄웠나. 감시를 처음 켠 회차는 false */
  notified: boolean;
  raised_at: string;
};

type TableDef<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

/* ── 20260826000003: 게스트 주문 · 지원 · 증빙 (docs/IA.md §5) ── */

export type InquiryRow = {
  id: string;
  /** `Q<YYMMDD>-<5자>`. 비회원 조회용이므로 난수 성분을 포함한다. */
  ticket_no: string;
  customer_id: string | null;
  contact_email: string;
  order_id: string | null;
  /** 자사 orders 테이블에 없는 외부 주문번호 (네이버 스마트스토어 주문번호 등) */
  external_order_no: string | null;
  category: InquiryCategory;
  subject: string;
  body: string;
  status: InquiryStatus;
  created_at: string;
  updated_at: string;
}

export type InquiryAttachmentRow = {
  id: string;
  inquiry_id: string;
  storage_path: string;
  file_name: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  size_bytes: number;
  created_at: string;
}

export type InquiryReplyRow = {
  id: string;
  inquiry_id: string;
  author: 'customer' | 'operator';
  body: string;
  created_at: string;
}

export type WishlistRow = {
  customer_id: string;
  variant_id: string;
  created_at: string;
}

export type RestockAlertRow = {
  id: string;
  variant_id: string;
  customer_id: string | null;
  contact_email: string;
  created_at: string;
  notified_at: string | null;
}

export type InspectionPhotoRow = {
  id: string;
  order_id: string | null;
  variant_id: string | null;
  kind: InspectionKind;
  /** Supabase Storage 경로. 공개 URL을 저장하지 않는다. */
  storage_path: string;
  caption: string | null;
  shot_at: string;
  /** 영수증·인보이스는 마스킹 확인 전까지 false. */
  is_public: boolean;
  created_at: string;
}

export type ReviewRow = {
  id: string;
  /** 구매 확인된 후기만 존재하도록 order_items를 참조한다. */
  order_item_id: string;
  customer_id: string | null;
  rating: number;
  body: string;
  photos: Json;
  status: ReviewStatus;
  created_at: string;
  updated_at: string;
}

export type OrderLookupAttemptRow = {
  id: number;
  attempted_at: string;
  /** 원문 IP를 저장하지 않는다. 애플리케이션이 salt와 함께 해시해 넣는다. */
  ip_hash: string | null;
  order_no_attempted: string | null;
  succeeded: boolean;
}

/* ── 20261107000020: 공식몰 URL 등록 대기열 ── */
export type IntakeRequestRow = {
  id: string;
  url: string;
  brand_slug: string | null;
  gender: 'men' | 'women' | 'unisex' | 'kids' | null;
  status: 'queued' | 'waiting' | 'done' | 'failed';
  message: string | null;
  product_slug: string | null;
  requested_by: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

/* ── 20261222000034: 새 색상 후보 (관리자 전용, 원가 포함) ── */
export type ColourCandidateRow = {
  id: string;
  product_id: string;
  colour: string;
  url: string;
  sizes: string[];
  in_stock: number;
  cad_cents: number | null;
  list_cad_cents: number | null;
  on_sale: boolean;
  status: 'new' | 'requested' | 'ignored' | 'added';
  intake_request_id: string | null;
  first_seen_at: string;
  last_seen_at: string;
  updated_at: string;
}

/* ── 20261214000024: CS 에이전트 전용 테이블 5종 ── */
export type CsNaverProductMapRow = {
  id: string;
  channel_product_no: string;
  origin_product_no: string;
  product_id: string | null;
  variant_id: string | null;
  color_ko: string | null;
  product_name_naver: string | null;
  synced_at: string;
}

export type CsProductFitProfileRow = {
  id: string;
  product_id: string;
  brand_slug: string;
  fit_type: 'slim' | 'regular' | 'relaxed' | 'oversized';
  chest_offset_cm: number;
  size_bands: Json;
  layering_note: string | null;
  verified_by: string | null;
  updated_at: string;
}

export type CsNaverOrdersCacheRow = {
  product_order_id: string;
  order_id: string;
  orderer_name_hash: string;
  phone_last4: string;
  product_name: string;
  option_text: string | null;
  order_status: string;
  delivery_company: string | null;
  tracking_number: string | null;
  ordered_at: string;
  updated_at: string;
}

export type CsSessionRow = {
  id: string;
  channel: 'naver_qna' | 'naver_inquiry' | 'naver_talktalk' | 'kakao_channel';
  external_user_id: string;
  current_product_id: string | null;
  current_color_ko: string | null;
  pending_follow_up: 'sizing_preference' | 'order_verification' | 'product_identification' | null;
  customer_profile: Json;
  bot_paused_until: string | null;
  pause_reason: string | null;
  created_at: string;
  updated_at: string;
}

export type CsMessageRow = {
  id: string;
  session_id: string;
  external_msg_id: string | null;
  role: 'customer' | 'agent_draft' | 'agent_sent' | 'human_operator';
  content: string;
  sizing_result: Json | null;
  status: 'received' | 'pending_approval' | 'scheduled' | 'sent' | 'escalated' | 'rejected';
  scheduled_send_at: string | null;
  sent_at: string | null;
  created_at: string;
}

/**
 * `interface`가 아니라 `type`이어야 한다. postgrest-js의 `GenericSchema` 제약은
 * 인덱스 시그니처 호환을 요구하는데, interface는 암묵적 인덱스 시그니처를 얻지 못한다.
 * interface로 두면 `.select('id')` 결과가 조용히 `never`가 된다.
 */
export type Database = {
  public: {
    Tables: {
      admin_users: TableDef<AdminUserRow>;
      brands: TableDef<BrandRow>;
      cs_messages: TableDef<CsMessageRow>;
      cs_naver_orders_cache: TableDef<CsNaverOrdersCacheRow>;
      cs_naver_product_map: TableDef<CsNaverProductMapRow>;
      cs_product_fit_profiles: TableDef<CsProductFitProfileRow>;
      cs_sessions: TableDef<CsSessionRow>;
      customers: TableDef<CustomerRow>;
      competitor_prices: TableDef<CompetitorPriceRow>;
      stock_health_alerts: TableDef<StockHealthAlertRow>;
      fx_rates: TableDef<FxRateRow>;
      inventory: TableDef<InventoryRow>;
      listing_events: TableDef<ListingEventRow>;
      order_items: TableDef<OrderItemRow>;
      orders: TableDef<OrderRow>;
      order_status_events: TableDef<OrderStatusEventRow>;
      payment_issues: TableDef<PaymentIssueRow>;
      product_variants: TableDef<ProductVariantRow>;
      products: TableDef<ProductRow>;
      purchases: TableDef<PurchaseRow>;
      settings: TableDef<SettingRow>;
      shipments: TableDef<ShipmentRow>;
      stock_checks: TableDef<StockCheckRow>;
      supplier_listings: TableDef<SupplierListingRow>;
      stock_reports: TableDef<StockReportRow>;
      inquiries: TableDef<InquiryRow>;
      inquiry_attachments: TableDef<InquiryAttachmentRow>;
      intake_requests: TableDef<IntakeRequestRow>;
      colour_candidates: TableDef<ColourCandidateRow>;
      inquiry_replies: TableDef<InquiryReplyRow>;
      wishlists: TableDef<WishlistRow>;
      restock_alerts: TableDef<RestockAlertRow>;
      inspection_photos: TableDef<InspectionPhotoRow>;
      reviews: TableDef<ReviewRow>;
      order_lookup_attempts: TableDef<OrderLookupAttemptRow>;
    };
    Views: {
      store_variants: { Row: StoreVariantRow; Relationships: [] };
    };
    Functions: {
      is_admin: { Args: Record<string, never>; Returns: boolean };
      generate_order_no: { Args: Record<string, never>; Returns: string };
      next_order_no: { Args: Record<string, never>; Returns: string };
      generate_ticket_no: { Args: Record<string, never>; Returns: string };
    };
    Enums: {
      product_status: ProductStatus;
      stock_type: StockType;
      availability_state: AvailabilityState;
      monitor_tier: MonitorTier;
      check_status: CheckStatus;
      listing_event_type: ListingEventType;
      order_status: OrderStatus;
      customs_status: CustomsStatus;
      purchase_source: PurchaseSource;
      product_gender: ProductGender;
      inquiry_status: InquiryStatus;
      inspection_kind: InspectionKind;
      review_status: ReviewStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
