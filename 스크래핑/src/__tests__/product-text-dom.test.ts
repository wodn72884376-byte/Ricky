/**
 * 상품 상세 문구(HIGHLIGHTS · DETAILS)를 진짜 브라우저 DOM 에서 읽는다.
 * sections-dom.test.ts 와 같은 이유로 크롬을 쓴다. 크롬이 없으면 건너뛴다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { collectorSource } from '../stock/bookmarklet.ts';
import { readDisclosure } from '../details/disclose.ts';
import { mergeProductText, readProductText } from '../details/product-text.ts';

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
  return { sections, text: readProductText(sections), d: readDisclosure(sections) };
}

describe('상세 문구 읽기 — 실제 DOM', () => {
  it('캐나다구스 서랍 — 탭 줄은 건너뛰고 HIGHLIGHTS 는 소개, DETAILS 는 줄 단위', async (ctx) => {
    if (!browser) return ctx.skip();
    // 운영자 화면 캡처(2026-11-14, Garson Vest 2081MB)의 문구 그대로
    const { text, d } = await read(`
      <header><nav><div>Fall/Winter Collection Made in Canada Bestsellers</div></nav></header>
      <main><aside class="drawer">
        <div role="tablist"><button role="tab">DETAILS</button><button role="tab">MATERIALS &amp; CARE</button>
          <button role="tab">SHIPPING &amp; RETURNS</button></div>
        <div class="tab-panel">
          <p class="title">HIGHLIGHTS</p>
          <p>Take on unpredictable weather conditions with a classic, quilt-through vest that offers enduring warmth where it's needed most.</p>
          <p class="title">DETAILS</p>
          <div>Tricot-lined chin guard for comfort<br>Storm flap over front zipper secured with snap buttons to keep out drafts<br>Hip-length, cut longer in the back for more protection from cold and wind</div>
          <div class="temp"><span class="icon"></span><span>5°C TO -5°C | TEI1</span></div>
          <div class="made"><span class="icon"></span><span>MADE IN CANADA</span></div>
        </div>
        <div class="tab-panel">
          <div class="block"><p class="title">EXTERIOR</p><p>100% Polyamide</p></div>
          <div class="block"><p class="title">CARE</p><p>Dry clean only.</p></div></div>
      </aside></main>`);
    expect(text?.description).toBe(
      "Take on unpredictable weather conditions with a classic, quilt-through vest that offers enduring warmth where it's needed most.",
    );
    expect(text?.lines.slice(0, 3)).toEqual([
      'Tricot-lined chin guard for comfort',
      'Storm flap over front zipper secured with snap buttons to keep out drafts',
      'Hip-length, cut longer in the back for more protection from cold and wind',
    ]);
    expect(text?.lines).toContain('5°C TO -5°C | TEI1');
    // 고시 판독은 그대로다 — 상세 구획이 소재로 섞이지 않는다
    expect(d.material).toBe('100% Polyamide');
    expect(d.origin).toBe('CANADA');
  });

  it('랄프로렌 아코디언 — 줄이 붙지 않는다', async (ctx) => {
    if (!browser) return ctx.skip();
    const { text } = await read(`
      <main><button aria-expanded="true">Product Details</button>
        <div class="panel"><h3>Details</h3><ul>
          <li>Regular Fit: wider at the chest while still maintaining a modern silhouette.</li>
          <li>Rib-knit mockneck. Full-zip front.</li>
          <li>100% cotton. Machine washable. Imported.</li>
          <li>Style Number: 634135</li></ul></div></main>`);
    expect(text?.lines).toEqual([
      'Regular Fit: wider at the chest while still maintaining a modern silhouette.',
      'Rib-knit mockneck. Full-zip front.',
      '100% cotton. Machine washable. Imported.',
      'Style Number: 634135',
    ]);
  });

  it('상세 구획이 없으면 null', async (ctx) => {
    if (!browser) return ctx.skip();
    const { text } = await read(`<main><h3>Materials</h3><p>100% Nylon</p></main>`);
    expect(text).toBeNull();
  });
});

describe('mergeProductText', () => {
  it('빈 회차가 앞의 값을 지우지 않는다', () => {
    expect(
      mergeProductText([{ description: 'A', lines: ['x'] }, null, { description: null, lines: [] }]),
    ).toEqual({ description: 'A', lines: ['x'] });
  });
});
