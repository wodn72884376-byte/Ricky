/**
 * 관리자 상품 행과 게시 조건 — 표(product-table.tsx)·일괄 변경·엑셀 내보내기가 같이 쓴다.
 * 표가 클라이언트 편집 칸(서버 액션)을 품게 되면서 따로 뺐다 — 테스트·라우트가 서버 액션을 끌어오지 않게.
 */

export type BrandRef = { name: string; slug?: string; official_site_url: string | null };

/** Supabase 중첩 조회는 관계에 따라 객체 또는 배열로 온다 — 둘 다 받는다. */
export type AdminProductRow = {
  id: string;
  name: string;
  slug: string;
  category: string;
  gender: string;
  status: string;
  featured_rank: number | null;
  shipping_krw: number | null;
  /** 판매가를 직접 정함 — 재고 적재가 공식으로 되돌리지 않는다 (20261116000022) */
  price_manual?: boolean;
  smartstore_url: string | null;
  official_url: string | null;
  origin_country: string | null;
  /** 제조국 나열 표기 (20261116000021). 코드가 없어도 이게 있으면 게시할 수 있다 */
  origin_note?: string | null;
  material: string | null;
  care: string | null;
  manufacturer: string | null;
  as_contact: string | null;
  brands: BrandRef | BrandRef[] | null;
  product_variants:
    | {
        price_krw: number | null;
        cost_cad_cents?: number | null;
        /** 세일 색상 수를 셀 때 쓴다 (옵션은 색상 × 사이즈라 옵션 수로 세면 부풀려진다) */
        color?: string;
        active: boolean;
        smartstore_url: string | null;
        /** 공식몰 관측. 목록 화면만 싣는다 — 세일 표시에 쓴다 */
        supplier_listings?: {
          active: boolean;
          availability?: string | null;
          on_sale: boolean;
          list_price_cad_cents: number | null;
          current_price_cad_cents: number | null;
        }[];
      }[]
    | null;
};

/**
 * 게시를 막고 있는 것들. DB의 products_disclosure_complete와 **같은 목록이어야 한다.**
 *
 * 구매 경로(smartstore_url)는 2026-08-31 이후 게시 조건이 아니다(20260831000015).
 * 여기에 남겨 두면 실제로는 게시할 수 있는 상품이 화면에서 "구매 경로 없음"으로
 * 보여, 운영자가 못 올리는 줄 알고 손을 놓는다 — 실측: 아크테릭스 27건이 그 상태였다.
 * 살 수 없다는 사실은 스토어가 이미 정직하게 말한다("아직 판매를 준비하고 있어요").
 */
export function publishBlockers(row: AdminProductRow): string[] {
  const missing: string[] = [];
  if (!row.origin_country && !row.origin_note) missing.push('원산지');
  if (!row.material) missing.push('소재');
  if (!row.care) missing.push('취급주의');
  if (!row.manufacturer) missing.push('제조자');
  if (!row.as_contact) missing.push('A/S');
  return missing;
}

type VariantLike = NonNullable<AdminProductRow['product_variants']>[number];

/**
 * 가격을 볼 때 쓰는 옵션 — 공식몰 주소가 살아 있고 단종이 아닌 것. 하나도 없으면 전부.
 *
 * 단종 색상은 공식몰가가 더 갱신되지 않아 옛 원가·판매가가 남는다. 팔 수 없는 그 값 때문에 목록이
 * 범위로 보였다(2026-12-24, 아톰 후디 여: 팔리는 4색은 같은 값). 가격 리포트의 대표가와 같은 기준이다.
 */
export function liveVariants<T extends { supplier_listings?: { active: boolean; availability?: string | null }[] | null }>(
  variants: readonly T[],
): T[] {
  const live = variants.filter((v) =>
    (v.supplier_listings ?? []).some((l) => l.active && l.availability !== 'discontinued'),
  );
  return live.length > 0 ? live : [...variants];
}

export type SaleSummary = { colours: number; total: number; maxPct: number; listCad: number | null };

/**
 * 공식몰 세일 요약 — 사이트가 직접 세일이라고 말한 옵션만 본다(취소선·그룹 정가, 2026-11-16).
 * 색상별 가격 차이로 추론하지 않는다. 그건 원가 칸의 범위가 이미 보여 준다.
 * 색상 수로 센다 — 옵션은 색상 × 사이즈라 옵션 수로 세면 "18/90색" 처럼 부풀려진다.
 */
export function saleSummary(variants: readonly VariantLike[]): SaleSummary | null {
  const all = new Set<string>();
  const onSale = new Set<string>();
  let maxPct = 0;
  let listCad: number | null = null;
  variants.forEach((v, i) => {
    const key = v.color ?? `#${i}`;
    all.add(key);
    const sale = (v.supplier_listings ?? []).filter(
      (l) => l.active && l.on_sale && l.list_price_cad_cents && l.current_price_cad_cents,
    );
    if (sale.length === 0) return;
    onSale.add(key);
    for (const l of sale) {
      const pct = 1 - l.current_price_cad_cents! / l.list_price_cad_cents!;
      if (pct > maxPct) {
        maxPct = pct;
        listCad = l.list_price_cad_cents;
      }
    }
  });
  return onSale.size === 0 ? null : { colours: onSale.size, total: all.size, maxPct, listCad };
}

/**
 * 값이 갈린 이유 — 색상끼리만 다르면 `colour`, 한 색상 안에서도(사이즈마다) 다르면 `option`.
 * 관리자 목록이 "색상별로 고치기"라고 쓸지 정한다. 사이즈 때문에 갈린 범위에 "색상별"이라고 쓰면
 * 원인을 잘못 짚게 된다(실측 2026-12-15: 색상 하나뿐인 Gorham Down Vest 가 "색상별로 고치기"였다).
 */
export function rangeCause<T extends { color?: string | null }>(
  variants: readonly T[],
  pick: (v: T) => number | null | undefined,
): 'colour' | 'option' {
  const byColour = new Map<string, Set<number>>();
  for (const v of variants) {
    const x = pick(v);
    if (typeof x !== 'number') continue;
    const k = v.color ?? '';
    const set = byColour.get(k) ?? new Set<number>();
    set.add(x);
    byColour.set(k, set);
  }
  return [...byColour.values()].some((s) => s.size > 1) ? 'option' : 'colour';
}

/** 값이 하나면 그 값, 여럿이면 범위 */
export function uniformOrRange(values: readonly (number | null | undefined)[]): {
  one: number | null;
  range: [number, number] | null;
} {
  const known = [...new Set(values.filter((v): v is number => typeof v === 'number'))];
  if (known.length <= 1) return { one: known[0] ?? null, range: null };
  return { one: null, range: [Math.min(...known), Math.max(...known)] };
}

