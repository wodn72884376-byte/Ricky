/**
 * 새 색상 후보를 등록 대기열에 넣을 때 쓰는 **그 색상을 고른 공식몰 주소** (2026-12-22).
 *
 * 등록 대기열은 이미 있는 상품의 주소를 "이미 등록됨" 으로 닫는다. 색상을 고르는 주소만 새 색상으로
 * 받는다(스크래핑 src/details/queue.ts · dedupe.ts urlSelectsColour). 그래서 색상을 주소에 실어야 한다.
 *
 * 지금은 폴로만 만든다. 실측한 주소 모양이 있는 브랜드가 폴로뿐이다 —
 *   scripts/product-urls.json: `…/546351.html?dwvar546351_colorname=Andover%20Cream`
 * 다른 브랜드는 null: 후보 화면이 공식몰 링크만 보여 주고, 사람이 폴더로 더한다.
 */
export function colourIntakeUrl(brandSlug: string, pageUrl: string, colour: string): string | null {
  if (brandSlug !== 'polo') return null;
  let u: URL;
  try {
    u = new URL(pageUrl);
  } catch {
    return null;
  }
  if (u.host !== 'www.ralphlauren.ca') return null;
  const pid = u.pathname.match(/\/(\d+)\.html$/)?.[1];
  if (!pid) return null;
  return `${u.origin}${u.pathname}?dwvar${pid}_colorname=${encodeURIComponent(colour)}`;
}

/**
 * 후보 색상을 **같은 상품의 색상으로** 넣어도 되는가 — 공식몰 정가가 우리 원가 기준과 같을 때만.
 * 색상마다 정가가 다르면 카탈로그를 따로 둔다(운영자 결정). 원가(cost_cad_cents)는 정가 기준이다
 * (src/lib/db/price-sync.ts).
 *
 * 켜진 옵션으로 본다. 켜진 옵션이 하나도 없으면(색상을 전부 내린 상품) 꺼 둔 옵션으로 본다 —
 * 실측(2026-12-22): Sweater Jacket 은 Dark Granite Heather 를 끄자 비교할 값이 없어 Hunter Navy 를 못 넣었다.
 */
export function listPriceMatches(
  variants: readonly { active: boolean; cost_cad_cents: number | null }[],
  listCadCents: number | null,
): { same: boolean; basis: number[] } {
  const pick = (vs: readonly { cost_cad_cents: number | null }[]) =>
    [...new Set(vs.map((v) => v.cost_cad_cents).filter((x): x is number => x != null))];
  const on = pick(variants.filter((v) => v.active));
  const basis = on.length ? on : pick(variants);
  return { same: listCadCents != null && basis.length === 1 && basis[0] === listCadCents, basis };
}
