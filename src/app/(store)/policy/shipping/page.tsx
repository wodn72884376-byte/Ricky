import {
  DocList,
  DocNote,
  DocSection,
  DocShell,
  DocTable,
  P,
  RelatedDocs,
} from '@/components/store/prose-page';
import { CUSTOMS_ESTIMATE_NOTICE } from '@/lib/customs';
import { formatKrw } from '@/lib/money';
import { DEFAULT_SHIPPING_CONFIG, quoteShipping } from '@/lib/shipping';

export const metadata = {
  title: '배송 안내',
  description:
    '캘거리에서 주 3회 출고합니다. 운임은 실무게와 부피무게 중 무거운 값으로 계산합니다.',
};

const { volumetricDivisor, oversizeMaxSideMm, oversizeFeeKrw } = DEFAULT_SHIPPING_CONFIG;

/**
 * 요금표를 문서에 손으로 적지 않는다 — `quoteShipping()`으로 생성한다.
 * 요율을 바꾸면 계산과 안내가 같이 움직여야 하고, 둘이 어긋나면 그건 고지 위반이다.
 */
const STEPS = Array.from({ length: 20 }, (_, i) => (i + 1) * 500);

function rateRows(steps: number[]) {
  return steps.map((g) => {
    const from = ((g - 500) / 1000).toFixed(2);
    const to = (g / 1000).toFixed(2);
    return [`${from} – ${to} kg`, formatKrw(quoteShipping(g).shippingKrw)];
  });
}

