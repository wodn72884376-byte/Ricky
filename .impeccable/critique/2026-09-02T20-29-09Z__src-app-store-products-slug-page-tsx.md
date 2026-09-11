---
target: 구매 흐름 전체 (PDP → 장바구니 → 결제 → 완료 → 주문)
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 2
p1_count: 2
timestamp: 2026-09-02T20-29-09Z
slug: src-app-store-products-slug-page-tsx
---
Method: dual-agent (A: design review · B: detector + browser evidence)

# 구매 흐름 디자인 크리틱 — PDP → 장바구니 → 결제 → 완료 → 주문

Mode: Operate · 390×844 / 1440×900 실측 · 소스 + 라이브 병행

## Design Health Score — 25 / 40

| # | Heuristic | Score | Key Issue |
|---|---|---|---|
| 1 | Visibility of System Status | 2 | `장바구니 담기` 피드백 없음(토스트·aria-live 부재). 재고 API가 빈 배열이면 사이즈 5개가 아무 표시 없이 활성 |
| 2 | Match System / Real World | 3 | 통관 용어는 평이한 한국어. 고시표의 `구매 대행` 만 어긋남 |
| 3 | User Control and Freedom | 2 | `/checkout` 은 다 채워야 벽인 줄 안다. 장바구니 삭제 undo 없음 |
| 4 | Consistency and Standards | 2 | 같은 PDP 안 두 목소리. 가격 렌더러 두 벌. `MEN` vs `Men's` |
| 5 | Error Prevention | 2 | 주문이 안 되는 경로에서 PCCC 수집 |
| 6 | Recognition Rather Than Recall | 3 | 사진 스와치, 노출 사이즈 그리드, handoffNote() |
| 7 | Flexibility and Efficiency | 2 | DESIGN §8 모바일 하단 구매 바 미구현 |
| 8 | Aesthetic and Minimalist Design | 3 | 절제는 진짜. `[FILL IN]`·빈 후기·중복 고지로 감점 |
| 9 | Error Recovery | 3 | 인라인 에러 교과서적 |
| 10 | Help and Documentation | 3 | PDP 관세 아코디언에 이 상품의 숫자 없음 |
| Total | | 25/40 | 열 개 모두 적용 |

## Design Specificity Verdict

목소리·레이아웃·증거·절제는 이 제품을 위해 지어졌다. 돈이 오가는 순간에는 없다.
색상 스와치가 이름이 아니라 사진, 고시표가 지어내는 대신 `상품 등록 시 입력`,
주문 타임라인이 운영자 상태가 아닌 고객 사건, 장바구니가 `주문하기` 를 의도적으로 거부.
그러나 `/checkout` 은 PCCC까지 받고 거절하고, `/checkout/complete/아무문자열` 은 성공을 찍는다.

detect.mjs: 29개 파일 0건 exit 0 (--no-config 도 0건). 카나리로 검출기 생존 확인.
단 이 엔진은 .tsx 의 React 인라인 style 객체와 Tailwind shadow/rounded 유틸리티를 잡지 못한다 —
DESIGN §6 그림자 금지와 §5 반경 스케일은 이 스캔이 검증한 항목이 아니다.
오버레이 주입은 하지 않았다. 수치는 자체 page.evaluate 계측.

## What's Working

1. 색상 스와치가 사진이고, 사이즈 그리드가 "모름"과 "품절"을 구분한다.
2. 장바구니가 "있어야 할" 버튼을 거부하고 합산과세 총액을 보는 곳으로 재정의된다.
3. 접근성 하한이 실측으로 지켜진다 — 148개 포커스 전부 outline 2px solid black,
   콘솔 에러 0, 문서 가로 스크롤 0, alt 누락 0, 헤딩 건너뜀 0, 보이지 않는 텍스트 0.

## Priority Issues

### [P0] ① 고시표가 사업을 `구매대행` 이라고 부른다
disclosure.ts:15-16 — `구매 대행되는 100% 정품입니다` 가 74개 PDP 전부에.
같은 페이지 400px 아래는 `직접 매입해 판매하는 독립 사업자`.
DESIGN §10 금지어이자 CLAUDE.md 절대규칙 1(CRA 대리인 판정)의 사유.
하필 법적으로 게시되는 고시 표 안이다.
stock-gate.test.ts:63 이 이 문구를 고정하고 있다 — 고치면 테스트가 깨진다.
Fix: 단어 없이 사실만. `100% 정품` 제거. 테스트 뒤집고 db:seed 재실행.

### [P0] ② 결제 화면이 통관부호를 받고 나서야 주문을 못 받는다고 말한다
checkout/page.tsx:17 로그인 벽 → 6필드(PCCC 포함) → 반전 블랙 `결제하기` →
검증 통과 후에야 `이 화면으로는 주문이 접수되지 않습니다`.
빈 폼으로는 차단 안내가 뜨지 않는다(실측).
흐름 전체의 유일한 반전 블랙 CTA가 아무것도 안 하는 경로에 있다.
Fix: 차단 안내를 필드 앞으로, 폼 삭제, CTA는 고스트 `장바구니로 돌아가기`.
또는 page.tsx 에서 redirect('/cart').

