import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, fail: '' as string }));

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: async () => ({ isAdmin: true }) }));
vi.mock('@/lib/admin/settings', () => ({ loadOpsSettings: async () => ({ gstRate: 0.05, handlingFeeCents: 0 }) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from(table: string) {
      const filters: [string, unknown][] = [];
      const run = () =>
        db.fail === table
          ? { data: null, error: { message: 'down' } }
          : { data: (db.tables[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v)), error: null };
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push([k, v]), q),
        maybeSingle: async () => { const r = run(); return { ...r, data: r.data?.[0] ?? null }; },
        insert: async (row: Row) => { (db.tables[table] ??= []).push(row); return { error: null }; },
        then: (ok: (r: ReturnType<typeof run>) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  }),
}));

const { addPurchase } = await import('./actions');
const { IDLE } = await import('./state');

function form(over: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const values = {
    sku: 'SKU-A', qty: '1', unit_cost: '459.99', handling_fee: '0', source: 'official_online',
    purchased_at: '2026-12-23', order_no: 'R261221-6KVG72', official_order_no: 'AX123', note: '', ...over,
  };
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  db.fail = '';
  db.tables = {
    product_variants: [{ id: 'v1', sku: 'SKU-A' }, { id: 'v2', sku: 'SKU-B' }],
    orders: [{ id: 'o1', order_no: 'R261221-6KVG72' }],
    order_items: [{ order_id: 'o1', variant_id: 'v1', qty: 1 }],
    purchases: [],
  };
});

describe('addPurchase', () => {
  it('첫 매입은 바로 기록한다', async () => {
    expect((await addPurchase(IDLE, form())).status).toBe('ok');
    expect(db.tables.purchases).toEqual([
      expect.objectContaining({
        variant_id: 'v1', order_id: 'o1', unit_cost_cad_cents: 45999, gst_cad_cents: 2300, note: '공식몰 주문 AX123',
      }),
    ]);
  });

  it('두 번째는 되묻고, 확인하면 기록한다', async () => {
    await addPurchase(IDLE, form());
    const asked = await addPurchase(IDLE, form());
    expect(asked).toMatchObject({ status: 'error', confirmKey: expect.any(String) });
    expect(db.tables.purchases).toHaveLength(1);
    expect((await addPurchase(asked, form({ confirm: asked.confirmKey! }))).status).toBe('ok');
    expect(db.tables.purchases).toHaveLength(2);
  });

  it('확인한 뒤 SKU 를 바꾸면 다시 묻는다', async () => {
    await addPurchase(IDLE, form());
    const asked = await addPurchase(IDLE, form());
    const changed = await addPurchase(asked, form({ sku: 'SKU-B', confirm: asked.confirmKey! }));
    expect(changed.message).toContain('이 주문에는 이 SKU가 없습니다');
    expect(db.tables.purchases).toHaveLength(1);
  });

  it('조회가 실패하면 없다고 하지 않고, 기록도 하지 않는다', async () => {
    for (const table of ['product_variants', 'orders', 'order_items', 'purchases']) {
      db.fail = table;
      expect((await addPurchase(IDLE, form())).message).toContain('조회하지 못했습니다');
    }
    expect(db.tables.purchases).toHaveLength(0);
  });
});
