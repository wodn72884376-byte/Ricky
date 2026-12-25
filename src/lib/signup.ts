/**
 * 가입 화면 · 회원 정보 입력 — 순수 함수 (2026-12-25 운영자 결정).
 *
 * 소셜 로그인 뒤 처음 한 번 이름·연락처·약관 동의를 받는다. 광고 수신은 선택이고,
 * 동의하지 않아도 가입된다 — 필수 동의와 한 칸으로 묶지 않는다.
 */
import { normalizePhone } from '@/lib/checkout-buy';

export type ProfileInput = { name: string; phone: string; marketing: boolean };
export type SignupField = 'name' | 'phone' | 'terms' | 'privacy';
export type FieldErrors = Partial<Record<SignupField, string>>;
export type Parsed = { ok: true; data: ProfileInput } | { ok: false; fieldErrors: FieldErrors };

type Get = (name: string) => FormDataEntryValue | null;

const text = (get: Get, name: string) => {
  const v = get(name);
  return typeof v === 'string' ? v.trim() : '';
};

/** 내 정보에서 고칠 때. 약관은 가입할 때 이미 동의했다 */
export function parseProfile(get: Get): Parsed {
  const fieldErrors: FieldErrors = {};
  const name = text(get, 'name');
  if (!name) fieldErrors.name = '이름을 입력해 주시기 바랍니다.';
  else if (name.length > 40) fieldErrors.name = '이름은 40자 이내로 입력해 주시기 바랍니다.';

  const phone = normalizePhone(text(get, 'phone'));
  if (!/^01[016789]\d{7,8}$/.test(phone)) fieldErrors.phone = '휴대전화 번호를 010-1234-5678 형식으로 입력해 주시기 바랍니다.';

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data: { name, phone, marketing: text(get, 'marketing') === 'on' } };
}

export function parseSignup(get: Get): Parsed {
  const profile = parseProfile(get);
  const fieldErrors: FieldErrors = profile.ok ? {} : { ...profile.fieldErrors };
  if (text(get, 'terms') !== 'on') fieldErrors.terms = '이용약관에 동의하셔야 가입하실 수 있습니다.';
  if (text(get, 'privacy') !== 'on') fieldErrors.privacy = '개인정보 수집·이용에 동의하셔야 가입하실 수 있습니다.';
  if (!profile.ok || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return profile;
}

/**
 * 로그인·가입 뒤 돌아갈 곳. 우리 경로만 통과시킨다 (오픈 리다이렉트 방지).
 * 브라우저는 `\\` 를 `/` 로 읽으므로 `/\\evil.com` 도 막는다. 가입 화면으로 되돌리면 맴돈다.
 */
export function safeNext(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/') || /^\/[/\\]/.test(raw)) return '/';
  return /^\/(signup|login)(?=[/?#]|$)/.test(raw) ? '/' : raw;
}

export const signupPath = (next: string) => `/signup?next=${encodeURIComponent(next)}`;

/** `01012345678` → `010-1234-5678`. 입력칸에 다시 채울 때 쓴다 */
export function formatPhone(digits: string | null | undefined): string {
  return (digits ?? '').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
}
