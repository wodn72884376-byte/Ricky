/**
 * 메일 템플릿 미리보기 — 환영 메일·결제 인보이스를 HTML 파일로 낸다 (보내지 않는다).
 * 사용: npx tsx scripts/email-preview.mjs [출력폴더]
 * 기본 출력: 다운로드/RICKY-메일미리보기/  (브라우저로 열어 확인)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CATALOG } from '../src/lib/catalog.generated.ts';
import { shippingKrwOf } from '../src/lib/catalog.ts';
import { cancelDeclinedEmail, deliveredEmail, invoiceEmail, refundEmail, shippedEmail, welcomeEmail } from '../src/lib/email/templates.ts';

const out = process.argv[2] ?? '/mnt/c/Users/kjw92/Downloads/RICKY-메일미리보기';
const site = 'https://rickyca.com';
const p = CATALOG.find((x) => x.slug === 'arcteryx-atom-hoody-women') ?? CATALOG[0];
const v = p.variants[0];
const price = v.priceKrw ?? p.priceKrw;
const ship = shippingKrwOf(p); // 실제 결제와 같은 배송비 규칙

const notice = { site, orderNo: 'R-7K2M9Q', items: [{ name: `${p.brand} ${p.name}`, option: `${v.colorKo} · M`, qty: 1 }] };
const mails = {
  '1-회원가입-환영': welcomeEmail({ site }),
  '2-결제완료-인보이스': invoiceEmail({
    site,
    orderNo: 'R-7K2M9Q',
    paidAt: new Date().toISOString(),
    receiverName: '홍길동',
    receiverPhone: '01012345678',
    postcode: '06236',
    address1: '서울특별시 강남구 테헤란로 1',
    address2: '101호',
    pccc: 'P123456789012',
    items: [{ name: `${p.brand} ${p.name}`, option: `${v.colorKo} · M`, qty: 1, unitPriceKrw: price, imagePath: v.cardImage }],
    subtotalKrw: price,
    shippingKrw: ship,
    totalKrw: price + ship,
    estimatedTaxKrw: 81000,
    dutyFree: false,
  }),
  '3-주문취소-환불': refundEmail({ ...notice, refundKrw: price + ship, full: true, cancelled: true }),
  '4-취소요청-배송계속': cancelDeclinedEmail(notice),
  '5-배송-시작': shippedEmail({ ...notice, shippedAt: '2026-12-24T12:00:00.000Z', carrier: 'LTC', trackingNo: '1234567890' }),
  '6-배송-완료': deliveredEmail({ ...notice, deliveredAt: '2027-01-08T12:00:00.000Z' }),
};

await mkdir(out, { recursive: true });
for (const [name, m] of Object.entries(mails)) {
  await writeFile(join(out, `${name}.html`), m.html);
  console.log(`${name}.html — 제목: ${m.subject}`);
}
console.log(`→ ${out}`);
