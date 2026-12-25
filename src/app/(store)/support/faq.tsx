'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Disclosure } from '@/components/store/disclosure';
import { CUSTOMS_ESTIMATE_NOTICE } from '@/lib/customs';
import { CANCEL_TOO_LATE } from '@/lib/order-cancel';
import { DEFECT_WINDOW, EXCHANGE_AS_REORDER } from '@/lib/returns-policy';

/**
 * 자주 묻는 질문. 카테고리 단위 아코디언이다.
 *
 * 정책의 원본은 각 정책 페이지이고 여기는 요약이다 —
 * 같은 내용을 두 곳에 적으면 반드시 어긋난다. 그래서 각 항목은 원본으로 링크한다.
 */

function A({ children }: { children: ReactNode }) {
  return <p className="text-util leading-relaxed text-ink">{children}</p>;
}

function More({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="mt-3 inline-flex min-h-11 items-center text-meta text-muted-text underline underline-offset-4 hover:text-ink"
    >
      {label}
    </Link>
  );
}

const SECTIONS: { title: string; body: ReactNode }[] = [
  {
    title: '회원가입 안내',
    body: (
      <div className="flex flex-col gap-4">
        <A>
          주문 및 1:1 문의 이용을 위해 로그인이 필요합니다. 사용 중인 구글·네이버·카카오 계정으로
          가입과 로그인을 한 번에 진행하실 수 있습니다.
        </A>
        <A>
          별도의 비밀번호를 설정하지 않으며, 고객님의 비밀번호를 저장하지 않습니다.
        </A>
        <A>
          가입하시면 주문 내역과 1:1 문의 이력을 한곳에서 편리하게 확인하실 수 있습니다.
        </A>
        <More href="/login" label="로그인·가입하기" />
      </div>
    ),
  },
  {
    title: '주문 안내',
    body: (
      <div className="flex flex-col gap-4">
        <A>주문은 아래 순서로 진행됩니다.</A>
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-util leading-relaxed text-ink">
          <li>로그인 — 구글·네이버·카카오 계정 선택</li>
          <li>상품 상세에서 색상·사이즈 선택</li>
          <li>배송지와 개인통관고유부호 입력</li>
          <li>카드 결제 또는 네이버페이 결제</li>
          <li>주문번호 확인 — 주문 내역에서 진행 현황 조회</li>
        </ol>
        <A>
          모든 상품은 결제 확인 후 캐나다 현지 공식 스토어에서 직접 구매해 발송합니다.
        </A>
        <A>
          현지 재고가 최근에 확인되지 않은 상품은 &lsquo;재고를 확인하고 있습니다&rsquo;로 표시하며 결제를 열지 않습니다.
          재고가 확인되지 않은 상태에서 주문을 받지 않기 위해서입니다.
        </A>
        <More href="/account/orders" label="주문 내역 보기" />
      </div>
    ),
  },
  {
    title: '결제 안내',
    body: (
      <div className="flex flex-col gap-4">
        <A>
          국내외 신용·체크카드로 결제하실 수 있습니다. 결제는 Stripe가 처리하고, RICKY는 카드번호를 저장하지 않습니다.
        </A>
        <A>
          결제 금액은 원화 하나입니다. 상품 금액과 국제 배송비만 나뉘고, 그 밖의 수수료를 따로 붙이지 않습니다. 한국
          관세와 부가세는 이 금액에 들어 있지 않습니다.
        </A>
        <A>
          해외 결제 승인 절차로 인해 카드사에서 확인 연락이 올 수 있습니다. 승인이 거절된 경우 카드사에 해외 승인 차단
          여부를 확인해 보시기 바랍니다.
        </A>
      </div>
    ),
  },
  {
    title: '배송 안내',
    body: (
      <div className="flex flex-col gap-4">
        <A>
          캘거리 현지에서 주 3회 정기 출고를 진행합니다. 출고 후 한국 자택까지 영업일 기준 7~14일이 소요되며,
          통관 상황과 항공 스케줄에 따라 다소 지연될 수 있습니다.
        </A>
        <A>
          국제 배송비는 상품의 실무게와 부피무게 중 큰 값을 기준으로 상품별로 산정됩니다.
        </A>
        <More href="/policy/shipping" label="배송 안내 자세히 보기" />
      </div>
    ),
  },
  {
    title: '관세·통관 안내',
    body: (
      <div className="flex flex-col gap-4">
        <A>
          미화 150달러 이하 주문은 목록통관 대상으로 관세와 부가세가 면제됩니다. 150달러를 초과하면 초과분이 아닌
          전체 금액에 세액이 부과되며, 통관 시 수취인께서 별도로 납부하셔야 합니다. 결제 전 단계에서 예상 세액을 미리
          안내해 드립니다.
        </A>
        <A>{CUSTOMS_ESTIMATE_NOTICE}</A>
        <A>
          개인통관고유부호는 수취인 본인 명의여야 합니다. 이름과 연락처도 발급 정보와 같아야 통관이 진행됩니다.
        </A>
        <More href="/guide/customs#pccc" label="개인통관고유부호 안내" />
      </div>
    ),
  },
  {
    title: '주문 취소·변경 안내',
    body: (
      <div className="flex flex-col gap-4">
        <A>
          주문 상세 화면에서 직접 취소하실 수 있습니다. 저희가 현지에서 상품을 구매하기 전이면 바로 취소되어 전액 환불되고, 구매한 뒤 특송사에
          넘기기 전이면 취소 요청을 확인한 뒤 전액 환불해 드립니다.
        </A>
        <A>{CANCEL_TOO_LATE}</A>
        <A>
          접수된 주문의 주소, 연락처, 통관부호, 옵션은 고칠 수 없습니다. 바꾸시려면 취소하신 뒤 다시 주문해 주시기
          바랍니다. 출고된 뒤에 통관부호가 틀린 것을 알게 되셨다면 1:1 문의로 바로 알려 주시기 바랍니다.
        </A>
        <A>네이버 스마트스토어에서 결제하신 주문은 네이버 주문 내역에서 취소를 신청해 주시기 바랍니다.</A>
        <More href="/policy/returns#cancel" label="취소 기준 보기" />
      </div>
    ),
  },
  {
    title: '교환·반품 안내',
    body: (
      <div className="flex flex-col gap-4">
        <A>
          상품 수령일로부터 7일 이내에 신청하실 수 있습니다. 단순 변심과 사이즈·색상 교환은 왕복 국제 배송비를 고객님이
          실비로 부담하십니다.
        </A>
        <A>{EXCHANGE_AS_REORDER}</A>
        <A>{DEFECT_WINDOW}</A>
        <A>상품을 반송하시기 전에 1:1 문의를 먼저 접수해 주시기 바랍니다. 주문 내역을 확인한 뒤 반송 절차를 안내해 드립니다.</A>
        <More href="/policy/returns" label="교환·반품 안내 자세히 보기" />
      </div>
    ),
  },
  {
    title: '환불 안내',
    body: (
      <div className="flex flex-col gap-4">
        <A>
          반송하신 상품을 확인한 날로부터 3영업일 이내에 환불합니다. 카드 결제는 승인 취소로 처리되고, 카드사 사정에
          따라 명세서 반영까지 3~5영업일이 더 걸릴 수 있습니다.
        </A>
        <A>현지 재고가 없어 구매하지 못한 경우에는 저희가 주문을 취소하고 전액 환불해 드립니다.</A>
        <More href="/policy/returns#refund" label="환불 조건 보기" />
      </div>
    ),
  },
  {
    title: '검수와 정품',
    body: (
      <div className="flex flex-col gap-4">
        <A>
          모든 상품은 캐나다 공식 온라인 및 오프라인 스토어에서 구매합니다. 출고 전에 실물 택, 시리얼, 사이즈 라벨, 봉제를 촬영해 남기고,
          구매 인보이스를 함께 보내드립니다.
        </A>
        <A>검수 사진은 별도 보정이나 워터마크 없이 실물 그대로 촬영해 기록합니다.</A>
        <More href="/guide/inspection" label="검수 방식 보기" />
      </div>
    ),
  },
];

export function SupportFaq() {
  return (
    <div className="mt-6 border-t border-outline">
      {SECTIONS.map((section) => (
        <Disclosure key={section.title} title={section.title}>
          {section.body}
        </Disclosure>
      ))}
    </div>
  );
}
