# 영상 출처

| 파일 | 출처 | 라이선스 |
|---|---|---|
| `hero-rocky-mountain.mp4` | Coverr — `coverr-edge-of-a-rocky-mountain-7100` | [Coverr License](https://coverr.co/license) — 상업적 사용 허용, 고지 의무 없음 |

**임시 자산이다.** 관문 사진(`public/images/gateways/ATTRIBUTION.md`)과 같은 처지로,
캘거리 현지 실촬영본으로 교체하는 것이 전제다. 그때 이 줄도 함께 지운다.

## 알아 둘 것

- **720p·H.264 CRF 27로 재인코딩했다** (2026-12-19). 원본 1080p 10.7MB → 2.2MB.
  60% 딤 아래라 화질 차이가 보이지 않는다. 오디오 트랙은 원래 없다. `+faststart` 로
  moov 를 앞에 둬서 다 받기 전에 재생이 시작된다. 교체할 때도 같은 명령을 쓸 것:

      ffmpeg -i 원본.mp4 -an -vf "scale=1280:-2:flags=lanczos" -c:v libx264 -preset slow \
        -crf 27 -profile:v high -pix_fmt yuv420p -movflags +faststart hero-rocky-mountain.mp4

- **포스터는 첫 프레임이다** (`hero-rocky-mountain-poster.webp`, 85KB). 영상이 그려지기 전과
  `prefers-reduced-motion` 에서 멈춰 있을 때 보이는 화면이 같아야 하므로 첫 프레임을 쓴다.
  영상을 바꾸면 포스터도 다시 뽑는다:

      ffmpeg -i hero-rocky-mountain.mp4 -frames:v 1 poster.png   # → sharp 로 webp q72

- **소리가 없어야 한다.** `muted` 없이는 브라우저가 자동재생을 막는다. 장식 영상이므로
  소리를 켤 이유도 없고, 그래서 자막도 필요 없다(`aria-hidden`).
