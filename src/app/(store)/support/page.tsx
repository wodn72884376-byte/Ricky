import { CsChatWidget } from '@/components/store/cs-chat-widget';
import { DocDefs, DocNote, DocSection, DocShell, P, RelatedDocs } from '@/components/store/prose-page';
import { getSessionUser } from '@/lib/supabase/auth';
import { parseInquiryCategory } from '@/lib/support/inquiry';
import { InquiryForm } from './inquiry-form';
import { MyInquiries } from './my-inquiries';
import { SupportFaq } from './faq';

export const metadata = {
  title: '고객센터',
  description: '자주 묻는 질문, AI 사이즈·재고 상담, 1:1 문의. 캐나다 캘거리 현지에서 운영합니다.',
};

/**
 * FAQ 는 공개다. **1:1 문의만 회원 전용**이다 (2026-08-29) —
 * 답변을 어디로 보낼지와 이전 문의를 어디에 쌓을지가 계정 없이는 정해지지 않는다.
 *
 * 로그인 벽을 페이지 전체에 세우지 않는 이유: 문의의 대부분은 FAQ 에 답이 있고,
 * 그걸 보려고 로그인을 요구하면 답을 찾아온 사람을 돌려보내는 셈이다.
 */
export default async function SupportPage({ searchParams }: PageProps<'/support'>) {
  const [user, sp] = await Promise.all([getSessionUser(), searchParams]);
  const defaultCategory = parseInquiryCategory(sp.category);
  const defaultOrderNo =
    typeof sp.orderNo === 'string' ? sp.orderNo.trim().slice(0, 40) : '';

  return (
    <DocShell
      eyebrow="HELP"
      title="고객센터"
      lede="캐나다 캘거리 현지에서 직접 운영하고 있습니다. 캐나다와 한국의 시차로 인해 1:1 문의 답변이 다음 날 오전에 도착할 수 있습니다."
    >
      <DocSection id="hours" title="운영 안내">
        <DocDefs
          items={[
            { term: '상담 시간', desc: '평일 10:00 – 15:00 (한국 시간)' },
            { term: '휴무', desc: '주말과 캐나다·한국 공휴일' },
            { term: '답변', desc: '접수 후 1영업일 이내' },
            { term: '출고', desc: '주 3회 — 캘거리 출고 후 영업일 기준 7~14일' },
          ]}
        />
        <DocNote>
          캐나다와 한국의 공휴일이 서로 다르므로, 한국이 평일이더라도 캐나다 현지 공휴일에는 상담 및 출고가 진행되지 않을 수 있습니다.
        </DocNote>
      </DocSection>

      <DocSection id="ai-counsel" title="AI 사이즈·재고 상담">
        <P>
          운영 시간 외에도 상품별 사이즈 추천, 현지 실시간 재고, 관세·배송, 교환·반품 기준을 바로 확인하실 수 있습니다.
        </P>
        <CsChatWidget mode="inline" />
      </DocSection>

      <DocSection id="faq" title="자주 묻는 질문">
        <P>자주 묻는 질문을 먼저 확인하시면 대부분의 궁금한 내용을 빠르게 찾으실 수 있습니다.</P>
        <SupportFaq />
      </DocSection>

      <DocSection id="inquiry" title="1:1 문의">
        <P>
          원하시는 답변을 찾지 못하셨다면 아래 양식으로 문의를 남겨 주시기 바랍니다. 주문 관련 문의는 주문번호를 함께
          입력해 주시면 보다 빠르게 확인해 드립니다.
        </P>
        {/*
          지난 문의를 폼보다 먼저 둔다. 답변이 이미 와 있는데 새 문의를 또 남기는 일을
          줄이는 것이 이 자리의 목적이다 — 로그인한 사람에게만, 있을 때만 보인다.
        */}
        {user && <MyInquiries />}
        <InquiryForm
          signedIn={user !== null}
          defaultEmail={user?.email ?? ''}
          defaultCategory={defaultCategory}
          defaultOrderNo={defaultOrderNo}
        />
      </DocSection>

      <RelatedDocs
        links={[
          { label: '주문 내역', href: '/account/orders' },
          { label: '배송 안내', href: '/policy/shipping' },
          { label: '교환·반품 안내', href: '/policy/returns' },
          { label: '관세 안내', href: '/guide/customs' },
        ]}
      />
    </DocShell>
  );
}
