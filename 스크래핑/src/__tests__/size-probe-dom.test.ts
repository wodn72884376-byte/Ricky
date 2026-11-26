/**
 * 사이즈를 하나도 못 읽었을 때 남기는 마크업 조각(sizeProbe).
 *
 * 랄프로렌은 봇 방어로 서버에서 페이지를 볼 수 없어서, 셀렉터를 고칠 재료가 이 조각뿐이다.
 * 실측(2026-11-10): 세 조각이 전부 내비게이션의 "Petite (Sizes 0P–14P)" 메뉴였다.
 * 크롬이 없는 환경이면 건너뛴다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { collectorSource } from '../stock/bookmarklet.ts';

let browser: Browser | null = null;
beforeAll(async () => {
  try {
    browser = await chromium.launch();
  } catch {
    browser = null;
  }
}, 30_000);
afterAll(async () => {
  await browser?.close();
});

async function probe(html: string): Promise<{ sizes: unknown[]; sizeProbe?: string[] }> {
  const page = await browser!.newPage();
  await page.setContent(`<html><body>${html}</body></html>`);
  const r = (await page.evaluate(
    `(function(){ ${collectorSource()}; var r = readDoc(document, window); return { sizes: r.dom.sizes, sizeProbe: r.sizeProbe }; })()`,
  )) as { sizes: unknown[]; sizeProbe?: string[] };
  await page.close();
  return r;
}

describe('sizeProbe — 사이즈를 못 읽은 페이지', () => {
  it('메뉴 안의 size 표지는 건너뛰고 장바구니 버튼 주변을 담는다', async (ctx) => {
    if (!browser) return ctx.skip();
    const r = await probe(`
      <header><nav><ul>
        <li class="js-nav-level-item cat-women-special-sizes-petite"><span>Petite (Sizes 0P–14P)</span></li>
      </ul></nav></header>
      <main><div class="pdp">
        <div class="variation-picker"><div class="swatch-wrap" data-value="SMALL"><span>Select Small</span></div></div>
        <button type="button">Add to Bag</button>
      </div></main>`);
    expect(r.sizes).toEqual([]);
    const all = (r.sizeProbe ?? []).join('\n');
    expect(all).not.toMatch(/Petite/);
    expect(all).toMatch(/Select Small/);
  });
});

/*
 * 랄프로렌 사이즈 버튼 — 운영자가 크롬 개발자 도구에서 복사한 실제 마크업(634135, 2026-11-14).
 * 품절 사이즈는 <li> 에 클래스 `out` 이 붙는다. selectable 은 품절이어도 남아 있고,
 * "Unavailable" 툴팁은 모든 사이즈에 숨어 있다 — 둘 다 판단 근거가 아니다.
 * (2026-11-10 에는 사이트 스크립트만 보고 unselectable 로 추정했는데, 실제 화면에는 없었다.)
 */
const rlSize = (size: string, cls = 'variations-attribute selectable') => `
  <li class="${cls}">
    <a rel="nofollow" aria-label="Select Size: ${size}" class="js-variation-link swatchanchor size"
       href="https://www.ralphlauren.ca/on/demandware.store/Sites-RalphLauren_CA-Site/en_CA/Product-Variation?pid=638619&amp;dwvar_638619_primarysize=${size}"
       title="Select Size: ${size}" data-color="${size}" data-selected="${size}" data-action="normalswatchessize">
      <span class="attribute-value"><bdi>${size}</bdi></span>
    </a>
    <div class="nis-tooltip tooltip-content"><div class="nis-wrapper">
      <span class="sold-out">Unavailable</span><br>
      <span class="description">We can notify you if this product becomes available, or shop similar items available now</span>
    </div></div>
  </li>`;

describe('랄프로렌 사이즈 버튼', () => {
  it('rel="nofollow" 사이즈 링크를 페이지 번호로 버리지 않고, 클래스 out 은 품절로 읽는다', async (ctx) => {
    if (!browser) return ctx.skip();
    const r = await probe(`
      <main><ul class="js-attributes-list attribute-list swatches no-swiper primarysize size-swatches">
        ${rlSize('XS')}${rlSize('S')}${rlSize('M', 'variations-attribute selectable out tooltip has-tooltip')}${rlSize('L', 'variations-attribute selected selectable')}
      </ul><button type="button">Add to Bag</button></main>`);
    expect(r.sizes).toEqual([
      { label: 'XS', available: true, selected: false },
      { label: 'S', available: true, selected: false },
      { label: 'M', available: false, selected: false },
      { label: 'L', available: true, selected: false },
    ]);
  });

  it('layout · checkout 같은 클래스는 품절이 아니다', async (ctx) => {
    if (!browser) return ctx.skip();
    const r = await probe(`
      <main><ul class="size-swatches">
        ${rlSize('S', 'variations-attribute selectable layout-row')}${rlSize('M', 'variations-attribute selectable checkout-ready')}
      </ul><button type="button">Add to Bag</button></main>`);
    expect((r.sizes as Array<{ available: boolean }>).map((x) => x.available)).toEqual([true, true]);
  });

  it('TUMI 페이저의 숫자는 여전히 사이즈가 아니다', async (ctx) => {
    if (!browser) return ctx.skip();
    const r = await probe(`
      <ul><li class="tt-o-page-list__number"><a aria-label="Go to Page 5" rel="nofollow">5</a></li>
          <li class="tt-o-page-list__number"><a aria-label="Go to Page 6" rel="nofollow">6</a></li></ul>`);
    expect(r.sizes).toEqual([]);
  });
});
