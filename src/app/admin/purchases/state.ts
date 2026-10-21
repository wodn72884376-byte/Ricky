export type FormState = { status: 'idle' | 'ok' | 'error'; message?: string };
export const IDLE: FormState = { status: 'idle' };
