/**
 * 연속 메시지 디바운서.
 * 고객이 "안녕하세요" -> "아크테릭스 베타" -> "175에 72 M 맞을까요?" 처럼
 * 여러 번 끊어 보낼 때 마지막 입력 후 debounceMs 만큼 기다려 1건으로 합쳐 처리합니다.
 * 운영자 개입(cancel)이 들어오면 대기 중인 배치를 즉시 취소합니다.
 */
export class MessageDebouncer {
  private pending = new Map<
    string,
    {
      messages: string[];
      timer: ReturnType<typeof setTimeout>;
      firstAt: number;
    }
  >();

  constructor(
    private readonly debounceMs: number,
    private readonly maxWaitMs: number,
    private readonly onFlush: (sessionKey: string, combinedText: string, count: number) => void | Promise<void>,
  ) {}

  enqueue(sessionKey: string, text: string): void {
    const now = Date.now();
    const existing = this.pending.get(sessionKey);

    if (existing) {
      clearTimeout(existing.timer);
      existing.messages.push(text);
      const elapsed = now - existing.firstAt;
      const remaining = Math.max(0, Math.min(this.debounceMs, this.maxWaitMs - elapsed));
      existing.timer = setTimeout(() => this.flush(sessionKey), remaining);
      return;
    }

    const timer = setTimeout(() => this.flush(sessionKey), this.debounceMs);
    this.pending.set(sessionKey, {
      messages: [text],
      timer,
      firstAt: now,
    });
  }

  cancel(sessionKey: string): boolean {
    const existing = this.pending.get(sessionKey);
    if (!existing) return false;
    clearTimeout(existing.timer);
    this.pending.delete(sessionKey);
    return true;
  }

  hasPending(sessionKey: string): boolean {
    return this.pending.has(sessionKey);
  }

  clearAll(): void {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
    }
    this.pending.clear();
  }

  private flush(sessionKey: string): void {
    const entry = this.pending.get(sessionKey);
    if (!entry) return;
    this.pending.delete(sessionKey);
    const combined = entry.messages.join(' ').trim();
    void this.onFlush(sessionKey, combined, entry.messages.length);
  }
}