### [P1] ③ 세액이 PDP에 없다
page.tsx:142 는 배송비만. 관세 아코디언에 규칙만 있고 숫자 없음.
`약 ₩338,950` 을 처음 보는 곳은 장바구니 — 결정은 PDP에서 일어난다.
preferences #9 가 "세액은 접이식 아코디언이 안고 간다"고 약속했으나 지켜지지 않음.
비용의 24%가 화면에 없다.
Fix: 배송비 아래 둘째 캡션 줄 `관세·부가세 약 ₩338,950 예상 (통관 시 수취인 납부)`.

### [P1] ④ 모바일에서 플로팅 스택이 돈 위에 앉는다
390×844 실측, 스택 박스 [306,704,44,100]:
/cart ₩1,371,400 → `₩1,371` 만 보임. 관세 캡션 126px²·과세 안내 240px² 겹침.
/orders 푸터 사업자 고지 두 줄 각 660px² 겹침.
PDP 에서는 관세 아코디언 행(풀폭 button) 오른쪽 1/3 탭이 카카오톡으로 감.
1440 에서는 겹침 0 — 모바일 전용. preferences #23 이 히어로에서 미뤘던 위험이 현실화.
Fix: <768px 에서 합계 숫자 열 pr-14, 컨테이너 pb-28. 장기적으로 §8 하단 구매 바.

### [P2] ⑤ 두 목소리
catalog.generated.ts 에 `~해요` 287군데, orders.ts 타임라인 8줄 전부.
둘 다 JSX 가 아니라 데이터 파일이라 preferences #20 의 3차 적용이 놓쳤다.
체류 시간이 가장 긴 두 표면이고 스크린샷 한 장에 함께 잡힌다.
Fix: orders.ts 손으로 8줄, scripts/arcteryx-ko.mjs 번역 사전 고치고 재생성.

## Persona Red Flags

가격을 아는 사람:
- 정발가 있는 24개 상품의 할인율이 전부 정확히 10.0% — 역산으로 읽힌다
- 80개 중 56개는 기준가 없음(코치·룰루레몬·TUMI 전부). 이기는 곳에서만 비교
- 배지가 text-editorial(28px). DESIGN §4 규정은 12px/700
- 취소선 라벨이 PDP `국내 정발가` vs 카드 `이전 가격`
- 혼합 장바구니 세액이 첫 줄 카테고리 세율만 씀 (checkout.ts:65)
- `시즌 정보: 2026/FW` 가 80개 전부 하드코딩 (코치 핸드백 포함)

한국에 없는 것을 찾는 사람:
- /api/stock 이 빈 배열 → 사이즈 5개 전부 활성, 상태 문구 없음. catalog.ts:258 purchasable:true
- 검수 사진이 회색 사각형 4개 (order-detail.tsx:207). 확대할 것이 없다
- 모든 PDP가 `아직 판매를 준비하고 있습니다` + 상품 맥락 없는 1:1 문의로 끝남
- 후기가 100% 상품에서 비어 있음
- 고지바의 1,000P 는 적립금 기능이 없어 사실이 아니다

## Minor Observations

- 푸터에 `[FILL IN: 상호 / 사업자번호 / 소재지 / 대표 / 연락처]` 문자 그대로 렌더
- 독립사업자 고지 PDP 본문·푸터 중복
- /checkout/complete/<임의> 가 어떤 문자열에나 성공 페이지. §14 요구 3항목 전부 TODO(data)
- 가격 렌더 두 벌. PriceBlock size="lg" 미사용
- 장바구니 `삭제` 버튼 22px 폭. 상품명 링크 1440에서 21.8px 높이
- 헤더 장바구니 배지 10px — 개수를 싣는다
- 품절 사이즈 버튼이 disabled 라 키보드로 `품절` 을 못 듣는다
- 1440 에서 탭 15번이 헤더를 못 벗어난다
- 연관 상품 6개 / xl 5열 → 고아 카드
- 브레드크럼 MEN vs 내비 Men's
- previewOrderNo() 미사용 export 잔존
- 모바일 갤러리가 가격 앞에 약 1000px 사진

B 미측정: /checkout 실물(소셜 로그인 전용), 실제 주문 데이터, Tailwind 형태 그림자/반경.

## Questions for the Owner

1. 결제가 스마트스토어에 있다면 이 사이트의 일은 무엇이고, /cart · /checkout ·
   /checkout/complete · /orders 는 지금 존재해야 하는가.
2. `10%` 배지는 할인인가, 할인 옷을 입은 마진 정책인가.
3. `직접 매입해 판매하는 독립 사업자` 와 `구매 대행되는 100% 정품` 중 어느 문장을 방어하는가.
   그리고 검수 사진이 0장인데 스토어를 먼저 여는가.

---

## Owner decisions (2026-09-02, this run)

- **다음에 먼저 손댈 것: [P0] ② 결제 화면 PCCC 수집.** ①(고시표 `구매대행`)보다 앞선다.
- **[P1 페르소나] `10%` 배지: 지금은 두고 나중에 판단.** 크기(28px→12px)·차액 표기·정발가
  전면 제거 셋 다 미결이다. 다음 논의 때 이 세 안을 다시 꺼낼 것.
- **이번 런의 범위: 보고서만.** 코드 변경 없음. 다음 작업은 이 스냅샷의 우선순위를 이어받는다.
