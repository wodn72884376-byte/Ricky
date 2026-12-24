import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { AUTH_WALL_SOURCE } from '../extract/authwall.ts';
import {
  ADMIN_MATCHES, BUY_BACKGROUND, BUY_PAGE_SOURCE, BUY_RELAY_SOURCE, BUY_SOURCE, buyHostPermissions, buyHosts,
} from '../extension/buy.ts';
import { manifest } from '../extension/manifest.ts';

type Item = { brand: string; slug: string; url: string; colour: string; size: string; sku: string; qty: number; expectedUnitCadCents: number | null };
type Result = { status?: string; message?: string; unitCadCents?: number; ok?: true; cents?: number };
type Snap = ReturnType<typeof snapOf>;

/** 확장에 실리는 소스를 그대로 돌린다. 사본을 만들면 시험한 게 아니다. */
const fns = new Function(
  `${AUTH_WALL_SOURCE}\n${BUY_SOURCE}\nreturn { buyRequest, buyHostFor, buyJudge, buyFinal, buyOutcome, buyVariants };`,
)() as {
  buyRequest: (m: unknown) => { requestId: string; item: Item } | null;
  buyHostFor: (i: Item, h: unknown) => { brand: string; auto: boolean } | null;
  buyJudge: (i: Item, s: Snap) => Result;
  buyFinal: (i: Item, s: Snap) => Result;
  buyOutcome: (before: number, after: number | null, cents: number) => Result;
  buyVariants: (j: string[]) => unknown[];
};

const URL_ = 'https://arcteryx.com/ca/en/shop/mens/atom-hoody-9556';
const ITEM: Item = {
  brand: 'arcteryx', slug: 'arcteryx-atom-hoody-men', url: URL_, colour: 'Mongoose Bracken', size: 'M',
  sku: 'X000009556-MONGOOSE-BRACKEN', qty: 1, expectedUnitCadCents: 38000,
};
const item = (p: Partial<Item> = {}): Item => ({ ...ITEM, ...p });
const v = (colour: string, size: string, stock = 'InStock', cents = 38000) => ({ colour, size, sku: 'X000009556101', cents, stock });
const snapOf = (p: Record<string, unknown> = {}) => ({
  url: `${URL_}?colour=1`, title: 'Atom Hoody', loaded: true,
  variants: [v('Mongoose / Bracken', 'M'), v('Mongoose / Bracken', 'L'), v('Black', 'M')],
  colours: [{ value: 'Mongoose / Bracken', checked: true }, { value: 'Black', checked: false }],
  sizes: [{ value: 'M', checked: true }, { value: 'L', checked: false }],
  colourLabel: 'Mongoose / Bracken', cta: 'add' as string | null, shownCents: 38000 as number | null, bag: 0 as number | null,
  ...p,
});

describe('매입 요청 확인', () => {
  const msg = (p: Record<string, unknown> = {}, i: Record<string, unknown> = {}) => ({ v: 1, requestId: 'r1', item: { ...ITEM, ...i }, ...p });
  it('아는 칸만 옮긴다', () => {
    expect(fns.buyRequest(msg({}, { customer: '홍길동' }))).toEqual({ requestId: 'r1', item: ITEM });
  });
  it('모양이 틀리면 받지 않는다', () => {
    for (const bad of [null, 'x', msg({ v: 2 }), msg({ requestId: '' }), msg({}, { url: 3 }), msg({}, { colour: '' }), msg({}, { qty: 0 }), msg({}, { qty: 1.5 }), msg({}, { expectedUnitCadCents: undefined }), msg({}, { expectedUnitCadCents: 380.5 })]) {
      expect(fns.buyRequest(bad)).toBeNull();
    }
  });
  it('등록된 공식몰의 https 상품 주소만 연다', () => {
    const at = (url: string, brand = 'arcteryx') => fns.buyHostFor(item({ url, brand }), buyHosts());
    expect(at(URL_)?.auto).toBe(true);
    expect(at('https://outlet.arcteryx.com/ca/en/shop/mens/beta-ar-jacket-9906')?.auto).toBe(true);
    expect(at('https://www.canadagoose.com/ca/en/x-1234M.html', 'canada-goose')?.auto).toBe(false);
    for (const bad of ['http://arcteryx.com/ca/en/shop/a-1234', 'https://arcteryx.com.evil.example/a-1234', 'https://arcteryx.com:8443/a-1234', 'https://u:p@arcteryx.com/a-1234', 'https://arcteryx.com/ca/en/cart', 'https://arcteryx.com/ca/en/checkout', 'javascript:alert(1)', 'constructor']) {
      expect(at(bad)).toBeNull();
    }
    expect(at(URL_, 'coach')).toBeNull();
  });
});

