/** 표의 체크박스가 붙는 폼 id(`form="bulk-status"`). 표(서버)와 일괄 변경 줄(클라이언트)이 함께 쓴다 */
export const BULK_FORM_ID = 'bulk-status';

export type BulkState =
  | { status: 'idle' }
  | { status: 'ok'; changed: number; skipped: string[] }
  | { status: 'error'; message: string };

export const BULK_IDLE: BulkState = { status: 'idle' };
