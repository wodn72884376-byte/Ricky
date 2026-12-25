/** 표의 체크박스가 붙는 폼 id(`form="bulk-status"`). 표(서버)와 일괄 변경 줄(클라이언트)이 함께 쓴다 */
export const BULK_FORM_ID = 'bulk-status';

/** 목록에 한 번에 보여 주고 바꿀 수 있는 상품 수. Supabase 가 한 번에 돌려주는 최대 줄 수와 같다 */
export const PRODUCT_LIST_MAX = 1000;

export type BulkState =
  | { status: 'idle' }
  | { status: 'ok'; changed: number; skipped: string[] }
  | { status: 'error'; message: string };

export const BULK_IDLE: BulkState = { status: 'idle' };
