import { DocList, DocNote, DocSection, DocShell, P, RelatedDocs } from '@/components/store/prose-page';

export const metadata = {
  title: 'RICKY 소개',
  description: '캐나다 알버타주 캘거리에서 직접 사서 한국으로 보냅니다.',
};

export default function AboutPage() {
  return (
    <DocShell
      eyebrow="ABOUT"
      title="RICKY 소개"
      lede="한국에 없는 것을, 캘거리에서 직접 사서 보냅니다."
    >
      <DocSection id="what" title="RICKY는 어떤 곳인가요">
        <P>
          RICKY는 캐나다 알버타주 캘거리를 거점으로 아크테릭스, 룰루레몬, 코치 등 프리미엄 브랜드를 한국 고객에게
          선보이는 셀렉트 리테일입니다.
        </P>
        <P>
          가장 큰 차이는 <strong className="font-semibold">직접 구매하여 판매한다</strong>는 점입니다. 수수료를 받는
          방식이 아니라, 저희 자본으로 상품을 직접 구매해 책임지고 판매합니다. 따라서 결제 내역에 원가와 수수료가
          분리되지 않고 통합된 원화 가격 하나로 안내되며, 국제 배송 중 발생하는 파손·분실에 대한 1차 책임도 저희가
          부담합니다.
        </P>
      </DocSection>

      <DocSection id="why-calgary" title="왜 캘거리인가요">
        <P>
          캐나다의 소비세는 연방세(GST) 5%와 주 소비세(PST)로 나뉩니다.{' '}
          <strong className="font-semibold">알버타주는 주 소비세(PST)가 없어</strong> 연방세(GST) 5%만 적용됩니다.
        </P>
        <P>
          12%(브리티시컬럼비아)나 13%(온타리오)의 소비세가 부과되는 다른 주와 비교하면 구매 시점부터 7~8%p의 가격
          이점이 있으며, 이 혜택이 판매가에 그대로 반영됩니다.
        </P>
        <P>
          모든 상품은 캐나다 공식 온라인 및 오프라인 스토어에서 직접 구매하며, 캘거리에서 밴쿠버를 거쳐 인천으로 이어지는 항공
          화물로 안전하게 발송합니다.
        </P>
      </DocSection>

      <DocSection id="promise" title="네 가지 약속">
        <DocList
          items={[
            <>
              <strong className="font-semibold">100% 정품.</strong> 모든 상품은 캐나다 공식 온라인 및 오프라인 스토어에서 직접
              구매하며, 구매 인보이스를 함께 동봉해 드립니다.
            </>,
            <>
              <strong className="font-semibold">실물 검수 사진.</strong> 출고 전 실물 택, 시리얼, 사이즈 라벨, 봉제 상태를
              보정이나 워터마크 없이 있는 그대로 촬영해 기록합니다.
            </>,
            <>
              <strong className="font-semibold">주 3회 정기 출고.</strong> 캘거리 출고 후 한국 자택까지 영업일 기준
              7~14일이 소요됩니다.
            </>,
            <>
              <strong className="font-semibold">교환·반품 지원.</strong> 해외 배송 상품도 투명한 기준에 따라 교환과 반품을
              지원하며, 신청 조건과 비용을 사전에 정확히 안내합니다.
            </>,
          ]}
        />
      </DocSection>

      <DocSection id="not" title="RICKY의 운영 원칙">
        <DocList
          items={[
            '상시 할인 배너나 과장된 최저가 문구로 구매를 유도하지 않습니다.',
            '카운트다운 타이머나 마감 임박 문구로 조급하게 만들지 않습니다.',
            '통관 비용을 사후에 알리지 않고, 결제 전 예상 세액을 미리 안내합니다.',
            '현지 재고가 확인되지 않은 상품은 주문을 받지 않습니다.',
          ]}
        />
        <P>
          과장된 홍보 대신 정확한 상품 정보와 실물 사진으로 신뢰를 드리는 것이 RICKY의 운영 원칙입니다.
        </P>
      </DocSection>

      <DocSection id="price" title="투명한 단일 가격">
        <P>
          표시된 금액은 최종 원화 판매가입니다. 별도의 수수료를 나누어 청구하지 않습니다. 다만 한국 목록통관
          기준(미화 150달러) 계산 시 국제 배송비는 제외되므로, 배송비만 별도 항목으로 구분해 안내합니다.
        </P>
        <DocNote>
          판매가에 한국 관세와 부가세는 포함되어 있지 않습니다. 미화 150달러를 초과하는 주문은 통관 시 수취인께서
          별도로 납부하시며, 결제 전 단계에서 예상 세액을 미리 안내해 드립니다.
        </DocNote>
      </DocSection>

      <RelatedDocs
        links={[
          { label: '검수와 정품', href: '/guide/inspection' },
          { label: '관세 안내', href: '/guide/customs' },
          { label: '배송 안내', href: '/policy/shipping' },
          { label: '이용약관', href: '/policy/terms' },
        ]}
      />
    </DocShell>
  );
}