describe('살 수 있는지 판단', () => {
  it('빗금 차이는 같은 색으로 본다', () => {
    expect(fns.buyJudge(item(), snapOf())).toEqual({ ok: true, cents: 38000, colour: 'Mongoose / Bracken', size: 'M' });
  });
  it('품절이면 멈춘다', () => {
    expect(fns.buyJudge(item(), snapOf({ variants: [v('Mongoose / Bracken', 'M', 'OutOfStock')] })).status).toBe('sold_out');
  });
  it('원가보다 비싸면 멈추고, 싸면 진행한다', () => {
    const r = fns.buyJudge(item({ expectedUnitCadCents: 37999 }), snapOf());
    expect([r.status, r.unitCadCents]).toEqual(['price_up', 38000]);
    expect(fns.buyJudge(item({ expectedUnitCadCents: 50000 }), snapOf()).ok).toBe(true);
  });
  it('확실하지 않으면 사람에게 넘긴다', () => {
    const manual = (i: Item, s: Snap) => expect(fns.buyJudge(i, s).status).toBe('needs_manual');
    manual(item({ colour: 'Mongoose' }), snapOf()); // 비슷한 이름은 같은 색이 아니다
    manual(item({ size: 'XS' }), snapOf());
    manual(item({ expectedUnitCadCents: null }), snapOf());
    manual(item(), snapOf({ url: 'https://arcteryx.com/ca/en/shop/mens/atom-hoody-1111' }));
    manual(item(), snapOf({ variants: [{ ...v('Mongoose / Bracken', 'M'), sku: 'X000001111101' }] }));
    manual(item(), snapOf({ variants: [v('Mongoose / Bracken', 'M'), v('Mongoose Bracken', 'M')] }));
    manual(item(), snapOf({ variants: [v('Mongoose / Bracken', 'M', 'PreOrder')] }));
    manual(item(), snapOf({ variants: [] }));
  });
});

describe('담기 직전 마지막 확인', () => {
  it('고른 것과 가격이 맞으면 누른다', () => {
    expect(fns.buyFinal(item(), snapOf())).toEqual({ ok: true, cents: 38000 });
  });
  it('하나라도 어긋나면 누르지 않는다', () => {
    const status = (p: Record<string, unknown>) => fns.buyFinal(item(), snapOf(p)).status;
    expect(status({ colours: [{ value: 'Mongoose / Bracken', checked: false }, { value: 'Black', checked: true }] })).toBe('needs_manual');
    expect(status({ sizes: [{ value: 'M', checked: false }, { value: 'L', checked: true }] })).toBe('needs_manual');
    expect(status({ sizes: [{ value: 'M', checked: true }, { value: 'L', checked: true }] })).toBe('needs_manual');
    expect(status({ colourLabel: 'Black' })).toBe('needs_manual');
    expect(status({ cta: null })).toBe('needs_manual');
    expect(status({ cta: 'notify' })).toBe('sold_out');
    expect(status({ shownCents: null })).toBe('needs_manual');
    expect(status({ shownCents: 40000 })).toBe('price_up');
    expect(status({ shownCents: 30400 })).toBe('needs_manual');
    expect(status({ bag: null })).toBe('needs_manual');
  });
  it('장바구니가 정확히 하나 늘었을 때만 담긴 것이다', () => {
    expect(fns.buyOutcome(0, 1, 38000).status).toBe('in_cart');
    expect(fns.buyOutcome(2, 3, 38000).message).toContain('2개');
    for (const [b, a] of [[0, 0], [0, 2], [0, null], [2, 1]] as const) expect(fns.buyOutcome(b, a, 38000).status).toBe('needs_manual');
  });
});

