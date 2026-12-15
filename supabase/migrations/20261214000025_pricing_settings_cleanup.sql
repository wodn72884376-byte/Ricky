-- =============================================================================
-- settings.pricing 에서 Stripe 직판 시절 값을 지운다 (2026-12-14)
--
-- 판매가는 스마트스토어 공식(src/lib/pricing STORE_PRICING: 환율 1,000원 고정 · 수수료 6% ·
-- 순마진 아우터 10% · 그 외 15% · 캐나다구스·코치 5%)이 정한다. 아래 키들은 아무 코드도 읽지
-- 않는데 설정 화면에 "기본 마진율 28%", "최저 마진율 12%" 로 떠서, 바꾸면 판매가가 바뀌는 것처럼
-- 보였다. 매출 리포트의 미달 기준도 이제 브랜드·카테고리별 목표 마진이라 min_margin_rate 를 쓰지 않는다.
--
-- 남기는 것: gst_rate (매입 GST 자동 계산), handling_fee_cad_cents (매입 입력칸 기본값).
-- =============================================================================

update settings
   set value = value
     - 'default_margin_rate'
     - 'min_margin_rate'
     - 'fx_buffer_rate'
     - 'stripe_fee_rate'
     - 'stripe_fee_fixed_krw'
     - 'stripe_fx_fee_rate'
     - 'round_to_krw'
 where key = 'pricing';
