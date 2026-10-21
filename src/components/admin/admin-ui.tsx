import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * 운영 화면 공통 조각. 시각 언어는 스토어와 같다 — 그림자 없음, 흑백, 행 사이 1px 룰 (DESIGN.md §9).
 * 운영자용 문구는 짧고 건조하게 (§10 "대시보드 경보").
 */

/** 검색·필터 입력. 박스형 입력이라 Outline Strong(#949494) 보더 (§2) */
export const ADMIN_CONTROL =
  'h-11 rounded-ghost border border-outline-strong bg-paper px-4 text-body text-ink ' +
  'transition-colors duration-[var(--motion-quick)] focus:border-ink';

export const ADMIN_BUTTON =
  'h-11 rounded-ghost border border-outline bg-paper px-5 text-cta font-bold text-ink ' +
  'transition-colors duration-[var(--motion-quick)] hover:border-ink disabled:opacity-40';

export const ADMIN_BUTTON_INVERTED =
  'h-11 rounded-inverted bg-ink px-5 text-cta font-bold text-paper hover:brightness-[1.4] disabled:opacity-40';

export function AdminHeader({ title, lead, actions }: { title: string; lead?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-headline font-bold text-ink">{title}</h1>
        {lead && <p className="mt-1 text-body text-muted-text">{lead}</p>}
      </div>
      {actions}
    </div>
  );
}

/** Supabase 키가 없을 때. 숫자를 지어내지 않는다 */
export function NoDatabase({ what }: { what: string }) {
  return (
    <p role="status" className="mt-6 border border-outline p-4 text-body text-muted-text">
      데이터베이스에 연결되지 않았습니다. <code>.env.local</code>의 Supabase 키를 채우면 {what}이 나옵니다.
    </p>
  );
}

export function LoadError({ what }: { what: string }) {
  return (
    <p role="alert" className="mt-6 border border-outline p-4 text-body text-error">
      {what}을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.
    </p>
  );
}

/** 표. 모바일에서 열을 숨기지 않고 가로 스크롤로 감싼다 (§8) */
export function AdminTable({ head, children, className }: { head: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('mt-6 overflow-x-auto border-t border-outline', className)}>
      <table className="w-full min-w-[720px] border-collapse text-left text-body">
        <thead>
          <tr className="border-b border-outline">{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Th({ children, numeric, className }: { children?: ReactNode; numeric?: boolean; className?: string }) {
  return (
    <th scope="col" className={cn('whitespace-nowrap px-3 py-3 text-label font-bold text-ink', numeric && 'text-right', className)}>
      {children}
    </th>
  );
}

export function Td({ children, numeric, className }: { children?: ReactNode; numeric?: boolean; className?: string }) {
  return (
    <td
      data-numeric={numeric || undefined}
      className={cn('px-3 py-3 align-top', numeric && 'whitespace-nowrap text-right tabular-nums', className)}
    >
      {children}
    </td>
  );
}

/** 라벨 + 입력 한 쌍 */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-meta font-bold text-ink">{label}</span>
      {children}
      {hint && <span className="text-meta text-muted-text">{hint}</span>}
    </label>
  );
}

/** 폼 결과 한 줄. 성공은 색 없이 문장으로, 실패는 에러 색 (§14) */
export function FormMessage({ state }: { state: { status: 'idle' | 'ok' | 'error'; message?: string } }) {
  if (state.status === 'idle' || !state.message) return null;
  return (
    <p role={state.status === 'error' ? 'alert' : 'status'} className={cn('text-meta', state.status === 'error' ? 'text-error' : 'text-ink')}>
      {state.message}
    </p>
  );
}
