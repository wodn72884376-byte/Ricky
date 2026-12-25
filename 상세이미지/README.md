# RICKY 상세페이지 스튜디오 (v2)

스토어 카탈로그의 상품을 골라 네이버 스마트스토어·쿠팡용 상세 이미지를 만듭니다.
**상품 데이터에 있는 사실만** 씁니다. 근거가 없는 섹션은 자동으로 빠집니다.

## 열기
```bash
cd ~/스마일리키/상세이미지 && python3 -m http.server 3001
```
→ http://localhost:3001 (특정 상품 바로 열기: `http://localhost:3001/#arcteryx-beta-jacket-men`)

## 쓰는 순서
1. 왼쪽에서 상품을 고릅니다.
2. 오른쪽 **첫 화면 훅**에서 후보 3개 중 하나를 고릅니다.
3. 캔버스의 글자는 눌러서 바로 고칠 수 있습니다. 사진은 누르거나 끌어다 놓으면 바뀝니다.
4. **출고 전 검수** 칸에 이 상품의 실제 검수 사진을 올립니다 (안 올리면 그 칸은 이미지에서 빠집니다).
5. **자동 검수**가 모두 초록인지 봅니다.
6. 오른쪽 위 **편집본 저장** → 아래 명령으로 JPG를 만듭니다. 스마트스토어 에디터에 `01.jpg`부터 순서대로 올립니다.
   (**섹션별 나눠 받기**는 브라우저에서 바로 받는 예비 방법입니다. 화면을 다시 그려서 찍기 때문에 글꼴·줄바꿈이 조금 어긋날 수 있고 인터넷이 필요합니다.)

## 고품질 내보내기 (실제 크롬으로 렌더)
```bash
cd ~/스마일리키
PY=~/scrapling-env/bin/python
$PY 상세이미지/scripts/export.py --html ~/Downloads/RICKY_<slug>_편집본.html   # 스튜디오에서 고친 그대로
$PY 상세이미지/scripts/export.py --slug arcteryx-beta-jacket-men                # 기본값으로 바로
$PY 상세이미지/scripts/export.py --brand 아크테릭스                              # 브랜드 전체
$PY 상세이미지/scripts/export.py --all                                           # 전 상품 (264개 약 5분)
```
- 결과: `상세이미지/export/<slug>/smartstore_860/01.jpg …` (git 에 올리지 않음). 쿠팡도 받으려면 `--platforms smartstore,coupang`.
- `--slug`·`--brand`·`--all`은 기본 훅과 데이터가 있는 섹션 전부로 만들고, **검수 사진 칸은 빠집니다.** 검수 사진을 넣으려면 편집본으로 내보냅니다.
- 폴더마다 `manifest.json`에 내보낸 시각과 그때의 판매가가 남습니다. 가격이 바뀐 상품은 다시 내보내야 합니다.
- 장당 최대 높이는 `--max-h` (기본 1500px). 자르는 규칙은 스튜디오와 같습니다(섹션 경계 우선).

## 웹사이트 상품 상세에 넣기 (`--web`)
```bash
$PY 상세이미지/scripts/export.py --web --with-model     # 모델 착용 컷이 있는 상품 전부
$PY 상세이미지/scripts/export.py --web --slug <slug>    # 한 상품
```
- 가격·배송·관세·FAQ·교환·마무리 섹션을 빼고 860px webp 로 `public/images/detail-pages/<slug>/` 에 만듭니다.
  가격은 웹 구매 패널이 실시간으로 보여 주므로 이미지에 넣지 않습니다(가격이 남으면 그 상품은 실패로 멈춤).
- 목록 `src/lib/detail-pages.generated.ts` 가 함께 갱신되고, 상품 상세 설명 아래에 자동으로 붙습니다.
- 위쪽 갤러리는 공식 사진 그대로입니다. 모델 착용 컷을 새로 넣었으면 `catalog:import` → `build-catalog-data` → `--web` 순서로 다시 만듭니다.

## 카탈로그나 가격을 바꾼 뒤
스토어 카탈로그를 다시 만들었거나(`npm run catalog:import`) **판매가·배송비가 바뀌었으면** 스튜디오 데이터부터 다시 만들고 내보냅니다.
판매가·배송비·정발가·고시환율은 DB 에서 읽습니다. DB 를 못 읽으면 멈춥니다.
```bash
cd ~/스마일리키 && npx tsx 상세이미지/scripts/build-catalog-data.ts
```

## 파일
```
index.html               스튜디오 화면
css/detail-canvas.css    상세페이지 디자인 (480px 기준, 흑백)
css/studio.css           작업 화면
js/catalog-data.js       생성 파일 — 위 명령으로 다시 만듦
js/page-builder.js       섹션 조립 (무엇을 언제 빼는지 여기 있음)
js/studio.js             훅·섹션 토글·검수·내보내기
js/formal-tone.js        ~해요 → ~합니다
scripts/export.py        크롬 렌더 내보내기 (위 명령)
fonts/                   Pretendard (이미지에 글꼴이 그대로 박힘)
images → ../public/images  스토어 상품 사진
STRUCTURE.md             섹션 순서·근거표
versions/v1/             이전 버전 (http://localhost:3001/versions/v1/)
```
