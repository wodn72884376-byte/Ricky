import {
  DocList,
  DocNote,
  DocSection,
  DocShell,
  P,
  RelatedDocs,
} from '@/components/store/prose-page';
import { CANCEL_TOO_LATE } from '@/lib/order-cancel';
import { DEFECT_AFTER_WINDOW, DEFECT_WINDOW, EXCHANGE_AS_REORDER } from '@/lib/returns-policy';

export const metadata = {
  title: '교환·반품 안내',
  description: '수령일로부터 7일 이내에 교환과 반품을 신청하실 수 있습니다. 조건과 절차를 정리했습니다.',
};

export default function ReturnsPolicyPage() {
  return (
    <DocShell
      eyebrow="RETURNS"
      title="교환·반품 안내"
      lede="해외 배송 상품도 투명한 기준에 따라 교환과 반품을 지원합니다. 신청 조건과 비용을 사전에 정확히 안내해 드립니다."
    >
      <DocSection id="window" title="언제까지 신청할 수 있나요">
        <DocList
          items={[
            <>
              <strong className="font-semibold">수령일로부터 7일 이내</strong>에 신청하실 수 있습니다. 단순 변심 반품과 사이즈·색상 교환
              모두 같은 기준입니다.
            </>,
            DEFECT_WINDOW,
            '교환·반품 신청은 먼저 고객센터 1:1 문의를 통해 접수해 주시기 바랍니다. 주문 내역을 확인한 뒤 반송 절차를 안내해 드립니다.',
          ]}
        />
        <DocNote>{DEFECT_AFTER_WINDOW}</DocNote>
        <DocNote>
          사전 접수 없이 상품을 먼저 발송하시면 주문 확인이 어려워 처리가 지연될 수 있습니다. 반드시 반송 안내를 받으신 뒤 발송해 주시기 바랍니다.
        </DocNote>
      </DocSection>

      <DocSection id="exchange" title="교환은 어떻게 진행되나요">
        <P>{EXCHANGE_AS_REORDER}</P>
        <DocList
          items={[
            '1:1 문의로 접수하신 뒤 안내에 따라 상품을 반송해 주시면, 확인한 날로부터 3영업일 이내에 환불합니다.',
            '원하시는 사이즈나 색상은 환불을 기다리지 않고 바로 새로 주문하실 수 있습니다. 새 주문은 먼저 결제하시고, 반품하신 상품의 환불은 따로 진행됩니다.',
            '새 주문에는 주문하시는 시점의 가격, 배송비, 재고, 예상 관세가 적용됩니다.',
          ]}
        />
        <DocNote>상품 하자나 오배송은 새로 주문하실 필요가 없습니다. 확인한 뒤 교환 또는 환불로 처리해 드립니다.</DocNote>
      </DocSection>

      <DocSection id="cost" title="비용은 누가 부담하나요">
        <P>교환·반품 배송비는 귀책 사유에 따라 부담 주체가 달라집니다.</P>
        <DocList
          items={[
            <>
              <strong className="font-semibold">RICKY 부담</strong> — 상품 하자, 오배송, 설명과 다른 상품, 배송 중 파손·분실.
              왕복 배송비를 저희가 부담하고, 교환품은 다음 출고 편에 바로 보내드립니다. 같은 상품을 구할 수 없으면 전액 환불해 드립니다.
            </>,
            <>
              <strong className="font-semibold">고객 부담</strong> — 단순 변심, 사이즈·색상 교환, 주소나 개인통관고유부호 오기로
              인한 반송.
            </>,
          ]}
        />
        <P>
          단순 변심이나 사이즈·색상 교환으로 반품하실 때 발생하는 비용은 초기 국제 배송비와 반송 국제 배송비 실비입니다. 상품과 무게에
          따라 달라지므로 접수 시 정확한 금액을 안내해 드리며, 최초 결제하신 배송비는 환불되지 않습니다.
        </P>
      </DocSection>

      <DocSection id="denied" title="교환·반품이 어려운 경우">
        <DocList
          items={[
            '착용하셨거나 사용 흔적이 있는 경우',
            '택, 라벨, 보증서, 부속품이 없거나 훼손된 경우',
            '향수·담배·반려동물 냄새가 배거나 오염된 경우',
            '고객님의 사용이나 보관 부주의로 상품 가치가 떨어진 경우',
            '단순 변심이나 사이즈·색상 교환을 수령일로부터 7일이 지난 뒤 신청하신 경우',
            '주문하실 때 개별 주문 제작으로 안내드린 상품',
          ]}
        />
        <P>
          모니터 설정에 따른 색상 차이, 도난 방지 태그 자국, 브랜드가 의도한 워싱·마감 편차는 하자로 보지 않습니다.
          다만 판단이 모호한 경우에는 출고 전 촬영한 검수 사진을 함께 확인한 뒤 안내해 드립니다.
        </P>
        <DocNote>
          상품 브랜드 박스는 상품의 일부입니다. 박스가 없거나 테이프 부착 등으로 훼손된 경우 반품이 어렵습니다.
          별도의 택배 상자에 이중 포장하여 발송해 주시기 바랍니다.
        </DocNote>
      </DocSection>

      <DocSection id="refund" title="환불은 언제 되나요">
        <DocList
          items={[
            '반송하신 상품을 확인한 날로부터 3영업일 이내에 환불합니다.',
            '카드로 결제하셨다면 승인 취소로 처리됩니다. 카드사 사정에 따라 명세서 반영까지 3~5영업일이 더 걸릴 수 있습니다.',
            '결제일과 취소일이 결제 마감을 사이에 두고 있으면 한 번 청구된 뒤 다음 달에 환급될 수 있습니다.',
            '부분 반품이면 남은 금액과 배송비를 다시 계산해서 알려드립니다.',
          ]}
        />
        <P>
          통관할 때 이미 관세와 부가세를 납부하셨다면, 반품 시 관세청에 환급을 신청하실 수 있습니다. 저희가 수출 신고
          자료를 준비해서 보내드립니다. 이 환급은 관세청이 처리하는 절차라 RICKY가 직접 돌려드리는 금액은 아닙니다.
        </P>
      </DocSection>

      <DocSection id="cancel" title="주문 취소">
        <P>카드로 결제하신 주문은 주문 상세 화면에서 직접 취소하실 수 있습니다. 배송 단계에 따라 처리가 다릅니다.</P>
        <DocList
          items={[
            <>
              <strong className="font-semibold">현지 구매 전</strong> — 「주문 취소」를 누르시면 바로 취소되고 전액 환불됩니다.
            </>,
            <>
              <strong className="font-semibold">현지 구매 후, 특송사 인계 전</strong> — 「취소 요청」을 남겨 주시면 확인한 뒤 전액
              환불해 드립니다.
            </>,
            <>
              <strong className="font-semibold">특송사 인계 후</strong> — {CANCEL_TOO_LATE}
            </>,
          ]}
        />
        <P>
          접수된 주문의 받는 분 정보와 옵션은 고칠 수 없습니다. 바꾸시려면 취소하신 뒤 다시 주문해 주시기 바랍니다. 출고된
          뒤에 개인통관고유부호가 틀린 것을 알게 되셨다면 1:1 문의로 바로 알려 주시기 바랍니다.
        </P>
        <P>네이버 스마트스토어에서 결제하신 주문은 네이버 주문 내역에서 취소를 신청해 주시기 바랍니다.</P>
        <P>
          현지 공식 스토어 재고 소진으로 구매가 어려운 경우에는 저희가 주문을 취소하고 전액 환불해 드립니다. 이 경우
          고객님께서 부담하시는 비용은 없습니다.
        </P>
      </DocSection>

      <RelatedDocs
        links={[
          { label: '배송 안내', href: '/policy/shipping' },
          { label: '관세 안내', href: '/guide/customs' },
          { label: '고객센터', href: '/support' },
        ]}
      />
    </DocShell>
  );
}
