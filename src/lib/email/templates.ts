/**
 * 메일 본문 — 회원가입 환영 · 결제 완료 인보이스 · 환불 · 취소 요청 결과 · 배송 시작 · 배송 완료 (2026-12-20 운영자 요청).
 *
 * 목소리는 고객 화면과 같다: `~합니다` 종결(preferences #20), 금지어 없음(§10),
 * 추정치는 `예상`·`약` (§12-8). 가격은 통합 단일가 + 배송비만 — 원가·수수료·환율을 싣지 않는다
 * (CLAUDE.md 규칙 1). 개인통관고유부호는 마스킹해서만 싣는다(규칙 4).
 *
 * 순수 함수다. 보내는 일은 `send.ts` 가 한다.
 */
import { BUSINESS } from '@/lib/business';
import { CUSTOMS_ESTIMATE_NOTICE, maskPccc } from '@/lib/customs';
import { formatKoDate } from '@/lib/date';
import { formatKrw } from '@/lib/money';
import { CANCEL_DECLINED } from '@/lib/order-cancel';
import { DEFECT_WINDOW } from '@/lib/returns-policy';
import { FONT, INK, MUTED, OUTLINE, RULE, ctaButton, emailImage, esc, layout } from './layout';

export type EmailContent = { subject: string; html: string; text: string };

const LEGAL = [
  `${BUSINESS.name} (${BUSINESS.nameKo}) · 대표 ${BUSINESS.owner}`,
  BUSINESS.address,
  `CRA 사업자번호 ${BUSINESS.businessNumber} · 캘거리시 사업자 면허 ${BUSINESS.cityLicence}`,
  '이 메일은 발신 전용입니다. 문의 사항은 웹사이트 1:1 문의를 이용해 주시기 바랍니다.',
]
  .map(esc)
  .join('<br>');

function legalText(): string {
  return [
    `${BUSINESS.name} (${BUSINESS.nameKo}) · 대표 ${BUSINESS.owner}`,
    BUSINESS.address,
    `CRA 사업자번호 ${BUSINESS.businessNumber}`,
    'GST/HST 0% (zero-rated export)',
    '이 메일은 발신 전용입니다. 문의 사항은 웹사이트 1:1 문의를 이용해 주시기 바랍니다.',
  ].join('\n');
}

const p = (html: string, style = '') =>
  `<p style="margin:0;font-family:${FONT};font-size:15px;line-height:24px;color:${INK};${style}">${html}</p>`;

/* -------------------------------------------------------------------------- */
/* 회원가입 환영                                                              */
/* -------------------------------------------------------------------------- */

const PROMISES: { title: string; body: string }[] = [
  {
    title: '캐나다 공식 스토어에서 직접 구매합니다',
    body: '현지 파트너나 도매상을 거치지 않습니다. 글로벌 워런티 접수에 필요한 구매 인보이스를 상품과 함께 동봉해 드립니다.',
  },
  {
    title: '출고 전 실물을 검수하고 기록합니다',
    body: '택, 시리얼 넘버, 봉제 상태를 보정 없이 사진으로 남깁니다.',
  },
  {
    title: '주 3회 정기 항공 출고',
    body: '캘거리에서 밴쿠버를 거쳐 인천까지, 출고일 기준 영업일 7~14일 이내에 도착합니다.',
  },
  {
    title: '교환·반품을 지원합니다',
    body: '국제 배송 중 파손·분실은 RICKY가 책임지고 보상합니다.',
  },
];

