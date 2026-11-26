export type IntakeFormState =
  | { status: 'idle' }
  | { status: 'ok'; added: number; skipped: string[] }
  | { status: 'error'; message: string; skipped?: string[] };

export const INTAKE_IDLE: IntakeFormState = { status: 'idle' };
