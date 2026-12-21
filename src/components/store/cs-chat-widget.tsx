'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, ButtonLink } from '@/components/ui/button';
import { Chat, ChevronRight } from '@/components/ui/icons';
import type { SupportActionLink } from '@/lib/cs-agent/agent-core';
import type { WebChatResponse, WebChatSessionSnapshot } from '@/lib/cs-agent/web-chat';
import { cn } from '@/lib/utils/cn';

/**
 * 자사 웹사이트 PDP · 고객센터용 AI 사이즈·재고 상담 위젯.
 *
 * 디자인 규칙 (DESIGN.md · .omd/preferences.md):
 * - 순백(#ffffff) 지면 · 순흑(#000000) 잉크 · #5d5d5d 보조 텍스트 · 1px 보더만 사용
 * - 그림자(box-shadow) 없음 · 그라디언트 없음 · 틴트 배경 없음 · 반경 0/4px 절제
 * - 반전 블랙 CTA는 페이지당 하나(구매 CTA)이므로 위젯 트리거와 버튼은 고스트 규격 사용
 * - AI 기본법 제31조 투명성 고지 1줄을 진입 시 상시 노출
 * - 모든 안내 문구는 합쇼체(~습니다 / ~입니다 / ~주십시오), 이모지·느낌표 금지
 */

export type CsChatProductContext = {
  slug: string;
  brand: string;
  name: string;
  colorKo: string;
  gender: 'men' | 'women' | 'unisex' | 'kids';
  category: string;
  hasSizeChart: boolean;
};

type ChatEntry = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  resolvedProduct?: WebChatResponse['resolvedProduct'];
  supportAction?: SupportActionLink | null;
};

type CsChatWidgetProps = {
  /** 'sheet': PDP 우측(모바일 전체) 드로어 시트 / 'inline': 고객센터 문서 흐름 내 직접 배치 */
  mode: 'sheet' | 'inline';
  /** PDP에서 보고 있는 상품·색상 컨텍스트. 고객센터에서는 생략한다. */
  product?: CsChatProductContext;
  className?: string;
};

const AI_DISCLOSURE_NOTICE = '실시간 재고와 사이즈 확인을 위해 AI 상담 도우미가 먼저 응대합니다.';
const PRIVACY_NOTE = '개인통관고유부호(P로 시작하는 13자리)나 카드번호는 입력하지 않도록 주의해 주시기 바랍니다.';

function quickPromptsFor(product?: CsChatProductContext): { label: string; message: string }[] {
  if (!product) {
    return [
      { label: '사이즈 추천 예시', message: '아크테릭스 베타 재킷 175에 72 블랙 사이즈 추천 궁금합니다' },
      { label: '배송·관세 안내', message: '배송 기간과 관세 기준이 궁금합니다' },
      { label: '교환·반품 안내', message: '교환·반품 절차가 궁금합니다' },
    ];
  }

  const isApparel =
    product.hasSizeChart ||
    product.category === 'outerwear' ||
    product.category === 'top' ||
    product.category === 'bottom';

  if (!isApparel) {
    return [
      { label: '현재 재고 확인', message: `${product.colorKo} 현재 재고 있나요?` },
      { label: '관세·배송 안내', message: '이 상품 관세와 배송 기간이 궁금합니다' },
      { label: '교환·반품 안내', message: '교환·반품 절차가 궁금합니다' },
    ];
  }

  if (product.gender === 'kids') {
    return [
      { label: '키 125cm 사이즈 추천', message: '아이 키 125cm인데 어떤 사이즈가 맞을까요?' },
      { label: '현재 재고 확인', message: `${product.colorKo} 현재 재고 있나요?` },
      { label: '관세·배송 안내', message: '이 상품 관세와 배송 기간이 궁금합니다' },
    ];
  }

  if (product.gender === 'women') {
    return [
      { label: '163/52 사이즈 추천', message: '163에 52인데 안에 니트 입으면 어떤 사이즈가 맞을까요?' },
      { label: '현재 재고 확인', message: `${product.colorKo} 현재 재고 있나요?` },
      { label: '관세·배송 안내', message: '이 상품 관세와 배송 기간이 궁금합니다' },
    ];
  }

  return [
    { label: '175/72 사이즈 추천', message: '175에 72인데 안에 맨투맨 입으면 어떤 사이즈가 맞을까요?' },
    { label: '현재 재고 확인', message: `${product.colorKo} 현재 재고 있나요?` },
    { label: '관세·배송 안내', message: '이 상품 관세와 배송 기간이 궁금합니다' },
  ];
}

