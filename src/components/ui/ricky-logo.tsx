/**
 * RICKY 브랜드 워드마크 및 모노그램 마크 (Gunter Regular 타이포 기반 벡터).
 *
 * - 순수 벡터 `<path>`로 그려 폰트 로딩 상태와 무관하게 항상 동일한 자형을 유지한다.
 * - `currentColor`를 사용하므로 밝은 배경(`text-ink`)과 반전 푸터(`text-paper`) 양쪽에서 그대로 동작한다.
 * - 원본 SVG 파일은 `public/images/brand/`에도 동일 자형으로 보관되어 있다.
 */

const PATH_R =
  'M0 2H58C85.5 2 103.5 14.5 103.5 33C103.5 48.5 92.5 59.8 74.5 63.8L103.6 97.5H79.2L52.8 66.5C46.8 64.6 40.8 63 34.5 62.5V97.5H14V40C14 27 21.5 21 33.5 21H0V2ZM34.5 6.2V56.2C41.5 58.2 48 59.2 54.5 59.2C70.2 59.2 80.5 49.6 80.5 34C80.5 18.5 63 6.2 34.5 6.2Z';
const PATH_I = 'M106 2H140.5V97.5H120V40C120 27 127.5 21 139.5 21H106V2Z';
const PATH_C =
  'M261.5 43.2H238.5C229.5 27.5 206.5 13.8 185 13.8C169.5 13.8 162.8 22 164.2 35.5C167 61.5 196.5 83.2 226.5 83.2C242 83.2 252.5 75.5 257.5 62.6L260.5 63.6C253 85.2 233 99.5 207.8 99.5C175.8 99.5 155 77.8 155 47.5C155 18.2 177.5 0 207.8 0C236.5 0 258 17.5 261.5 43.2Z';
const PATH_K =
  'M262 2H297.5V52.8L361.8 2H368L321.2 39.2L369 97.5H343.2L305 52L297.5 57.8V97.5H277V40C277 27 284.5 21 296.5 21H262V2Z';
const PATH_Y =
  'M370 2H392.4L425.2 57L462.4 2H467.8L428.8 62.4V97.5H408.5V62.8L370 2Z';

interface BrandLogoProps {
  className?: string;
  /** 스크린리더용 대체 텍스트. null을 넘기면 장식용으로 숨긴다. */
  label?: string | null;
}

export function RickyWordmark({ className = 'h-[18px] w-auto', label = 'RICKY' }: BrandLogoProps) {
  return (
    <>
      <svg
        viewBox="0 0 468 100"
        fill="currentColor"
        aria-hidden="true"
        focusable="false"
        className={className}
      >
        <path d={PATH_R} />
        <path d={PATH_I} />
        <path d={PATH_C} />
        <path d={PATH_K} />
        <path d={PATH_Y} />
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </>
  );
}

export function RickyMark({ className = 'size-7', label = 'RICKY' }: BrandLogoProps) {
  return (
    <>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={className}
      >
        <rect width="64" height="64" rx="4" fill="currentColor" />
        <g transform="translate(9.6 10.85) scale(0.425)" fill="var(--color-paper, #ffffff)">
          <path d={PATH_R} />
        </g>
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </>
  );
}
