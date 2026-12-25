/**
 * 등록된 스마트스토어 상품의 옵션 재고를 우리 판정에 맞춘다.
 *
 * 주문매입이라 재고 숫자는 실제 수량이 아니다. 살 수 있으면 target 까지, 아니면 0.
 * 고객이 내는 값(판매가 + 옵션가)은 바꾸지 않는다 — 여기서 맞추는 것은 재고뿐이다.
 */
export type NaverOption = { id: string; label: string; addKrw: number; stock: number; used: boolean };

export type StockPlan = {
  base: number;
  options: NaverOption[];
  closed: string[];
  opened: string[];
  changed: boolean;
  /** 판매가 기준을 옮겼다 (옵션별 최종 금액은 그대로) */
  rebased: boolean;
  soldOut: boolean;
};

/** 옵션별 최종 금액을 지키면서, 모든 옵션가가 ±50% 안에 들고 살 수 있는 옵션 하나가 0원이 되는 판매가 */
function rebase(base: number, options: readonly NaverOption[]): number | null {
  const totals = options.map((o) => base + o.addKrw);
  const lo = Math.min(...totals);
  const hi = Math.max(...totals);
  const candidates = options.filter((o) => o.stock > 0).map((o) => base + o.addKrw);
  return candidates.sort((a, b) => a - b).find((x) => x * 1.5 >= hi && x * 0.5 <= lo) ?? null;
}

/**
 * 네이버 규칙: 옵션가 0원이면서 재고가 있는 옵션이 하나 이상 있어야 한다(listing.ts priceOptions 와 같은 규칙).
 * 0원 옵션이 전부 품절되면 기준 판매가를 옮긴다. 옮길 수 없으면 null — 사람이 화면에서 고쳐야 한다.
 */
export function planStock(
  base: number,
  options: readonly NaverOption[],
  sellable: (label: string) => boolean,
  target: number,
): StockPlan | null {
  if (!Number.isInteger(target) || target < 1) throw new Error(`옵션 재고 기준이 잘못됐다: ${target}`);
  const closed: string[] = [];
  const opened: string[] = [];
  let next = options.map((o) => {
    if (!sellable(o.label)) {
      if (o.stock > 0) closed.push(o.label);
      return { ...o, stock: 0, used: false };
    }
    const open = o.stock > 0 && o.used;
    if (!open) opened.push(o.label);
    // 팔려서 줄어든 수량은 그대로 두고, 닫혀 있던 옵션만 target 으로 연다
    return { ...o, stock: open ? Math.min(o.stock, target) : target, used: true };
  });

  const soldOut = next.every((o) => o.stock === 0);
  let newBase = base;
  if (!soldOut && !next.some((o) => o.stock > 0 && o.addKrw === 0)) {
    const moved = rebase(base, next);
    if (moved === null) return null;
    newBase = moved;
    next = next.map((o) => ({ ...o, addKrw: base + o.addKrw - moved }));
  }
  const changed = newBase !== base || next.some((o, i) => o.stock !== options[i].stock || o.used !== options[i].used);
  return { base: newBase, options: next, closed, opened, changed, rebased: newBase !== base, soldOut };
}