export function welcomeEmail({ site }: { site: string }): EmailContent {
  const promises = PROMISES.map(
    (x) => `<tr><td style="padding:0 32px 20px 32px;">
      ${p(esc(x.title), 'font-weight:700;')}
      <p style="margin:4px 0 0 0;font-family:${FONT};font-size:14px;line-height:22px;color:${MUTED};">${esc(x.body)}</p>
    </td></tr>`,
  ).join('');

  const body = `
    <tr><td style="padding:48px 32px 12px 32px;">
      <h1 style="margin:0;font-family:${FONT};font-size:28px;line-height:38px;font-weight:700;color:${INK};">RICKY 회원이 되신 것을<br>환영합니다</h1>
    </td></tr>
    <tr><td style="padding:12px 32px 36px 32px;">
      ${p('한국에 없는 것을, 캘거리에서 직접 사서 보냅니다. 아크테릭스·룰루레몬·코치 등 캐나다 현지 프리미엄 브랜드를 투명한 원화 가격으로 만나 보실 수 있습니다.')}
    </td></tr>
    ${RULE}
    <tr><td style="padding:32px 32px 20px 32px;">
      <p style="margin:0;font-family:${FONT};font-size:13px;font-weight:700;color:${INK};">RICKY의 약속</p>
    </td></tr>
    ${promises}
    <tr><td style="padding:16px 32px 48px 32px;">${ctaButton(`${site}/shop`, '상품 둘러보기')}</td></tr>`;

  return {
    subject: 'RICKY 회원이 되신 것을 환영합니다',
    html: layout({ site, preheader: '캘거리에서 직접 사서 보내는 프리미엄 패션, RICKY입니다.', body, legal: LEGAL }),
    text: [
      'RICKY 회원이 되신 것을 환영합니다.',
      '',
      '한국에 없는 것을, 캘거리에서 직접 사서 보냅니다.',
      '',
      ...PROMISES.map((x) => `- ${x.title}: ${x.body}`),
      '',
      `상품 둘러보기: ${site}/shop`,
      '',
      legalText(),
    ].join('\n'),
  };
}

/* -------------------------------------------------------------------------- */
/* 결제 완료 인보이스                                                         */
/* -------------------------------------------------------------------------- */

export type InvoiceInput = {
  site: string;
  orderNo: string;
  /** 결제 시각 (ISO) */
  paidAt: string;
  receiverName: string;
  receiverPhone: string;
  postcode: string;
  address1: string;
  address2: string | null;
  pccc: string;
  items: { name: string; option: string | null; qty: number; unitPriceKrw: number; imagePath: string | null }[];
  subtotalKrw: number;
  shippingKrw: number;
  totalKrw: number;
  /** 예상 관세·부가세(원). 면세 예상이면 0 */
  estimatedTaxKrw: number;
  dutyFree: boolean;
};

