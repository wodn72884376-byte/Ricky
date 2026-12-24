import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
});

describe('markPurchased', () => {
  beforeEach(() => {
    store.clear();
    vi.resetModules();
  });

  it('결제한 수량만 빼고, 같은 주문으로 두 번 빼지 않는다', async () => {
    const cart = await import('./cart-store');
    cart.add('atom', 'M', 'Black', 2);
    cart.add('atom', 'L', 'Black', 1);
    const bought = [{ id: 'atom', size: 'M', color: 'Black', qty: 1 }];

    cart.markPurchased('R1', bought);
    expect(cart.getLines()).toEqual([
      { id: 'atom', size: 'M', color: 'Black', qty: 1 },
      { id: 'atom', size: 'L', color: 'Black', qty: 1 },
    ]);
    cart.markPurchased('R1', bought);
    expect(cart.count()).toBe(2);
    cart.markPurchased('R2', bought);
    expect(cart.getLines()).toEqual([{ id: 'atom', size: 'L', color: 'Black', qty: 1 }]);
  });
});
