/**
 * 수집기의 구획 읽기를 **진짜 브라우저 DOM** 에서 돌린다.
 *
 * 이 코드는 사이트 마크업을 보고 판단하는데, 가짜 DOM 으로는 부모·자식 관계와
 * textContent 가 실제처럼 움직이지 않는다. 실제로 가짜 DOM 시험은 통과했는데
 * 크롬에서 돌리니 상품명·핏 설명이 소재 앞에 붙었다. 그래서 크롬으로 본다.
 * 크롬이 없는 환경이면 건너뛴다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { collectorSource } from '../stock/bookmarklet.ts';
import { readDisclosure } from '../details/disclose.ts';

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

async function read(html: string) {
  const page = await browser!.newPage();
  await page.setContent(`<html><body>${html}</body></html>`);
  const sections = (await page.evaluate(
    `(function(){ ${collectorSource()}; return readSections(document); })()`,
  )) as Array<{ h: string; t: string }>;
  await page.close();
  return { sections, d: readDisclosure(sections) };
}

describe('구획 읽기 — 실제 DOM', () => {
  it('메뉴가 상한을 먼저 채워도 상품 상세를 담는다 — 랄프로렌', async (ctx) => {
    if (!browser) return ctx.skip();
    // 실측(2026-10): 지역·카테고리 메뉴가 40칸을 다 채워서 상세를 한 줄도 못 담았다.
    const nav = Array.from({ length: 45 }, (_, i) => `<li><h3>Region ${i}</h3><div>Back A B</div></li>`).join('');
    const { d } = await read(`
      <header><nav><ul>${nav}</ul></nav></header>
      <main><div class="pdp"><h1>Cable-Knit Cotton Cardigan</h1>
        <div class="details"><p>Regular Fit.</p><p>Signature embroidered Pony.</p>
        <p>100% cotton. Machine washable. Imported.</p></div></div>
        <div class="reviews-section"><p>Love the 100% wool feel!</p></div></main>`);
    expect(d.material).toBe('100% cotton.');
    expect(d.care).toContain('Machine washable');
  });

  it('메뉴의 "Made in Canada" 는 원산지가 아니다 — 캐나다구스', async (ctx) => {
    if (!browser) return ctx.skip();
    const { d } = await read(`
      <header><nav><h3>Featured</h3><div>Fall/Winter Collection Made in Canada Bestsellers</div></nav></header>
      <main><section><button aria-expanded="true">Details</button>
        <ul><li>Shell: 85% Polyester, 15% Cotton</li><li>Fill: 625 fill power duck down</li><li>Dry clean only</li></ul>
      </section></main>`);
    expect(d.origin).toBeNull();
    expect(d.material).toBe('Shell: 85% Polyester, 15% Cotton / Fill: 625 fill power duck down');
    expect(d.care).toBe('Dry clean only');
  });

  it('캐나다구스 새 사이트 서랍 — 홍보 문단 대신 혼용률 줄, DETAILS 끝의 MADE IN CANADA', async (ctx) => {
    if (!browser) return ctx.skip();
    // 운영자 화면 캡처(2026-11-10, Lodge Jacket 5079MB)와 그 페이지에서 수집된 문장 그대로
    const { d } = await read(`
      <header><nav><div>Fall/Winter Collection Made in Canada Bestsellers</div></nav></header>
      <main><aside class="drawer">
        <div class="tab-panel"><p class="title">HIGHLIGHTS</p><p>The Lodge Jacket is lightweight and packable.</p>
          <p class="title">DETAILS</p><ul><li>Fixed hood with adjustable drawcord</li><li>Two exterior zippered side seam pockets</li></ul>
          <div class="made"><span class="icon"></span><span>MADE IN CANADA</span></div></div>
        <div class="tab-panel">
          <div class="block"><p class="title">MATERIALS</p><p>Feather-Light Ripstop Matte</p>
            <p>Lightweight, Water-Repellent, Wind-Resistant &amp; Durable Selected for its feather-like weight without compromising on performance, Feather-Light Ripstop Matte is crafted from 100% Nylon. This multi-functional fabric with a matte finish is built to last.</p></div>
          <div class="block"><p class="title">FILL</p><p>750 Fill Power Responsibly Sourced Down, 90% Down, 10% Feathers</p></div>
          <div class="block"><p class="title">EXTERIOR</p><p>100% Polyamide</p></div>
          <div class="block"><p class="title">CARE</p><p>Turn garment inside out. Machine wash cold (30°C). Do not bleach. Tumble dry low.</p></div></div>
      </aside></main>`);
    expect(d.material).toBe('100% Polyamide / 충전재: 750 Fill Power Responsibly Sourced Down, 90% Down, 10% Feathers');
    expect(d.origin).toBe('CANADA');
    expect(d.care).toContain('Machine wash cold');
  });

  it('부위마다 나뉜 줄을 한 소재로 모은다 — 룰루레몬', async (ctx) => {
    if (!browser) return ctx.skip();
    const { d } = await read(`
      <main><h3>Fabric</h3><div>Strategic fabric placement for mobility and thermal comfort</div>
        <h3>Materials &amp; Care</h3><div><span>Hem Band: 78% Polyamide, 22% Elastane</span>
        <span>Body: 100% Nylon</span><span>Machine Wash Cold</span><span>Do Not Bleach</span></div></main>`);
    expect(d.material).toBe('Hem Band: 78% Polyamide, 22% Elastane / Body: 100% Nylon');
    expect(d.care).toBe('Machine Wash Cold, Do Not Bleach');
  });

  it('후기 속 혼용률은 소재가 아니다', async (ctx) => {
    if (!browser) return ctx.skip();
    const { d } = await read(`<main><div class="reviews-section"><p>Feels like 100% cashmere!</p></div></main>`);
    expect(d.material).toBeNull();
  });
});
