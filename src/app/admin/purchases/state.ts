export type FormState = {
  status: 'idle' | 'ok' | 'error';
  message?: string;
  /** 확인이 필요한 저장. 이 값을 `confirm` 으로 되돌려 보내면 그대로 기록한다 */
  confirmKey?: string;
};
export const IDLE: FormState = { status: 'idle' };
