/**
 * 메일 공통 레이아웃 — DESIGN.md 를 메일 클라이언트의 한계 안으로 옮긴 것 (2026-12-20).
 *
 * 메일은 웹이 아니다:
 *   - Gmail·네이버 메일은 <style> 과 웹폰트를 대부분 버린다 → **인라인 스타일 + 표 레이아웃**.
 *     Pretendard 는 설치된 기기에서만 나오고, 나머지는 Apple SD Gothic Neo · 맑은 고딕으로 떨어진다.
 *   - webp 를 못 그리는 클라이언트가 있다 → 이미지는 jpg 변환 주소만 쓴다(`emailImage`).
 *
 * 브랜드 규칙은 그대로다: 순백 지면, 순흑 잉크, 보조 텍스트 #5d5d5d, 헤어라인 #c4c4c4,
 * 그림자·그라디언트·이모지 없음. 반전 블랙은 CTA 하나와 푸터(preferences #31)뿐이다.
 */
export const INK = '#000000';
export const PAPER = '#ffffff';
export const MUTED = '#5d5d5d';
export const OUTLINE = '#c4c4c4';
/** 검정 지면 위 고지 문단 — 흰색 70% 의 렌더 값 (preferences #31, 10.02:1) */
export const ON_INK_MUTED = '#b3b3b3';

export const FONT =
  "Pretendard, 'Pretendard Variable', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', '맑은 고딕', sans-serif";

/** HTML 이스케이프. 고객이 입력한 값(이름·주소)은 반드시 이걸 거친다 */
export function esc(s: string | number | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 사이트 상대 경로 이미지를 메일용 jpg 주소로 (Netlify Image CDN, reference-production-domain) */
export function emailImage(site: string, path: string, width = 240): string {
  if (/^https?:\/\//.test(path)) return path;
  const q = new URLSearchParams({ url: path, fm: 'jpg', q: '85', w: String(width) });
  return `${site}/.netlify/images?${q.toString()}`;
}

/** 반전 블랙 CTA — 2px 반경, 52px. 메일당 하나 */
export function ctaButton(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
  <tr><td style="background:${INK};border-radius:2px;">
    <a href="${esc(href)}" style="display:inline-block;padding:16px 28px;font-family:${FONT};font-size:15px;font-weight:700;line-height:20px;color:${PAPER};text-decoration:none;">${esc(label)}</a>
  </td></tr>
</table>`;
}

/** 섹션 사이 1px 헤어라인 */
export const RULE = `<tr><td style="padding:0 32px;"><div style="border-top:1px solid ${OUTLINE};font-size:0;line-height:0;">&nbsp;</div></td></tr>`;

export type LayoutInput = {
  site: string;
  /** 받은편지함 목록에 제목 옆으로 보이는 한 줄 */
  preheader: string;
  /** <tr> 들 — 본문 표 안에 그대로 들어간다 */
  body: string;
  /** 푸터 고지 문단 (사업자 정보) */
  legal: string;
};

export function layout({ site, preheader, body, legal }: LayoutInput): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>RICKY</title>
</head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAPER};">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAPER};border-collapse:collapse;">
<tr><td align="center" style="padding:0;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;background:${PAPER};font-family:${FONT};color:${INK};">
    <tr><td style="padding:32px 32px 24px 32px;border-bottom:1px solid ${OUTLINE};">
      <a href="${esc(site)}" style="font-family:${FONT};font-size:22px;font-weight:800;letter-spacing:0.04em;color:${INK};text-decoration:none;">RICKY</a>
    </td></tr>
    ${body}
    <tr><td style="background:${INK};padding:32px 32px 40px 32px;">
      <p style="margin:0 0 12px 0;font-family:${FONT};font-size:13px;font-weight:700;color:${PAPER};">RICKY</p>
      <p style="margin:0;font-family:${FONT};font-size:12px;line-height:19px;color:${ON_INK_MUTED};">${legal}</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
