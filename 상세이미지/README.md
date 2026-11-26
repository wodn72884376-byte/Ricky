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
6. 오른쪽 위 **섹션별 나눠 받기** → JPG 여러 장이 순서대로 내려받아집니다. 스마트스토어 에디터에 순서대로 올립니다.

## 카탈로그를 바꾼 뒤
스토어 카탈로그를 다시 만들었으면(`npm run catalog:import`) 스튜디오 데이터도 다시 만듭니다.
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
fonts/                   Pretendard (이미지에 글꼴이 그대로 박힘)
images → ../public/images  스토어 상품 사진
STRUCTURE.md             섹션 순서·근거표
versions/v1/             이전 버전 (http://localhost:3001/versions/v1/)
```
