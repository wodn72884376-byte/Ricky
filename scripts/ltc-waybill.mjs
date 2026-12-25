/**
 * LTC럭키운송 운송장 엑셀을 만든다 — 카드 결제 주문만. 스마트스토어 주문은 우리 DB 에 없다.
 *
 *   DB(orders · order_items) → 다운로드/RICKY-LTC/SMILE RICKY_DY_<출고일>.xlsx
 *
 * 읽기만 한다 — DB 에 쓰지 않는다. 만든 파일은 사장님이 LTC 홈페이지
 * 「항공택배 > 사업자 온라인접수」에 출고일 전날까지 올린다.
 * 파일에 개인통관고유부호 원문이 들어 있다. 접수가 끝나면 지운다.
 *
 * 사용:
 *   npm run ltc:waybill                                          출고할 수 있는 주문을 보여 준다
 *   npm run ltc:waybill -- --date 2026-12-28 --orders R1,R2      적은 순서대로 DY1, DY2
 *   옵션: --out <폴더>
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();
const { WAYBILL_STATUSES, buildWaybill } = await import('../src/lib/shipping/ltc-waybill.ts');
const { BUSINESS } = await import('../src/lib/business.ts');
const { isCancelOpen } = await import('../src/lib/order-cancel.ts');
const { ORDER_STATUS_KO } = await import('../src/lib/orders.ts');

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const orderNos = arg('--orders')?.split(',').map((s) => s.trim()).filter(Boolean);
const date = arg('--date');
const db = adminClient();

if (!orderNos?.length) {
  const { data, error } = await db
    .from('orders')
    .select('order_no, status, placed_at, stripe_livemode, cancel_requested_at, cancel_declined_at')
    .in('status', WAYBILL_STATUSES)
    .order('placed_at');
  if (error) dbUnreachable('주문 조회', error);
  console.log(`출고할 수 있는 주문 ${data.length}건 (오래된 순서)`);
  for (const o of data) {
    console.log(`  ${o.order_no}  ${ORDER_STATUS_KO[o.status]}  ${o.placed_at.slice(0, 10)}${o.stripe_livemode === false ? '  테스트 결제' : ''}${isCancelOpen(o) ? '  취소 요청 — 보내지 마십시오' : ''}`);
  }
  console.log('\n엑셀 만들기: npm run ltc:waybill -- --date <출고일 YYYY-MM-DD> --orders <주문번호,주문번호>');
  process.exit(0);
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
  console.error('출고일을 적어 주십시오: --date 2026-12-28');
  process.exit(1);
}
if (new Set(orderNos).size !== orderNos.length) {
  console.error('같은 주문번호가 두 번 있습니다.');
  process.exit(1);
}

const { data, error } = await db
  .from('orders')
  .select(
    'order_no, status, stripe_livemode, cancel_requested_at, cancel_declined_at, receiver_name, receiver_phone, postcode, address1, address2, pccc, discount_krw, subtotal_krw, fx_usd_krw_customs, order_items(qty, unit_price_krw, origin_snapshot, created_at, product_variants(color, size, products(name, name_en, hs_code, brands(name))))',
  )
  .in('order_no', orderNos);
if (error) dbUnreachable('주문 조회', error);

const byNo = new Map(data.map((o) => [o.order_no, o]));
const missing = orderNos.filter((n) => !byNo.has(n));
if (missing.length) {
  console.error(`없는 주문번호: ${missing.join(', ')}`);
  process.exit(1);
}

const orders = orderNos.map((no) => {
  const o = byNo.get(no);
  return {
    orderNo: no,
    status: o.status,
    livemode: o.stripe_livemode,
    cancelOpen: isCancelOpen(o),
    receiverName: o.receiver_name,
    receiverPhone: o.receiver_phone,
    postcode: o.postcode,
    address1: o.address1,
    address2: o.address2,
    pccc: o.pccc,
    discountKrw: o.discount_krw,
    subtotalKrw: o.subtotal_krw,
    usdKrwRate: o.fx_usd_krw_customs == null ? null : Number(o.fx_usd_krw_customs),
    items: o.order_items
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((it) => {
        const v = it.product_variants;
        return {
          nameEn: v.products.name_en || v.products.name,
          brand: v.products.brands?.name ?? '',
          color: v.color,
          size: v.size,
          qty: it.qty,
          unitPriceKrw: it.unit_price_krw,
          origin: it.origin_snapshot,
          hsCode: v.products.hs_code,
        };
      }),
  };
});

const config = JSON.parse(await readFile(join(ROOT, 'scripts', 'ltc-config.json'), 'utf8'));
const sheet = buildWaybill(orders, {
  code: config.code,
  name: BUSINESS.name,
  phone: config.senderPhone,
  address: BUSINESS.address,
  homepage: config.homepage,
});
if (sheet.errors.length) {
  console.error(`파일을 만들지 않았습니다. 먼저 고칠 것:\n  ${sheet.errors.join('\n  ')}`);
  process.exit(1);
}

const outDir = arg('--out') ?? '/mnt/c/Users/kjw92/Downloads/RICKY-LTC';
await mkdir(outDir, { recursive: true });
const base = join(outDir, `${BUSINESS.name}_${config.code}_${date.replaceAll('-', '')}`);
const rowsPath = `${base}.rows.json`;
try {
  await writeFile(rowsPath, JSON.stringify(sheet.rows), { encoding: 'utf8', mode: 0o600 });
  execFileSync('python3', ['-I', join(ROOT, 'scripts', 'smartstore-xlsx.py'), join(ROOT, 'scripts', 'templates', 'ltc-waybill.xlsx'), rowsPath, `${base}.xlsx`, 'N,O,AC,AD,AE,AK,AL'], { stdio: 'inherit' });
} finally {
  // 통관부호 원문이 든 중간 파일이다. 실패해도 남기지 않는다
  await rm(rowsPath, { force: true });
}

console.log(`${base}.xlsx\n\n상자에 적을 번호:`);
for (const p of sheet.parcels) {
  console.log(`  ${p.ref}  ${p.orderNo}  USD ${p.declaredUsd.toFixed(2)}  ${p.formalClearance ? '일반통관' : '목록통관'}`);
}
if (sheet.warnings.length) console.log(`\n확인할 것 ${sheet.warnings.length}건:\n  ${sheet.warnings.join('\n  ')}`);
