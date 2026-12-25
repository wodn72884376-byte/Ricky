/** `'use server'` 파일은 함수만 export 할 수 있어 여기 둔다 */
export type CancelState = { status: 'idle' | 'error'; message?: string };

export const CANCEL_INITIAL: CancelState = { status: 'idle' };
