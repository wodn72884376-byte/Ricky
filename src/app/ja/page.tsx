import type { Metadata } from 'next';
import Image from 'next/image';
import { Container } from '@/components/layout/container';
import { ButtonLink } from '@/components/ui/button';
import { BRAND_LOGOS } from '@/lib/brand-logos';
import { QOO10_SHOP_URL } from '@/lib/qoo10';

/**
 * 일본어 소개 페이지 (2026-11-10 운영자 요청 — Qoo10 Japan 입점 심사 중에 미리 만든다).
 *
 * 하는 일은 하나다: RICKY 가 누구이고, 일본에서는 어디서 사는지 알려 준다.
 * 상품 목록·가격·재고는 두지 않는다 — 일본 주문은 Qoo10 에서 받고, 같은 정보를 두 곳에서
 * 관리하면 반드시 어긋난다. 원화 가격·한국 관세 안내도 일본 고객에게는 틀린 정보라 넣지 않는다.
 *
 * 일본 배송 기간·송료·관세는 아직 정해지지 않아 숫자로 쓰지 않았다 (DESIGN.md §12-8).
 *
 * **상점이 열리기 전에는 검색에 올리지 않는다** — "준비 중" 페이지가 RICKY 의 첫 일본어 검색
 * 결과가 되지 않게. `QOO10_SHOP_URL` 이 생기면 index 로 바뀌고, 그때 sitemap 에도 넣는다.
 */
export const metadata: Metadata = {
  title: 'カナダ・カルガリーのセレクトショップ',
  description:
    'RICKYはカナダ・アルバータ州カルガリーの公式店舗でアークテリクス、カナダグース、ルルレモンなどを買い付け、出荷前に一点ずつ検品してお届けします。',
  openGraph: { locale: 'ja_JP', url: '/ja' },
  alternates: { languages: { ko: '/', ja: '/ja' } },
  robots: { index: QOO10_SHOP_URL !== null, follow: true },
};

const PROMISES = [
  {
    title: '公式店舗で買い付け',
    body: '商品はすべて、カナダ・カルガリーにある各ブランドの公式店舗で購入しています。',
  },
  {
    title: '出荷前の検品',
    body: 'お届けする前に、タグ・サイズラベル・縫製を一点ずつ確認し、写真で記録します。',
  },
  {
    title: '在庫の確認',
    body: 'カナダの公式オンラインストアの在庫を、定期的に自動で確認しています。',
  },
];

export default function JapaneseHomePage() {
  return (
    <>
      <Container as="section" className="pb-16 pt-14 lg:pb-24 lg:pt-24">
        <p className="text-label font-semibold text-ink">Calgary, Alberta, Canada</p>
        <h1 className="mt-4 max-w-[18em] text-headline font-medium text-ink [text-wrap:balance]">
          カナダの公式店舗から、直接お届けします。
        </h1>
        <p className="mt-6 max-w-[var(--measure-prose)] text-body leading-[1.8] text-ink">
          RICKY（SMILE RICKY）は、カナダ・アルバータ州カルガリーを拠点とするセレクトショップです。アークテリクス、カナダグース、ルルレモンなどを現地の公式店舗で買い付け、検品してからお届けします。
        </p>

        <div className="mt-10 max-w-[var(--measure-prose)] border-t border-outline pt-6">
          {QOO10_SHOP_URL ? (
            <>
              <p className="text-body text-ink">日本のお客様のご注文は、Qoo10ショップで承っています。</p>
              <ButtonLink href={QOO10_SHOP_URL} target="_blank" rel="noopener noreferrer" chevron className="mt-5">
                Qoo10ショップを見る
              </ButtonLink>
            </>
          ) : (
            <>
              <p className="text-body font-semibold text-ink">Qoo10ショップ 準備中</p>
              <p className="mt-2 text-label leading-relaxed text-muted-text">
                日本のお客様のご注文は、Qoo10ショップで承る予定です。現在、出店の準備を進めています。
              </p>
            </>
          )}
        </div>
      </Container>

      <section aria-labelledby="ja-brands" className="border-y border-outline py-10">
        <Container>
          <h2 id="ja-brands" className="text-label font-semibold text-ink">
            取り扱いブランド
          </h2>
          <ul className="mt-6 flex flex-wrap items-center gap-x-12 gap-y-6 md:gap-x-16">
            {BRAND_LOGOS.map((logo) => (
              <li key={logo.slug} className="flex h-[var(--size-tap-min)] items-center">
                <Image
                  src={logo.src}
                  alt={logo.name}
                  width={logo.width}
                  height={logo.height}
                  unoptimized
                  style={{ '--logo-h': `${logo.h}px` } as React.CSSProperties}
                  className="h-[calc(var(--logo-h)*0.8)] w-auto opacity-80 md:h-[var(--logo-h)]"
                />
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <Container as="section" className="pt-16 lg:pt-24">
        <h2 className="text-editorial font-medium text-ink">RICKYについて</h2>
        <ul className="mt-8 grid gap-10 md:grid-cols-3 md:gap-8">
          {PROMISES.map((p) => (
            <li key={p.title} className="border-t border-outline pt-5">
              <h3 className="text-body font-semibold text-ink">{p.title}</h3>
              <p className="mt-3 text-label leading-[1.8] text-ink">{p.body}</p>
            </li>
          ))}
        </ul>
      </Container>
    </>
  );
}
