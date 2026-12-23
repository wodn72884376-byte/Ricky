import type { ReactNode } from 'react';
import Link from 'next/link';
import { BUSINESS } from '@/lib/business';
import { Container } from '@/components/layout/container';
import { LanguageSwitch } from '@/components/layout/language-switch';
import { RickyWordmark } from '@/components/ui/ricky-logo';
import '../fonts-jp.css';

/**
 * 일본어 페이지 셸 (2026-11-10).
 *
 * 스토어 셸(`(store)/layout.tsx`)을 쓰지 않는다 — 그 헤더의 메뉴·검색·장바구니·로그인은 전부
 * 한국어 판매 화면으로 가는 길이고, 일본 판매는 Qoo10 에서 한다. 여기는 워드마크와 언어 선택뿐이다.
 *
 * 루트 `<html lang="ko">` 는 그대로 두고 이 셸에 `lang="ja"` 를 건다. 루트 레이아웃을 둘로
 * 쪼개면 전 화면의 레이아웃 구조가 바뀌는데, 일본어는 아직 이 한 장뿐이다. 스크린리더와
 * 브라우저 번역은 가장 가까운 `lang` 을 따른다.
 *
 * 서체는 Pretendard JP — 같은 디자인의 일본어판이다. Pretendard 에는 가나가 없고 한자는
 * 한국식 자형이라 그대로 두면 한 줄에 서체가 섞인다 (`scripts/sync-fonts.mjs`).
 */
const JA_FONT = '"Pretendard JP Variable", "Pretendard Variable", ui-sans-serif, system-ui, sans-serif';

export default function JapaneseLayout({ children }: { children: ReactNode }) {
  return (
    // 한국어용 `word-break: keep-all`(globals.css)을 풀어 준다 — 띄어쓰기가 없는 일본어는 그대로 두면
    // 구두점에서만 줄이 바뀐다. 금칙(행두에 。、 가 오지 않게)은 `line-break: strict` 가 맡는다.
    <div
      lang="ja"
      className="flex flex-1 flex-col [line-break:strict] [word-break:normal] [&_*]:[word-break:normal]"
      style={{ fontFamily: JA_FONT }}
    >
      <header className="border-b border-outline">
        <Container className="flex h-16 items-center justify-between gap-4 lg:h-20">
          <Link href="/ja" className="flex min-h-11 items-center text-ink">
            <RickyWordmark className="h-[18px] w-auto" />
          </Link>
          <LanguageSwitch current="ja" />
        </Container>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-24 border-t border-outline">
        <Container className="pb-16 pt-10">
          {/*
            「特定商取引法に基づく表記」라고 쓰지 않는다 — 그 표기는 이 사이트에서 직접 팔 때의 의무이고,
            필수 항목인 전화번호·이메일이 아직 정해지지 않았다(BUSINESS.email/phone = null).
            일본 주문은 Qoo10 에서 받으므로 그 표기는 Qoo10 상점 쪽에 둔다.
          */}
          <h2 className="text-label font-semibold text-ink">運営者情報</h2>
          <dl className="mt-3 grid max-w-[var(--measure-prose)] grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-meta leading-relaxed text-muted-text">
            <dt>販売者</dt>
            <dd>{BUSINESS.name}</dd>
            <dt>運営責任者</dt>
            <dd>{BUSINESS.ownerEn}</dd>
            <dt>所在地</dt>
            <dd>{BUSINESS.address}</dd>
            <dt>事業者番号</dt>
            <dd>
              カナダ歳入庁（CRA）BN {BUSINESS.businessNumber} · アルバータ州登録番号 {BUSINESS.albertaRegistration}
            </dd>
          </dl>
          <p className="mt-6 max-w-[var(--measure-prose)] text-meta leading-relaxed text-muted-text">
            RICKYはカナダの店舗で商品を購入し、販売する独立した事業者です。各ブランドの日本正規代理店・輸入元ではなく、ブランドとの提携関係はありません。
          </p>
        </Container>
      </footer>
    </div>
  );
}