describe('권한과 산출물', () => {
  it('담기까지 하는 브랜드만 권한을 더한다', () => {
    expect(buyHostPermissions().sort()).toEqual(['https://arcteryx.com/*', 'https://outlet.arcteryx.com/*']);
  });
  it('전달 스크립트는 관리자 화면에만 들어가고 권한은 그대로다', () => {
    const m = JSON.parse(manifest({ hosts: [], version: '1.0.0.0' }));
    expect(m.permissions).toEqual(['alarms', 'downloads', 'notifications', 'scripting', 'tabs', 'storage']);
    expect(m.externally_connectable).toBeUndefined();
    expect(m.content_scripts).toEqual([{ matches: ADMIN_MATCHES, js: ['admin-relay.js'], run_at: 'document_start' }]);
    for (const p of ADMIN_MATCHES) expect(p).toMatch(/^(https:\/\/rickyca\.com|http:\/\/localhost:(3000|3002))\/admin(\/\*|\?\*)?$/);
  });
  it('심는 소스가 문법에 맞는다', () => {
    for (const s of [BUY_SOURCE + BUY_PAGE_SOURCE, BUY_SOURCE + BUY_RELAY_SOURCE, BUY_SOURCE + BUY_BACKGROUND]) {
      expect(() => new Function(s)).not.toThrow();
    }
  });
});

/** 서버가 받아 둔 실제 페이지에서 줄인 구조 (2026-12-23). */
const PDP = `<html><head><title>Atom Hoody</title><script type="application/ld+json">${JSON.stringify({
  '@type': 'ProductGroup',
  hasVariant: ['Black', 'Mongoose / Bracken'].flatMap((color) => ['M', 'L'].map((size) => ({
    '@type': 'Product', sku: 'X000009556101', color, size,
    offers: [{ '@type': 'Offer', priceCurrency: 'CAD', price: 380, availability: 'https://schema.org/InStock' }],
  }))),
})}</script></head><body>
<div data-testid="main-nav-shopping-bag-icon"><a href="/ca/en/cart"><span>0</span></a></div>
<div data-testid="main-nav-shopping-bag-icon"><a href="/ca/en/cart"><span>0</span></a></div>
<div><p data-component="body4">$380.00</p><div><p data-component="body4">$475.00</p></div><klarna-placement data-purchase-amount="38000"></klarna-placement></div><hr>
<fieldset data-testid="colour-selector"><span data-testid="option-label-colour">Colour:</span><span data-testid="option-value-colour">Black</span>
<button role="radio" aria-checked="true" data-colour-value="Black"></button></fieldset>
<fieldset data-testid="colour-selector"><button role="radio" aria-checked="false" data-colour-value="Mongoose / Bracken"></button></fieldset>
<fieldset data-testid="size-selector"><button role="radio" aria-checked="false" data-size-value="M">M</button><button role="radio" aria-checked="false" data-size-value="L">L</button></fieldset>
<div data-testid="add-to-cart-container"><button data-testid="add-to-cart-button" aria-busy="false"><span>Add to cart</span></button></div>
<script>
window.adds = 0;
document.addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return;
  if (b.dataset.testid === 'add-to-cart-button') { window.adds++; document.querySelectorAll('a span').forEach(function (s) { s.textContent = window.adds; }); return; }
  var kind = b.dataset.colourValue ? 'colour-value' : 'size-value';
  document.querySelectorAll('[data-' + kind + ']').forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
  if (b.dataset.colourValue) document.querySelector('[data-testid=option-value-colour]').textContent = b.dataset.colourValue;
});
</script></body></html>`;

describe('상품 페이지에서 고르고 담기 (진짜 브라우저 DOM, 공식몰에는 접속하지 않는다)', () => {
  let browser: Browser | null = null;
  beforeAll(async () => {
    try { browser = await chromium.launch(); } catch { browser = null; }
  }, 30_000);
  afterAll(async () => { await browser?.close(); });

  it('맞게 고르기 전에는 누르지 않고, 고른 뒤 한 번만 누른다', async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await browser.newPage();
    await page.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: PDP }));
    await page.goto(URL_);
    await page.addScriptTag({ content: `${BUY_SOURCE}\n${BUY_PAGE_SOURCE}` });
    const call = (name: string, ...args: unknown[]) =>
      page.evaluate(`RICKY_BUY[${JSON.stringify(name)}](...${JSON.stringify(args)})`) as Promise<Record<string, unknown>>;

    expect(await call('read')).toMatchObject({ colourLabel: 'Black', cta: 'add', shownCents: 38000, bag: 0 });
    expect((await call('add', ITEM)).status).toBe('needs_manual');
    expect(await page.evaluate('window.adds')).toBe(0);

    await call('pick', 'colour', 'Mongoose / Bracken');
    await call('pick', 'size', 'M');
    expect(await call('add', ITEM)).toEqual({ clicked: true, before: 0, cents: 38000 });
    expect(await call('bag')).toBe(1);
    expect((await call('add', ITEM)).status).toBe('needs_manual');
    expect(await page.evaluate('window.adds')).toBe(1);
    await page.close();
  });
});
