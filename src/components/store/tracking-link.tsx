'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** 배송 조회. 배송사 화면이 번호를 직접 입력받으므로 복사 버튼을 함께 둔다 */
export function TrackingLink({ trackingNo, page }: { trackingNo: string; page: string }) {
  const [copied, setCopied] = useState<'' | 'ok' | 'fail'>('');

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-3">
        <a
          href={page}
          target="_blank"
          rel="noreferrer"
          data-pressable
          className="inline-flex h-11 items-center rounded-ghost border border-outline px-4 text-cta font-medium text-ink transition-colors duration-[var(--motion-quick)] hover:border-ink"
        >
          배송 조회
          <span className="sr-only"> (새 창)</span>
        </a>
        <Button
          type="button"
          size="md"
          onClick={() => navigator.clipboard.writeText(trackingNo).then(() => setCopied('ok'), () => setCopied('fail'))}
        >
          송장번호 복사
        </Button>
      </div>
      <p role="status" className="mt-3 text-meta text-muted-text">
        {copied === 'ok'
          ? '송장번호를 복사했습니다. 배송 조회 화면에 붙여 넣어 주시기 바랍니다.'
          : copied === 'fail'
            ? '복사하지 못했습니다. 송장번호를 길게 눌러 복사해 주시기 바랍니다.'
            : '배송 조회 화면에서 송장번호를 입력하시면 국제 배송과 국내 배송 내역을 확인하실 수 있습니다.'}
      </p>
    </div>
  );
}
