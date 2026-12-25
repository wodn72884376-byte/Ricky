import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & { id: string; status: string };
const h = vi.hoisted(() => ({ rows: [] as unknown[], sizes: [] as number[], failAfter: Infinity }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: async () => true }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => {
      let patch: object | null = null;
      const q = {
        select: () => q,
        update: (p: object) => ((patch = p), q),
        in: async (_: string, ids: string[]) => {
          h.sizes.push(ids.length);
          const hit = (h.rows as Row[]).filter((r) => ids.includes(r.id));
          if (patch) {
            if (h.failAfter-- <= 0) return { data: null, error: { message: 'x' } };
            hit.forEach((r) => Object.assign(r, patch));
          }
          return { data: hit.map((r) => ({ ...r })), error: null };
        },
      };
      return q;
    },
  }),
}));

import { bulkSetStatus } from './bulk-actions';
import { BULK_IDLE } from './bulk-state';

const FULL = { origin_note: '베트남 등', origin_country: null, material: '면', care: '손세탁', manufacturer: 'A', as_contact: 'B' };
const row = (i: number, over: object = {}): Row => ({ id: `p${i}`, name: `상품${i}`, status: 'draft', ...FULL, ...over });
const run = (status: string) => {
  const f = new FormData();
  for (const r of h.rows as Row[]) f.append('ids', r.id);
  f.set('status', status);
  return bulkSetStatus(BULK_IDLE, f);
};

beforeEach(() => {
  h.sizes = [];
  h.failAfter = Infinity;
});

describe('판매 상태 일괄 변경', () => {
  it('200개가 넘어도 나눠 보내 모두 바꾼다', async () => {
    h.rows = Array.from({ length: 266 }, (_, i) => row(i));
    expect(await run('active')).toEqual({ status: 'ok', changed: 266, skipped: [] });
    expect(Math.max(...h.sizes)).toBe(100);
    expect((h.rows as Row[]).every((r) => r.status === 'active')).toBe(true);
  });

  it('고시 항목이 빠진 상품과 보관한 상품은 판매 중이 되지 않고 이유가 남는다', async () => {
    h.rows = [row(1), row(2, { care: null }), row(3, { status: 'archived' })];
    const r = await run('active');
    expect(r).toMatchObject({ status: 'ok', changed: 1 });
    expect(r.status === 'ok' && r.skipped.join()).toMatch(/상품2 — 취급주의.*상품3 — 보관/);
    expect((h.rows as Row[]).map((x) => x.status)).toEqual(['active', 'draft', 'archived']);
  });

  it('중간에 실패하면 몇 개가 바뀌었는지 말한다', async () => {
    h.rows = Array.from({ length: 150 }, (_, i) => row(i));
    h.failAfter = 1;
    expect(await run('paused')).toMatchObject({ status: 'error', message: expect.stringContaining('150개 중 100개만') });
  });
});