export default function ShippingPolicyPage() {
  return (
    <DocShell
      eyebrow="SHIPPING"
      title="배송 안내"
      lede="캘거리 현지에서 주 3회 정기 출고를 진행합니다. 출고 후 한국 자택까지 영업일 기준 7~14일이 소요됩니다."
    >
      <DocSection id="schedule" title="출고와 소요 기간">
        <DocList
          items={[
            <>
              <strong className="font-semibold">주 3회 정기 출고</strong> — 구매 및 검수가 완료된 순서대로 다음 출고 편에 발송합니다.
            </>,
            <>
              <strong className="font-semibold">현지 구매 및 검수</strong> — 모든 상품은 결제 확인 후 캐나다 현지 공식 스토어에서
              직접 구매해 출고하며, 구매 및 검수에 영업일 기준 1~3일이 소요됩니다.
            </>,
            '캘거리 출고 후 인천 도착·통관·국내 배송까지 영업일 기준 7~14일이 소요됩니다.',
            '통관 상황이나 항공 스케줄에 따라 지연될 수 있으며, 변동이 생기면 개별적으로 안내해 드립니다.',
          ]}
        />
        <DocNote>
          영업일은 캐나다와 한국의 공휴일을 모두 제외한 기준입니다. 캐나다 현지 공휴일에는 한국이 평일이더라도
          출고가 진행되지 않을 수 있습니다.
        </DocNote>
      </DocSection>

      <DocSection id="weight" title="무게는 어떻게 계산되나요">
        <P>
          국제 항공 운송은 실제 무게뿐만 아니라 박스가 차지하는 부피도 함께 고려해 운임을 산정합니다. 따라서 운임은{' '}
          <strong className="font-semibold">실무게와 부피무게 중 무거운 값</strong>을 기준으로 계산되며, 이는 국제 항공
          화물의 공통 기준입니다.
        </P>
        <DocDefsInline />
        <P>
          예를 들어 다운 재킷은 가볍지만 부피가 큽니다. 실무게가 800g이어도 60×40×30cm로 포장되면 부피무게는 12kg이
          되고, 운임은 12kg 기준으로 나옵니다. 반대로 지갑처럼 작고 무거운 물건은 실무게로 계산됩니다.
        </P>
        <DocNote>
          그래서 RICKY는 상품마다 무게와 치수를 재서 배송비를 미리 정해 둡니다. 결제 단계에서 값이 바뀌지 않도록
          상품 페이지에 그대로 적어 둡니다.
        </DocNote>
      </DocSection>

      <DocSection id="rates" title="배송 요금표">
        <P>
          <strong className="font-semibold">배송비는 상품마다 정해져 있습니다.</strong> 상품 페이지의 가격 아래에 표시된
          금액이 해당 상품 1개 기준의 배송비입니다. 여러 상품을 주문하시면 각 상품의 배송비가 합산됩니다.
        </P>
        <P>
          아래는 배송비 산정 기준표입니다. 무게는 500g 단위로 올림하여 적용하며, 예를 들어 1.2kg은 1.5kg 구간 요금이
          적용됩니다.
        </P>
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
          <DocTable head={['적용 무게', '배송비']} rows={rateRows(STEPS.slice(0, 10))} />
          <DocTable head={['적용 무게', '배송비']} rows={rateRows(STEPS.slice(10))} />
        </div>
        <DocList
          items={[
            <>
              가장 긴 변이 {oversizeMaxSideMm / 10}cm를 넘으면 대형 화물로 분류돼 {formatKrw(oversizeFeeKrw)}이
              더해집니다.
            </>,
            '10kg을 초과하는 주문의 배송비는 결제 전 별도로 안내해 드립니다.',
          ]}
        />
      </DocSection>

      <DocSection id="customs" title="관세와 부가세">
        <P>
          판매가에는 한국 관세와 부가세가 포함되어 있지 않습니다. 미화 150달러를 초과하는 주문은 통관 시 수취인께서
          별도로 납부하시며, 결제 전 단계에서 예상 세액을 미리 안내해 드립니다.
        </P>
        <P>
          주문 시 개인통관고유부호를 정확히 입력해 주시기 바랍니다. 수취인 본인 명의 번호여야 하며, 이름과 연락처도 발급
          정보와 일치해야 정상적으로 통관이 진행됩니다.
        </P>
        <DocNote>{CUSTOMS_ESTIMATE_NOTICE} 자세한 계산 방식은 관세 안내에 정리해 두었습니다.</DocNote>
      </DocSection>

      <DocSection id="liability" title="파손·분실이 생기면">
        <P>
          국제 배송 중에 발생한 파손이나 분실의 1차 책임은 RICKY가 부담합니다. 고객님께서 배송사에 직접 클레임을
          제기하실 필요가 없으며, 수령 후 24시간 이내에 개봉 영상이나 사진과 함께 알려 주시면 저희가 신속히 처리해
          드립니다.
        </P>
        <P>
          다만 주소나 개인통관고유부호 오기재로 반송·통관 보류가 발생하거나 수취인 부재로 반송된 경우의
          재발송 비용은 고객님 부담으로 진행됩니다.
        </P>
      </DocSection>

      <RelatedDocs
        links={[
          { label: '관세 안내', href: '/guide/customs' },
          { label: '교환·반품 안내', href: '/policy/returns' },
          { label: '주문 내역', href: '/account/orders' },
        ]}
      />
    </DocShell>
  );
}

/** 두 무게의 정의. 표가 아니라 정의이므로 DocDefs를 쓴다. */
function DocDefsInline() {
  return (
    <dl className="flex flex-col">
      <div className="flex flex-col gap-1 border-b border-outline py-4 md:flex-row md:gap-6">
        <dt className="text-product font-semibold text-ink md:w-32 md:shrink-0">실무게</dt>
        <dd className="flex-1 text-product text-ink">포장을 완료한 상품의 실제 무게입니다.</dd>
      </div>
      <div className="flex flex-col gap-1 border-b border-outline py-4 md:flex-row md:gap-6">
        <dt className="text-product font-semibold text-ink md:w-32 md:shrink-0">부피무게</dt>
        <dd className="flex-1 text-product text-ink">
          <span className="tabular-nums">가로 × 세로 × 높이 (cm) ÷ {volumetricDivisor.toLocaleString('ko-KR')}</span>
          으로 계산한 값입니다.
        </dd>
      </div>
    </dl>
  );
}
