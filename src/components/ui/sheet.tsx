'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * 옆에서 열리는 시트 — 모바일 메뉴(왼쪽)와 장바구니(오른쪽).
 *
 * 네이티브 `<dialog>` 다. 포커스 가두기, Esc, 뒤 지면 비활성화, 닫은 뒤 포커스 되돌리기를
 * 브라우저가 하고, 최상위 층에 뜨므로 z-index 를 다투지 않는다. 바깥을 눌러도 닫힌다.
 * 모양과 모션은 `globals.css` 의 `.sheet`.
 */
export function Sheet({
  open,
  onClose,
  side = 'right',
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  side?: 'left' | 'right';
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      data-side={side}
      aria-label={title}
      className="sheet"
      onClose={onClose}
      // 배경(::backdrop)을 누르면 이벤트 대상이 dialog 자신이다
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex h-full flex-col px-4 pb-6 md:px-6">
        <div className="flex h-16 shrink-0 items-center justify-between">
          <p className="text-nav font-medium text-ink">{title}</p>
          <button type="button" onClick={onClose} className="-mr-3 flex size-11 items-center justify-center">
            <span className="sr-only">닫기</span>
            <span aria-hidden="true" className="relative block size-4">
              <span className="absolute inset-x-0 top-1/2 h-px rotate-45 bg-ink" />
              <span className="absolute inset-x-0 top-1/2 h-px -rotate-45 bg-ink" />
            </span>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
