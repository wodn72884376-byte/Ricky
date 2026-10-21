'use server';

import { revalidatePath } from 'next/cache';
import { parseCadToCents, purchaseGstCents } from '@/lib/admin/ops';
import { requireAdmin } from '@/lib/admin/guard';
import { loadOpsSettings } from '@/lib/admin/settings';
import { createClient } from '@/lib/supabase/server';
import type { PurchaseSource } from '@/lib/supabase/types';
import type { FormState } from './state';

const SOURCES: PurchaseSource[] = ['official_online', 'official_store', 'outlet', 'other'];

/**
 * 현지 매입 한 건 기록.
 *
 * - GST 는 운영자가 적지 않는다. 설정(`pricing.gst_rate`, 알버타 5%)으로 계산한다 —
 *   영수증마다 손으로 적으면 반올림이 제각각이 된다.
 * - **창고 재고를 늘리지 않는다.** RICKY 는 재고를 미리 사 두지 않는다(운영자 확인 2026-10-09) —
 *   모든 매입은 이미 들어온 주문을 채우려고 산 것이다. 주문번호는 DB에 있는 주문일 때만 연결한다
 *   (스마트스토어 주문은 메모에 적는다).
 * - 원가는 CAD cent 정수로만 저장한다(규칙 2).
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
  const note = String(formData.get('note') ?? '').trim().slice(0, 500) || null;

  if (!sku) return { status: 'error', message: 'SKU를 적어 주십시오.' };
  if (!/^[1-9]\d{0,3}$/.test(qtyRaw)) return { status: 'error', message: '수량은 1 이상 정수로 적어 주십시오.' };
  if (unit == null) return { status: 'error', message: '단가를 CAD로 적어 주십시오. 예: 459.99' };
  if (handling == null) return { status: 'error', message: '배대지 수수료를 CAD로 적어 주십시오. 없으면 0' };
  if (!SOURCES.includes(source)) return { status: 'error', message: '매입처를 골라 주십시오.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { status: 'error', message: '매입일을 골라 주십시오.' };
  const qty = Number(qtyRaw);

  const supabase = await createClient();

  const { data: variant } = await supabase.from('product_variants').select('id').eq('sku', sku).maybeSingle();
  if (!variant) return { status: 'error', message: `SKU ${sku} 를 찾을 수 없습니다.` };

  let orderId: string | null = null;
  if (orderNo) {
    const { data: order } = await supabase.from('orders').select('id').eq('order_no', orderNo).maybeSingle();
    if (!order) return { status: 'error', message: `주문번호 ${orderNo} 를 찾을 수 없습니다.` };
    orderId = order.id;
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