function koDateTime(iso: string): string {
  // 고객은 한국에 있다. 서버 시간대와 무관하게 KST 로 적는다.
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** 휴대전화 가운데를 가린다. 메일은 전달될 수 있다 */
export function maskPhone(digits: string): string {
  return digits.length >= 8 ? `${digits.slice(0, 3)}-****-${digits.slice(-4)}` : '****';
}

const amountRow = (label: string, value: string, strong = false) =>
  `<tr>
    <td style="padding:6px 0;font-family:${FONT};font-size:${strong ? 15 : 14}px;line-height:22px;color:${strong ? INK : MUTED};${strong ? 'font-weight:700;' : ''}">${esc(label)}</td>
    <td align="right" style="padding:6px 0;font-family:${FONT};font-size:${strong ? 20 : 14}px;line-height:${strong ? 28 : 22}px;color:${INK};font-weight:700;white-space:nowrap;">${esc(value)}</td>
  </tr>`;

const infoRow = (label: string, value: string) =>
  `<tr>
    <td valign="top" style="padding:5px 16px 5px 0;width:120px;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED};white-space:nowrap;">${esc(label)}</td>
    <td valign="top" style="padding:5px 0;font-family:${FONT};font-size:14px;line-height:20px;color:${INK};">${value}</td>
  </tr>`;

export function invoiceEmail(i: InvoiceInput): EmailContent {
  const items = i.items
    .map(
      (it) => `<tr>
      <td valign="top" width="88" style="padding:0 16px 16px 0;width:88px;">
        ${
          it.imagePath
            ? `<img src="${esc(emailImage(i.site, it.imagePath, 176))}" width="88" height="110" alt="" style="display:block;width:88px;height:110px;object-fit:cover;border:0;">`
            : `<div style="width:88px;height:110px;background:#f5f5f5;"></div>`
        }
      </td>
      <td valign="top" style="padding:0 0 16px 0;font-family:${FONT};">
        <p style="margin:0;font-size:15px;line-height:22px;color:${INK};">${esc(it.name)}</p>
        ${it.option ? `<p style="margin:4px 0 0 0;font-size:13px;line-height:20px;color:${MUTED};">${esc(it.option)} · ${it.qty}개</p>` : ''}
        <p style="margin:8px 0 0 0;font-size:15px;line-height:22px;font-weight:700;color:${INK};">${esc(formatKrw(it.unitPriceKrw * it.qty))}</p>
      </td>
    </tr>`,
    )
    .join('');

  // 국가를 적는다 — 수출 사실이 인보이스에 남는다 (회계 재무 2026-12-20)
  const address = esc(`(${i.postcode}) ${i.address1}${i.address2 ? ` ${i.address2}` : ''}, 대한민국`);
  const taxLine = `${
    i.dutyFree
      ? '미화 150달러 이하로 관세·부가세 면제가 예상됩니다.'
      : `관세·부가세 약 ${formatKrw(i.estimatedTaxKrw)} 예상입니다. 결제 금액에 포함되지 않았으며, 통관 시 수취인이 납부하셔야 합니다.`
  } ${CUSTOMS_ESTIMATE_NOTICE}`;

  const body = `
    <tr><td style="padding:48px 32px 8px 32px;">
      <p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED};">주문 영수증 (Invoice)</p>
      <h1 style="margin:8px 0 0 0;font-family:${FONT};font-size:28px;line-height:38px;font-weight:700;color:${INK};">결제가 완료되었습니다</h1>
    </td></tr>
    <tr><td style="padding:16px 32px 32px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        ${infoRow('주문번호', `<span style="font-weight:700;">${esc(i.orderNo)}</span>`)}
        ${infoRow('결제 일시', esc(koDateTime(i.paidAt)))}
        ${infoRow('결제 수단', '카드 (Stripe)')}
      </table>
    </td></tr>
    ${RULE}
    <tr><td style="padding:32px 32px 16px 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">${items}</table>
    </td></tr>
    <tr><td style="padding:0 32px 8px 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;border-top:1px solid ${OUTLINE};">
        <tr><td colspan="2" style="height:10px;font-size:0;line-height:0;">&nbsp;</td></tr>
        ${amountRow('상품 금액', formatKrw(i.subtotalKrw))}
        ${amountRow('배송비', formatKrw(i.shippingKrw))}
        <tr><td colspan="2" style="padding-top:8px;border-bottom:1px solid ${OUTLINE};font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td colspan="2" style="height:8px;font-size:0;line-height:0;">&nbsp;</td></tr>
        ${amountRow('결제 금액 (KRW)', formatKrw(i.totalKrw), true)}
      </table>
    </td></tr>
    <tr><td style="padding:4px 32px 32px 32px;">
      <p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED};">${esc(taxLine)}</p>
    </td></tr>
    ${RULE}
    <tr><td style="padding:32px 32px 8px 32px;">
      <p style="margin:0 0 12px 0;font-family:${FONT};font-size:13px;font-weight:700;color:${INK};">받는 분</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        ${infoRow('성함', esc(i.receiverName))}
        ${infoRow('연락처', esc(maskPhone(i.receiverPhone)))}
        ${infoRow('주소', address)}
        ${infoRow('개인통관고유부호', esc(maskPccc(i.pccc)))}
      </table>
    </td></tr>
    <tr><td style="padding:24px 32px 8px 32px;">
      <p style="margin:0 0 12px 0;font-family:${FONT};font-size:13px;font-weight:700;color:${INK};">판매자</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        ${infoRow('상호', esc(`${BUSINESS.name} (${BUSINESS.nameKo})`))}
        ${infoRow('주소', esc(BUSINESS.address))}
        ${infoRow('사업자번호', esc(`CRA BN ${BUSINESS.businessNumber}`))}
        ${infoRow('캐나다 세금', 'GST/HST 0% (zero-rated export)')}
      </table>
    </td></tr>
    <tr><td style="padding:32px 32px 12px 32px;">
      ${p('캐나다 공식 온라인 및 오프라인 스토어에서 상품 구매와 실물 검수를 마친 뒤 출고됩니다. 주 3회 정기 출고하며, 출고 후 한국 자택까지 영업일 기준 7~14일이 소요됩니다. 진행 상황은 주문 상세에서 확인하실 수 있습니다.')}
    </td></tr>
    <tr><td style="padding:20px 32px 48px 32px;">${ctaButton(`${i.site}/orders/${encodeURIComponent(i.orderNo)}`, '주문 상세 보기')}</td></tr>`;

  return {
    subject: `[RICKY] 결제가 완료되었습니다 — 주문번호 ${i.orderNo}`,
    html: layout({
      site: i.site,
      preheader: `주문번호 ${i.orderNo} · 결제 금액 ${formatKrw(i.totalKrw)}`,
      body,
      legal: LEGAL,
    }),
    text: [
      '[RICKY] 주문 영수증 (Invoice)',
      '결제가 완료되었습니다.',
      '',
      `주문번호: ${i.orderNo}`,
      `결제 일시: ${koDateTime(i.paidAt)}`,
      '결제 수단: 카드 (Stripe)',
      '',
      ...i.items.map((it) => `${it.name}${it.option ? ` (${it.option})` : ''} x${it.qty}  ${formatKrw(it.unitPriceKrw * it.qty)}`),
      `상품 금액  ${formatKrw(i.subtotalKrw)}`,
      `배송비  ${formatKrw(i.shippingKrw)}`,
      `결제 금액 (KRW)  ${formatKrw(i.totalKrw)}`,
      taxLine,
      '',
      `받는 분: ${i.receiverName} / ${maskPhone(i.receiverPhone)}`,
      `주소: (${i.postcode}) ${i.address1}${i.address2 ? ` ${i.address2}` : ''}, 대한민국`,
      `개인통관고유부호: ${maskPccc(i.pccc)}`,
      '',
      `주문 상세: ${i.site}/orders/${i.orderNo}`,
      '',
      legalText(),
    ].join('\n'),
  };
}

/* -------------------------------------------------------------------------- */
/* 환불 · 취소 요청 결과                                                       */
/* -------------------------------------------------------------------------- */

export type RefundInput = {
  site: string;
  orderNo: string;
  items: { name: string; option: string | null; qty: number }[];
  /** 이번에 돌려준 금액 */
  refundKrw: number;
  /** 결제 금액 전부를 돌려줬다 */
  full: boolean;
  /** 고객이 취소한 주문의 환불이다 */
  cancelled: boolean;
};

const CARD_TIMING = '카드사 사정에 따라 명세서 반영까지 3~5영업일이 더 걸릴 수 있습니다.';

/** 제목 · 문단 · 표 · 주문 상세 버튼. 받는 분 정보는 싣지 않는다 — 이름·주소·전화·통관부호 없이도 뜻이 통한다 */
function orderNotice(n: { site: string; orderNo: string; title: string; preheader: string; paragraphs: string[]; rows: [string, string][]; askHelp?: boolean }): EmailContent {
  const url = `${n.site}/orders/${encodeURIComponent(n.orderNo)}`;
  const help = `${n.site}/support?category=order#inquiry`;
  const body = `
    <tr><td style="padding:48px 32px 12px 32px;">
      <h1 style="margin:0;font-family:${FONT};font-size:28px;line-height:38px;font-weight:700;color:${INK};">${esc(n.title)}</h1>
    </td></tr>
    <tr><td style="padding:12px 32px 32px 32px;">${n.paragraphs.map((x) => p(esc(x), 'margin-bottom:8px;')).join('')}</td></tr>
    ${RULE}
    <tr><td style="padding:28px 32px 28px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        ${n.rows.map(([k, v]) => infoRow(k, esc(v))).join('')}
      </table>
    </td></tr>
    <tr><td style="padding:4px 32px 48px 32px;">${ctaButton(url, '주문 상세 보기')}${
      n.askHelp ? `<p style="margin:20px 0 0 0;font-family:${FONT};font-size:14px;line-height:22px;"><a href="${esc(help)}" style="color:${INK};text-decoration:underline;">1:1 문의 남기기</a></p>` : ''
    }</td></tr>`;
  return {
    subject: `[RICKY] ${n.title} — 주문번호 ${n.orderNo}`,
    html: layout({ site: n.site, preheader: n.preheader, body, legal: LEGAL }),
    text: [n.title, '', ...n.paragraphs, '', ...n.rows.map(([k, v]) => `${k}: ${v}`), '', `주문 상세: ${url}`, ...(n.askHelp ? [`1:1 문의: ${help}`] : []), '', legalText()].join('\n'),
  };
}

const itemLine = (it: { name: string; option: string | null; qty: number }) => `${it.name}${it.option ? ` (${it.option})` : ''} ${it.qty}개`;

export function refundEmail(i: RefundInput): EmailContent {
  const title = i.full && i.cancelled ? '주문이 취소되었습니다' : i.full ? '환불이 처리되었습니다' : '일부 금액이 환불되었습니다';
  return orderNotice({
    site: i.site,
    orderNo: i.orderNo,
    title,
    preheader: `주문번호 ${i.orderNo} · 환불 금액 ${formatKrw(i.refundKrw)}`,
    paragraphs: [
      i.full
        ? '결제하신 금액을 결제하신 카드로 전액 환불했습니다.'
        : '아래 금액을 결제하신 카드로 환불했습니다.',
      CARD_TIMING,
    ],
    rows: [
      ['주문번호', i.orderNo],
      ['상품', i.items.map(itemLine).join(', ')],
      ['환불 금액', formatKrw(i.refundKrw)],
    ],
  });
}

export function cancelDeclinedEmail(i: Pick<RefundInput, 'site' | 'orderNo' | 'items'>): EmailContent {
  return orderNotice({
    site: i.site,
    orderNo: i.orderNo,
    title: '취소 요청 결과를 안내해 드립니다',
    preheader: `주문번호 ${i.orderNo} · 배송을 계속 진행합니다`,
    paragraphs: [CANCEL_DECLINED],
    rows: [
      ['주문번호', i.orderNo],
      ['상품', i.items.map(itemLine).join(', ')],
    ],
  });
}

type ShippingBase = Pick<RefundInput, 'site' | 'orderNo' | 'items'>;

export function shippedEmail(i: ShippingBase & { shippedAt: string; carrier: string | null; trackingNo: string }): EmailContent {
  return orderNotice({
    site: i.site,
    orderNo: i.orderNo,
    title: '상품이 출고되었습니다',
    preheader: `주문번호 ${i.orderNo} · 송장번호 ${i.trackingNo}`,
    paragraphs: [
      '주문하신 상품이 캘거리에서 출고되었습니다.',
      '통관 상황이나 항공 스케줄에 따라 예상보다 늦어질 수 있습니다.',
      '관세·부가세가 부과되는 경우 통관 시 수취인이 납부하셔야 합니다.',
    ],
    rows: [
      ['주문번호', i.orderNo],
      ['상품', i.items.map(itemLine).join(', ')],
      ['출고일', formatKoDate(i.shippedAt)],
      ...(i.carrier ? [['배송사', i.carrier] as [string, string]] : []),
      ['송장번호', i.trackingNo],
      ['예상 도착', '출고 후 영업일 7~14일'],
    ],
  });
}

export function deliveredEmail(i: ShippingBase & { deliveredAt: string }): EmailContent {
  return orderNotice({
    site: i.site,
    orderNo: i.orderNo,
    title: '배송이 완료되었습니다',
    preheader: `주문번호 ${i.orderNo} · ${formatKoDate(i.deliveredAt)} 도착`,
    paragraphs: [
      '주문하신 상품이 도착했습니다.',
      '상품을 받지 못하셨거나 상품에 문제가 있으면 1:1 문의로 알려 주시기 바랍니다.',
      `교환·반품은 수령일로부터 7일 이내에 신청해 주시기 바랍니다. ${DEFECT_WINDOW}`,
    ],
    rows: [
      ['주문번호', i.orderNo],
      ['상품', i.items.map(itemLine).join(', ')],
      ['도착일', formatKoDate(i.deliveredAt)],
    ],
    askHelp: true,
  });
}
