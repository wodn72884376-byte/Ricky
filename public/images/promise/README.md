# 약속 카드 아이콘 (홈 — `믿고 구매하실 수 있는 이유`)

운영자가 준 선화 아이콘 4장이다 (2026-09-03). `src/app/(store)/page.tsx` 의 `PROMISES` 가
이 경로를 가리키고, `fit: 'contain'` 으로 자르지 않고 앉힌다.

| 파일 | 카드 | 그림 |
|---|---|---|
| `authenticity.webp` | 정품 | 단풍잎 + 영수증이 붙은 쇼핑백 + 보증 배지 |
| `inspection.webp` | 검수 | 클립보드 + 돋보기·체크 + 조리개 + 문서 다섯 장 |
| `shipping.webp` | 배송 | 상자 + 비행기 + 태극 지구 |
| `returns.webp` | 교환·반품 | 지구를 얹은 방패 + 순환 화살표 |

## 원본에서 한 처리

받은 것은 2270×1888 JPG 4장(각 1.2MB, 합계 5MB)이었다. 그대로 두면 홈 첫 화면에서
5MB를 받는다. `sharp` 로 두 가지를 했다:

1. **흰 여백 트림** (`trim`) — 원본은 그림 둘레에 여백이 넓다. `object-contain` 이라
   여백을 그대로 두면 상자 안에서 그림이 한 번 더 작아진다.
2. **webp 900px, quality 92** — 5MB → 171KB.

다시 만들려면:

    node -e "const sharp=require('sharp');(async()=>{for(const f of ['authenticity','inspection','shipping','returns']){const b=await sharp('원본/'+f+'.jpg').trim({threshold:12}).toBuffer();await sharp(b).resize({width:900,withoutEnlargement:true}).webp({quality:92}).toFile('public/images/promise/'+f+'.webp');}})()"

## 최종형이 아니다

DESIGN.md §4·§7 은 **정품 보증을 방패·체크 아이콘으로 만들지 말라**고 두 곳에서 못박는다
("배지는 아무것도 증명하지 않는다"). 이 자리의 정답은 **실제 검수 사진과 매입 영수증**이다.
지금 아이콘은 그때까지의 중간 단계다 — 근거는 `.omd/preferences.md` #24.