function welcomeEntry(product?: CsChatProductContext): ChatEntry {
  if (product) {
    return {
      id: 'welcome',
      role: 'assistant',
      text: `${product.brand} ${product.name}(${product.colorKo})을 보고 계십니다. 키와 몸무게, 선호하시는 핏이나 궁금하신 재고·관세를 입력해 주시면 바로 확인해 드리겠습니다.`,
    };
  }
  return {
    id: 'welcome',
    role: 'assistant',
    text: '안녕하세요, 스마일리키입니다. 궁금하신 상품명과 키·몸무게, 재고, 배송·관세, 교환·반품 문의를 입력해 주시면 확인 후 안내해 드리겠습니다.',
  };
}

function CloseIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 5l10 10M15 5 5 15" />
    </svg>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-label="답변을 확인하고 있습니다">
      <span className="animate-dots size-1.5 rounded-full bg-ink" style={{ animationDelay: '0ms' }} />
      <span className="animate-dots size-1.5 rounded-full bg-ink" style={{ animationDelay: '200ms' }} />
      <span className="animate-dots size-1.5 rounded-full bg-ink" style={{ animationDelay: '400ms' }} />
    </span>
  );
}

export function CsChatWidget({ mode, product, className }: CsChatWidgetProps) {
  const [open, setOpen] = useState(mode === 'inline');
  const [messages, setMessages] = useState<ChatEntry[]>(() => [welcomeEntry(product)]);
  const [session, setSession] = useState<WebChatSessionSnapshot | undefined>(undefined);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const headingId = useId();
  const inputId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timersRef = useRef<number[]>([]);

  const productSlug = product?.slug;
  const productColorKo = product?.colorKo;

  const clearPendingTimers = useCallback(() => {
    for (const t of timersRef.current) {
      window.clearTimeout(t);
    }
    timersRef.current = [];
  }, []);

  // PDP에서 상품이 바뀌면 대화를 새 상품 기준으로 초기화하고,
  // 같은 상품에서 색상만 바뀐 경우 아직 대화가 시작되기 전이면 안내 문구만 최신 색상으로 맞춘다.
  const prevSlugRef = useRef<string | undefined>(productSlug);
  const prevColorRef = useRef<string | undefined>(productColorKo);
  useEffect(() => {
    if (prevSlugRef.current !== productSlug) {
      prevSlugRef.current = productSlug;
      prevColorRef.current = productColorKo;
      clearPendingTimers();
      abortRef.current?.abort();
      setMessages([welcomeEntry(product)]);
      setSession(undefined);
      setError(null);
      setLoading(false);
      return;
    }
    if (prevColorRef.current !== productColorKo) {
      prevColorRef.current = productColorKo;
      setMessages((prev) => (prev.length === 1 && prev[0]?.id === 'welcome' ? [welcomeEntry(product)] : prev));
    }
  }, [productSlug, productColorKo, product, clearPendingTimers]);

  // 언마운트 시 진행 중인 요청·타이머 정리
  useEffect(() => {
    return () => {
      clearPendingTimers();
      abortRef.current?.abort();
    };
  }, [clearPendingTimers]);

  // 시트 모드: 열림 시 입력창 포커스 · 바디 스크롤 잠금 · Esc 키 닫기
  useEffect(() => {
    if (mode !== 'sheet' || !open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mode, open]);

  // 새 메시지가 추가되면 로그 하단으로 부드럽게 스크롤
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, loading]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || loading) return;

      clearPendingTimers();
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setError(null);
      setDraft('');
      setLoading(true);

      const userEntry: ChatEntry = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: trimmed,
      };
      setMessages((prev) => [...prev, userEntry]);

      try {
        const res = await fetch('/api/cs-chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            productSlug,
            colorKo: productColorKo,
            session,
          }),
        });

        const data = (await res.json()) as WebChatResponse | { ok: false; error: string };
        if (!res.ok || !data.ok) {
          setError('error' in data && data.error ? data.error : '답변을 불러오지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.');
          setLoading(false);
          return;
        }

        setSession(data.session);

        const reducedMotion =
          typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const bubbles = data.bubbles.length > 0 ? data.bubbles : [{ text: data.fullText, delayMs: 0 }];

        if (reducedMotion || bubbles.length === 1) {
          const only = bubbles[0]!;
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              text: only.text,
              resolvedProduct: data.resolvedProduct,
              supportAction: data.supportAction,
            },
          ]);
          setLoading(false);
          return;
        }

        // 여러 문장으로 나뉜 경우 짧은 간격으로 자연스럽게 순차 표시
        let elapsed = 0;
        bubbles.forEach((bubble, idx) => {
          const isLast = idx === bubbles.length - 1;
          const stepDelay = idx === 0 ? Math.min(bubble.delayMs, 250) : Math.min(bubble.delayMs, 320);
          elapsed += stepDelay;
          const timer = window.setTimeout(() => {
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}-${idx}`,
                role: 'assistant',
                text: bubble.text,
                resolvedProduct: isLast ? data.resolvedProduct : undefined,
                supportAction: isLast ? data.supportAction : undefined,
              },
            ]);
            if (isLast) {
              setLoading(false);
            }
          }, elapsed);
          timersRef.current.push(timer);
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError('네트워크 연결을 확인하지 못했습니다. 잠시 후 다시 시도해 주시기 바랍니다.');
        setLoading(false);
      }
    },
    [clearPendingTimers, loading, productColorKo, productSlug, session],
  );

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void sendMessage(draft);
  }

  function handleReset() {
    clearPendingTimers();
    abortRef.current?.abort();
    setMessages([welcomeEntry(product)]);
    setSession(undefined);
    setError(null);
    setLoading(false);
    inputRef.current?.focus();
  }

  function closeSheet() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  const quickPrompts = quickPromptsFor(product);
  const showQuickPrompts = messages.length <= 1;

  const panelBody = (
    <div className={cn('flex flex-col bg-paper', mode === 'sheet' ? 'h-full' : 'border border-outline')}>
      {/* 상단 헤더 */}
      <div className="flex items-start justify-between gap-4 border-b border-outline px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Chat size={18} className="shrink-0 text-ink" />
            <h2 id={headingId} className="text-product font-bold text-ink">
              RICKY AI 사이즈·재고 상담
            </h2>
          </div>
          {product && (
            <p className="mt-1 truncate text-meta text-muted-text">
              {product.brand} · {product.name} · {product.colorKo}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 1 && (
            <button
              type="button"
              onClick={handleReset}
              className="flex min-h-11 items-center px-2.5 text-meta text-muted-text underline underline-offset-4 hover:text-ink"
            >
              초기화
            </button>
          )}
          {mode === 'sheet' && (
            <button
              type="button"
              onClick={closeSheet}
              aria-label="상담 창 닫기"
              className="flex size-11 items-center justify-center text-ink hover:opacity-70"
            >
              <CloseIcon />
            </button>
          )}
        </div>
      </div>

      {/* AI 기본법 제31조 1줄 투명성 고지 */}
      <div className="border-b border-outline px-5 py-2.5">
        <p className="text-meta leading-relaxed text-muted-text">{AI_DISCLOSURE_NOTICE}</p>
      </div>

      {/* 대화 로그 */}
      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className={cn(
          'flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-5',
          mode === 'inline' && 'max-h-[420px] min-h-[240px]',
        )}
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              'flex flex-col gap-1.5',
              msg.role === 'user' ? 'items-end' : 'items-start',
            )}
          >
            <span className="text-meta font-bold text-muted-text">
              {msg.role === 'user' ? '고객님' : 'RICKY AI'}
            </span>
            <div
              className={cn(
                'max-w-[90%] text-label leading-relaxed text-ink',
                msg.role === 'user'
                  ? 'rounded-ghost border border-ink bg-paper px-4 py-2.5'
                  : 'border-l-2 border-ink py-0.5 pl-3.5',
              )}
            >
              <p className="whitespace-pre-line">{msg.text}</p>

              {/* 고객센터에서 상품이 자동 식별된 경우 상품 상세 링크 제공 */}
              {mode === 'inline' && msg.resolvedProduct && (
                <p className="mt-2.5">
                  <Link
                    href={msg.resolvedProduct.href}
                    className="inline-flex items-center gap-1 text-meta font-bold text-ink underline underline-offset-4"
                  >
                    {msg.resolvedProduct.brand} {msg.resolvedProduct.name} 보기
                  </Link>
                </p>
              )}

              {/* 반품·클레임·에스컬레이션 시 웹사이트 1:1 문의 접수 버튼 제공 */}
              {msg.supportAction && (
                <div className="mt-3">
                  <ButtonLink
                    href={msg.supportAction.href}
                    variant="ghost"
                    size="md"
                    chevron
                    onClick={() => {
                      if (mode === 'sheet') setOpen(false);
                    }}
                  >
                    {msg.supportAction.label}
                  </ButtonLink>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex flex-col items-start gap-1.5">
            <span className="text-meta font-bold text-muted-text">RICKY AI</span>
            <div className="border-l-2 border-ink py-1 pl-3.5">
              <TypingDots />
            </div>
          </div>
        )}

        {/* 빠른 질문 선택 버튼 */}
        {showQuickPrompts && !loading && (
          <div className="mt-1 flex flex-col gap-2 pt-2">
            <p className="text-meta text-muted-text">자주 묻는 질문으로 바로 시작하실 수 있습니다.</p>
            <div className="flex flex-wrap gap-2">
              {quickPrompts.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  onClick={() => void sendMessage(qp.message)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-ghost border border-outline bg-paper px-3.5 py-2 text-left text-meta font-bold text-ink transition-colors hover:border-ink"
                >
                  <span>{qp.label}</span>
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 입력 폼 */}
      <form onSubmit={handleSubmit} className="border-t border-outline px-5 py-4">
        <label htmlFor={inputId} className="sr-only">
          상담 문의 입력
        </label>
        <div className="flex gap-2">
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={500}
            disabled={loading}
            placeholder={
              product
                ? '예: 175에 72인데 맨투맨 입고 M 맞을까요?'
                : '예: 아크테릭스 베타 175/72 사이즈 추천'
            }
            className="h-12 min-w-0 flex-1 rounded-ghost border border-outline-strong bg-paper px-3.5 text-label text-ink placeholder:text-muted-text focus:border-ink disabled:opacity-40"
          />
          <Button
            type="submit"
            variant="ghost"
            size="md"
            disabled={loading || !draft.trim()}
            className="h-12 shrink-0 border-ink px-5"
          >
            전송
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-2.5 text-meta text-error">
            {error}
          </p>
        )}
        <p className="mt-2.5 text-meta text-muted-text">{PRIVACY_NOTE}</p>
      </form>
    </div>
  );

  if (mode === 'inline') {
    return <div className={cn('max-w-[var(--measure-prose)]', className)}>{panelBody}</div>;
  }

  return (
    <div className={className}>
      {/* PDP 인라인 트리거 — 구매 CTA(반전 블랙)와 경쟁하지 않도록 고스트 규격 유지 */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-ghost border border-outline bg-paper px-4 py-2.5 text-left text-label text-ink transition-colors hover:border-ink"
      >
        <span className="flex items-center gap-2 font-bold">
          <Chat size={18} className="shrink-0" />
          <span>AI 사이즈·재고 상담</span>
        </span>
        <span className="flex items-center gap-1 text-meta text-muted-text">
          <span>키·몸무게로 바로 확인</span>
          <ChevronRight size={14} className="text-ink" />
        </span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* 스크림 — DESIGN.md §5: #000000 opacity 0.4, z-scrim(400) */}
            <div
              aria-hidden="true"
              onClick={closeSheet}
              className="fixed inset-0 z-[var(--z-scrim)] bg-ink/40"
            />
            {/* 시트 — z-sheet(500), 플로팅 컨트롤(300)·헤더(200) 위에서 깔끔하게 덮음, 그림자 없음 */}
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={headingId}
              className="animate-panel-in fixed inset-0 z-[var(--z-sheet)] flex flex-col bg-paper md:inset-y-0 md:left-auto md:right-0 md:w-[440px] md:border-l md:border-outline"
            >
              {panelBody}
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
