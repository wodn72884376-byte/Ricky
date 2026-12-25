import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight } from '@/components/ui/icons';
import { RickyWordmark } from '@/components/ui/ricky-logo';

/**
 * 로그인 · 가입 화면의 분할 지면. 왼쪽 전면 사진, 오른쪽 폼.
 * 이 브랜드는 사진이 무게를 지므로 인증 화면에서도 사진을 버리지 않는다. 모바일에서는 짧은 배너로 접힌다.
 */
export function AuthShell({ title, lede, children }: { title: string; lede?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <div className="relative h-40 w-full shrink-0 overflow-hidden bg-skeleton lg:h-auto lg:w-1/2 lg:flex-1">
        <Image
          src="/images/gateways/arcteryx.webp"
          alt="큰 배낭을 멘 사람이 아침 안개가 걸린 능선에 서서 골짜기를 내려다보고 있다"
          fill
          sizes="(max-width: 1024px) 100vw, 50vw"
          priority
          className="object-cover"
        />
      </div>

      <div className="flex flex-1 items-center justify-center px-5 py-16 lg:px-12">
        <div className="w-full max-w-[400px]">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-ink">
            <ChevronRight className="rotate-180" />
            <RickyWordmark className="h-[15px] w-auto" />
          </Link>
          <h1 className="mt-8 text-headline font-medium">{title}</h1>
          {lede && <p className="mt-3 text-body text-muted-text">{lede}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}
