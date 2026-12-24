'use server';

import { revalidatePath } from 'next/cache';
import { parseCadToCents, purchaseGstCents } from '@/lib/admin/ops';
import { requireAdmin } from '@/lib/admin/guard';
import { loadOpsSettings } from '@/lib/admin/settings';
import { createClient } from '@/lib/supabase/server';
import type { PurchaseSource } from '@/lib/supabase/types';
import { PURCHASE_SOURCES, composeNote, isOfficialOrderNo, isQty, purchaseWarnings } from './purchase-input';
import type { FormState } from './state';

const LOOKUP_FAILED: FormState = { status: 'error', message: '조회하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

/**
 * 현지 매입 한 건 기록.
 *
 * - GST 는 운영자가 적지 않는다. 설정(`pricing.gst_rate`, 알버타 5%)으로 계산한다 —
 *   영수증마다 손으로 적으면 반올림이 제각각이 된다.
 * - **창고 재고를 늘리지 않는다.** RICKY 는 재고를 미리 사 두지 않는다(운영자 확인 2026-10-09) —
 *   모든 매입은 이미 들어온 주문을 채우려고 산 것이다. 주문번호는 DB에 있는 주문일 때만 연결한다
 *   (스마트스토어 주문은 메모에 적는다).
 * - 원가는 CAD cent 정수로만 저장한다(규칙 2).
 * - 같은 매입을 두 번 적으면 원가와 GST 환급액이 부풀고, 이 표는 화면에서 지울 수 없다.
 *   겹치거나 주문과 어긋나면 저장하지 않고 한 번 되묻는다(`purchaseWarnings`).
 */
export async function addPurchase(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await requireAdmin())) return { status: 'error', message: '권한이 없습니다.' };

  const sku = String(formData.get('sku') ?? '').trim();
  const qtyRaw = String(formData.get('qty') ?? '').trim();
  const unit = parseCadToCents(String(formData.get('unit_cost') ?? ''));
  const handling = parseCadToCents(String(formData.get('handling_fee') ?? '0') || '0');
  const source = String(formData.get('source') ?? '') as PurchaseSource;
  const date = String(formData.get('purchased_at') ?? '');
  const orderNo = String(formData.get('order_no') ?? '').trim().toUpperCase();
  const officialOrderNo = String(formData.get('official_order_no') ?? '').trim();
  const note = composeNote(officialOrderNo, String(formData.get('note') ?? '').trim());

  if (!sku) return { status: 'error', message: 'SKU를 적어 주십시오.' };
  if (!isQty(qtyRaw)) return { status: 'error', message: '수량은 1 이상 정수로 적어 주십시오.' };
  if (unit == null) return { status: 'error', message: '단가를 CAD로 적어 주십시오. 예: 459.99' };
  if (handling == null) return { status: 'error', message: '배대지 수수료를 CAD로 적어 주십시오. 없으면 0' };
  if (!PURCHASE_SOURCES.includes(source)) return { status: 'error', message: '매입처를 골라 주십시오.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { status: 'error', message: '매입일을 골라 주십시오.' };
  if (officialOrderNo && !isOfficialOrderNo(officialOrderNo)) {
    return { status: 'error', message: '공식몰 주문번호는 영문·숫자·하이픈 3~40자로 적어 주십시오.' };
  }
  const qty = Number(qtyRaw);

  const supabase = await createClient();

  const { data: variant, error: variantError } = await supabase.from('product_variants').select('id').eq('sku', sku).maybeSingle();
  if (variantError) return LOOKUP_FAILED;
  if (!variant) return { status: 'error', message: `SKU ${sku} 를 찾을 수 없습니다.` };

  let orderId: string | null = null;
  let orderedQty: number | null = null;
  if (orderNo) {
    const { data: order, error: orderError } = await supabase.from('orders').select('id').eq('order_no', orderNo).maybeSingle();
    if (orderError) return LOOKUP_FAILED;
    if (!order) return { status: 'error', message: `주문번호 ${orderNo} 를 찾을 수 없습니다.` };
    orderId = order.id;

    const { data: items, error: itemsError } = await supabase
      .from('order_items')
      .select('qty')
      .eq('order_id', order.id)
      .eq('variant_id', variant.id);
    if (itemsError) return LOOKUP_FAILED;
    orderedQty = (items ?? []).reduce((sum, it) => sum + it.qty, 0);
  }

  const { data: recorded, error: recordedError } = await supabase
    .from('purchases')
    .select('qty, order_id, note')
    .eq('variant_id', variant.id);
  if (recordedError) return LOOKUP_FAILED;

  const warnings = purchaseWarnings(recorded ?? [], { qty, orderId, officialOrderNo }, orderedQty);
  // 확인은 그때 본 내용에만 유효하다 — 체크한 뒤 SKU 나 주문번호를 바꾸면 다시 묻는다
  const confirmKey = [sku, qty, orderNo, officialOrderNo, ...warnings].join('|');
  if (warnings.length && formData.get('confirm') !== confirmKey) {
    return { status: 'error', message: `아직 기록하지 않았습니다. ${warnings.join(' ')}`, confirmKey };
  }

  const settings = await loadOpsSettings(supabase);
  const { error } = await supabase.from('purchases').insert({
    variant_id: variant.id,
    qty,
    unit_cost_cad_cents: unit,
    gst_cad_cents: purchaseGstCents(unit, qty, settings.gstRate),
    handling_fee_cad_cents: handling,
    source,
    order_id: orderId,
    // 날짜만 받으므로 KST 정오로 둔다 — 자정으로 두면 UTC 변환에서 전날로 밀린다
    purchased_at: `${date}T12:00:00+09:00`,
    note,
  });
  if (error) return { status: 'error', message: '저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' };

  revalidatePath('/admin/purchases');
  revalidatePath('/admin/reports');
  return { status: 'ok', message: `${sku} ${qty}개 기록했습니다.` };
}
