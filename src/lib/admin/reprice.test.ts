import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { computeStorePrice } from '@/lib/pricing';
import { repriceProducts } from './reprice';

type V = {
  id: string; active: boolean; price_krw: number | null; cost_cad_cents: number | null;
  supplier_listings?: { active: boolean; availability: string | null }[];
};
type P = { category: string; kr_retail_krw: number | null; price_manual: boolean; brands: { slug: string }; product_variants: V[] };

/** 필요한 호출만 흉내 낸 DB. 쓰기 요청을 기록한다. */
function fakeDb(products: Record<string, P>) {
  const writes: { table: string; values: Record<string, unknown>; ids: string[] }[] = [];
  const from = (table: string) => ({
    select: () => ({
      eq: (_: string, id: string) => ({
        single: async () => (products[id] ? { data: products[id], error: null } : { data: null, error: { message: 'x' } }),
        eq: async () => ({ data: [] }),
      }),
    }),
    update: (values: Record<string, unknown>) => ({
      in: async (_: string, ids: string[]) => (writes.push({ table, values, ids }), { error: null }),
      eq: async (_: string, id: string) => (writes.push({ table, values, ids: [id] }), { error: null }),
    }),
  });
  return { db: { from } as never, writes };
}

const product = (variants: V[], over: Partial<P> = {}): P => ({
  category: 'tops', kr_retail_krw: null, price_manual: false, brands: { slug: 'lululemon' }, product_variants: variants, ...over,
});
const v = (id: string, cost: number | null, price = 1): V => ({ id, active: true, price_krw: price, cost_cad_cents: cost });

describe('repriceProducts', () => {
  it('같은 값으로 가는 옵션은 100개씩 묶어 한 번에 쓴다', async () => {
    const { db, writes } = fakeDb({ a: product(Array.from({ length: 250 }, (_, i) => v(`v${i}`, 10_800))) });
    const [r] = await repriceProducts(db, ['a']);
    const w = writes.filter((x) => x.table === 'product_variants');
    expect(w.map((x) => x.ids.length)).toEqual([100, 100, 50]);
    expect(new Set(w.flatMap((x) => x.ids)).size).toBe(250);
    expect(r).toMatchObject({ ok: true, changed: 250 });
  });

  it('원가가 다른 옵션은 각자의 값으로, 이미 맞는 옵션은 쓰지 않는다', async () => {
    const price = (c: number) => computeStorePrice(c, 'tops', 'lululemon').priceKrw;
    const { db, writes } = fakeDb({ a: product([v('x', 4_900), v('y', 10_800), v('z', 10_800, price(10_800))]) });
    await repriceProducts(db, ['a']);
    expect(writes.filter((x) => x.table === 'product_variants')).toEqual([
      { table: 'product_variants', values: { price_krw: price(4_900) }, ids: ['x'] },
      { table: 'product_variants', values: { price_krw: price(10_800) }, ids: ['y'] },
    ]);
  });

  it('한 상품이 실패해도 나머지를 계속하고, 결과는 넘긴 순서대로다. 직접 정한 가격은 두고 간다', async () => {
    const { db, writes } = fakeDb({
      noCost: product([v('n', null)]),
      manual: product([v('m', 4_900)], { price_manual: true }),
      good: product([v('g', 4_900)]),
    });
    const r = await repriceProducts(db, ['missing', 'noCost', 'manual', 'good'], 2);
    expect(r.map((x) => x.ok)).toEqual([false, false, true, true]);
    expect(r[2]).toMatchObject({ skipped: 'manual' });
    expect(writes.flatMap((w) => w.ids)).toEqual(['g', 'good']);
  });

  it('단종 옵션도 다시 내지만, 돌려주는 값은 단종이 아닌 옵션의 판매가다', async () => {
    const on = (availability: string) => ({ supplier_listings: [{ active: true, availability }] });
    const { db, writes } = fakeDb({ a: product([{ ...v('x', 4_900), ...on('in_stock') }, { ...v('dead', 10_800), ...on('discontinued') }]) });
    const [r] = await repriceProducts(db, ['a']);
    expect(writes.filter((w) => w.table === 'product_variants').flatMap((w) => w.ids)).toEqual(['x', 'dead']);
    expect(r).toMatchObject({ ok: true, prices: [computeStorePrice(4_900, 'tops', 'lululemon').priceKrw] });
  });
});
