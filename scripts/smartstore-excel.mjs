/**
 * 스마트스토어 상품 일괄등록 엑셀을 만든다.
 *
 *   DB(products · store_variants) + 카탈로그(이미지·한글 색상명) + 상세페이지 목록
 *     → 다운로드/RICKY-스마트스토어/RICKY-스마트스토어-등록-<시각>.xlsx
 *       + 같은 이름의 -옵션맵.json (주문 엑셀의 옵션 문구 → 우리 SKU)
 *
 * 해외 사업자는 커머스 API 계정을 만들 수 없어서(2026-12-19 확인) API 대신 엑셀로 올린다.
 * 읽기만 한다 — DB 에 쓰지 않는다. 엑셀 칸은 네이버 양식(ExcelSaveTemplate)을 그대로 따르고,
 * 실제 xlsx 는 scripts/smartstore-xlsx.py 가 양식 파일에 채워 넣는다.
 *
 * 옵션 구조 (운영자 결정 2026-12-19): 상품 하나 + 옵션 하나 「색상/사이즈」.
 * 엑셀 양식은 재고를 **첫 번째 옵션 값마다** 받으므로, 옵션을 하나로 두어야
 * 「블랙 M」만 품절로 만들 수 있다.
 *
 * 원가·환율·마진은 넣지 않는다 (CLAUDE.md 규칙 1) — 원가 열은 조회하지도 않는다.
 *
 * 사용:
 *   npx tsx scripts/smartstore-excel.mjs --slugs arcteryx-atom-hoody-women,lululemon-...
 *   npx tsx scripts/smartstore-excel.mjs --all
 *   옵션: --template <양식.xlsx>  --out <폴더>
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();
const { CATALOG } = await import('../src/lib/catalog.generated.ts');
const { DETAIL_PAGES } = await import('../src/lib/detail-pages.generated.ts');
const { koProductName } = await import('../src/lib/product-name-ko.ts');
const { countryLabel } = await import('../src/lib/customs/country.ts');
const { originNoteFor } = await import('../src/lib/disclosure.ts');

const DOWNLOADS = '/mnt/c/Users/kjw92/Downloads';
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const slugs = arg('--slugs')?.split(',').map((s) => s.trim()).filter(Boolean);
if (!slugs && !args.includes('--all')) {
  console.error('사용: --slugs a,b,c 또는 --all');
  process.exit(1);
}
const template = arg('--template') ?? join(DOWNLOADS, 'ExcelSaveTemplate_20260324.xlsx');
const outDir = arg('--out') ?? join(DOWNLOADS, 'RICKY-스마트스토어');

const config = JSON.parse(await readFile(join(ROOT, 'scripts', 'smartstore-config.json'), 'utf8'));
const warnings = [];
const warn = (slug, msg) => warnings.push(`${slug}: ${msg}`);

// ── DB ─────────────────────────────────────────────────────────────────────
const db = adminClient();
const products = [];
for (let from = 0; ; from += 500) {
  let q = db
    .from('products')
    .select('id, slug, name, category, gender, origin_country, origin_note, material, care, manufacturer, as_contact, shipping_krw, brands(slug, name)')
    .order('slug')
    .range(from, from + 499);
  if (slugs) q = q.in('slug', slugs);
  const { data, error } = await q;
  if (error) dbUnreachable('상품 조회', error);
  products.push(...data);
  if (data.length < 500) break;
}
if (slugs) {
  const missing = slugs.filter((s) => !products.some((p) => p.slug === s));
  if (missing.length) console.warn(`DB 에 없는 slug: ${missing.join(', ')}`);
}

/**
 * 옵션·판매가·구매 가능 여부. store_variants 뷰는 게시(active) 상품만 보여 주는데, 게시 조건에
 * 스마트스토어 주소가 들어 있어 아직 등록 전인 상품은 전부 draft 다. 그래서 뷰와 **같은 판정**을
 * 여기서 한다 (20261222000033: 공식몰 재고가 in_stock/low_stock 이고 마지막 성공 확인이
 * 판매 유효 기간 settings.stock_sell_window 안, 기본 48시간).
 * product_variants 에서 원가 열은 고르지 않는다 (CLAUDE.md 규칙 1).
 */
const { data: windowRow } = await db.from('settings').select('value').eq('key', 'stock_sell_window').maybeSingle();
const sellWindowMs = (Number(windowRow?.value?.hours) > 0 ? Number(windowRow.value.hours) : 48) * 3_600_000;
const sellSince = Date.now() - sellWindowMs;
const variantsByProduct = new Map();
const ids = products.map((p) => p.id);
for (let i = 0; i < ids.length; i += 50) {
  const chunk = ids.slice(i, i + 50);
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('product_variants')
      .select('id, product_id, sku, size, color, price_krw, stock_type, supplier_listings(active, availability, last_success_at)')
      .in('product_id', chunk)
      .eq('active', true)
      .order('sku')
      .range(from, from + 999);
    if (error) dbUnreachable('옵션 조회', error);
    for (const v of data) {
      const purchasable =
        v.stock_type === 'on_demand' &&
        (v.supplier_listings ?? []).some(
          (l) =>
            l.active &&
            ['in_stock', 'low_stock'].includes(l.availability) &&
            l.last_success_at &&
            new Date(l.last_success_at).getTime() > sellSince,
        );
      if (v.stock_type !== 'on_demand') warn(v.sku, '선매입 옵션 — 창고 재고 판정은 아직 없다, 0 으로 낸다');
      variantsByProduct.set(v.product_id, [...(variantsByProduct.get(v.product_id) ?? []), { ...v, purchasable }]);
    }
    if (data.length < 1000) break;
  }
}

// ── 변환 ───────────────────────────────────────────────────────────────────
const catalogBySlug = new Map(CATALOG.map((p) => [p.slug, p]));
const GENDER_KO = { men: '남성', women: '여성', unisex: '남녀공용', kids: '아동' };

/** 네이버는 jpg/png 만 받는다. 사이트 이미지는 webp 라 Netlify 이미지 변환 주소로 jpg 를 준다 */
function jpg(path, w) {
  if (/^https?:\/\//.test(path)) return path;
  const q = new URLSearchParams({ url: path, fm: 'jpg', q: '90' });
  if (w) q.set('w', String(w));
  return `${config.imageBase}/.netlify/images?${q}`;
}

/** 엑셀 칸 구분자(콤마·줄바꿈)와 네이버 금지 문자를 뺀다 */
const clean = (s) => String(s ?? '').replace(/[\\*?"<>,\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');


/** 상세설명 HTML — 고시 표를 맨 위에, 그 아래 상세페이지 이미지 */
function detailHtml(p, cat, originText) {
  const rows = [
    ['제품 소재', p.material],
    ['색상', [...new Set(cat?.variants.map((v) => v.colorKo || v.color) ?? [])].join(', ')],
    ['치수', (cat?.sizes ?? []).join(', ')],
    ['제조자', p.manufacturer],
    ['제조국', originText],
    ['세탁방법 및 취급시 주의사항', p.care],
    ['품질보증기준', '관련 법 및 소비자분쟁해결기준에 따름'],
    ['A/S 책임자와 전화번호', p.as_contact],
  ].filter(([, v]) => v);
  const table =
    '<table style="width:100%;border-collapse:collapse;font-size:13px;margin:0 0 24px">' +
    rows
      .map(
        ([k, v]) =>
          `<tr><th style="width:28%;text-align:left;padding:8px;border:1px solid #c4c4c4;background:#fff">${esc(k)}</th>` +
          `<td style="padding:8px;border:1px solid #c4c4c4">${esc(v).replace(/\n/g, '<br>')}</td></tr>`,
      )
      .join('') +
    '</table>';
  const pages = DETAIL_PAGES[p.slug]?.map((x) => x.src) ?? cat?.variants[0]?.detailImages ?? [];
  const imgs = pages.map((src) => `<img src="${jpg(src)}" style="width:100%;display:block" alt="">`).join('');
  return `<div>${table}${imgs}</div>`;
}


/**
 * 네이버 카테고리 — 상품 이름으로 고른다. 우리 category 값만으로는 모자라다
 * (아크테릭스 Hoody 는 top 이지만 실제로는 재킷·패딩이고, 몇몇 상품은 분류가 잘못 들어가 있다).
 * 코드는 스마트스토어 「카테고리 찾기」 엑셀(category_20261220.xls)에서 옮겼다. 위에서부터 먼저 맞는 규칙이 이긴다.
 */
const CAT = {
  men: {
    vest: '50021759', padding: '50021739', jacket: '50021640', hoodzip: '50021620',
    cardigan: '50021599', knit: '50021579', shirt: '50000833', tee: '50000830', pants: '50000836',
  },
  women: {
    vest: '50021441', padding: '50021321', jacket: '50021360', hoodzip: '50021399',
    cardigan: '50021319', knit: '50021299', shirt: '50000804', tee: '50000803', pants: '50000810',
    legging: '50000812', yogaTop: '50003171',
  },
  kids: {
    vest: '50000270', padding: '50000419', jacket: '50000418', coat: '50000420',
    cardigan: '50000410', knit: '50000409', set: '50000271', tee: '50000535',
  },
  bag: { backpack: '50000651', womenBackpack: '50000644', cross: '50000641', tote: '50000640', shoulder: '50000639' },
  hairPin: '50000561',
};

function categoryFor(p) {
  const n = p.name;
  const brand = p.brands?.slug;
  const has = (re) => re.test(n);
  if (has(/claw|hair clip/i)) return CAT.hairPin;
  if (p.category === 'bag') {
    if (has(/backpack|brief pack/i)) return p.gender === 'women' ? CAT.bag.womenBackpack : CAT.bag.backpack;
    if (has(/crossbody/i)) return CAT.bag.cross;
    if (has(/carryall/i)) return CAT.bag.tote;
    return CAT.bag.shoulder;
  }
  const g = p.gender === 'kids' ? 'kids' : p.gender === 'men' ? 'men' : 'women';
  const c = CAT[g];
  if (g === 'kids') {
    if (has(/& skirt/i)) return c.set;
    if (has(/cardigan/i)) return c.cardigan;
    if (has(/sweater vest/i)) return c.knit;
    if (has(/vest/i)) return c.vest;
    if (has(/toggle coat/i)) return c.coat;
    if (has(/parka|down|puffer|quilted|packable/i) || brand === 'canada-goose') return c.padding;
    if (has(/jacket|full-zip hoodie/i)) return c.jacket;
    return c.knit;
  }
  if (g === 'women') {
    if (has(/\bbra\b|bralette|tank top/i)) return c.yogaTop;
    // 'Hold Tight Hooded Half Zip' 같은 이름이 있어서 'tight' 뒤에 길이 숫자나 with 가 올 때만 타이츠다
    if (has(/legging|\btight(\s+\d|\s+with)/i)) return c.legging;
  }
  if (has(/\b(pant|pants|jogger|sweatpant|trouser|short)\b/i) && !has(/parka|jacket/i)) return c.pants;
  if (has(/sweater vest/i)) return c.knit;
  if (has(/\bvest\b/i)) return c.vest;
  if (has(/parka|puffer|down|insulated|\bpuff\b|\batom\b|clarkia/i)) return c.padding;
  if (brand === 'canada-goose' && p.category === 'outerwear' && !has(/fleece|knit/i)) return c.padding;
  if (has(/cardigan/i)) return c.cardigan;
  if (has(/sweater|knit|pullover|henley|crew\b/i) && !has(/hoodie/i)) {
    if (has(/corduroy polo shirt/i)) return c.tee;
    return c.knit;
  }
  if (has(/oxford shirt/i)) return c.shirt;
  if (brand === 'arcteryx' && has(/hoody/i)) return c.jacket;
  if (has(/full[- ]zip.*(hoodie|jacket)|zip up/i) && p.category !== 'outerwear') return c.hoodzip ?? c.jacket;
  if (p.category === 'outerwear' || has(/jacket|windbreaker|coat|bomber/i)) return c.jacket;
  return c.tee;
}

const rows = [];
const optionMap = {};
for (const p of products) {
  if (config.hold?.[p.slug]) {
    warn(p.slug, `등록 보류 — ${config.hold[p.slug]}`);
    continue;
  }
  const cat = catalogBySlug.get(p.slug);
  // Skip combinations never linked to any supplier listing: the official store does not sell them
  // (e.g. seeded size 14 on colors that only come up to 12). They would only widen the price range.
  const vs = (variantsByProduct.get(p.id) ?? []).filter(
    (v) => v.price_krw > 0 && (v.supplier_listings ?? []).some((l) => l.last_success_at),
  );
  if (!vs.length) {
    warn(p.slug, '판매가 있는 옵션이 없어 건너뜀');
    continue;
  }
  const colorKo = new Map(cat?.variants.map((v) => [v.color, v.colorKo || v.color]) ?? []);
  const sizeOrder = cat?.sizes ?? [];
  const colorOrder = cat?.variants.map((v) => v.color) ?? [];
  vs.sort(
    (a, b) =>
      (colorOrder.indexOf(a.color) - colorOrder.indexOf(b.color)) ||
      (sizeOrder.indexOf(a.size) - sizeOrder.indexOf(b.size)),
  );

  // 옵션 값은 고객이 읽는 문구이자 주문 엑셀을 SKU 로 되돌리는 열쇠다 — 겹치면 안 된다
  // 사이즈가 하나뿐인 상품(가방 ONE SIZE 등)은 사이즈를 빼고 색상만 쓴다
  const oneSize = new Set(vs.map((v) => v.size)).size <= 1;
  const values = vs.map((v) => clean([colorKo.get(v.color) ?? v.color, oneSize ? null : v.size].filter(Boolean).join(' ')));
  if (new Set(values).size !== values.length) warn(p.slug, '옵션 값이 겹친다 — 주문을 SKU 로 되돌릴 수 없다');
  if (vs.length > config.maxOptions) warn(p.slug, `옵션 ${vs.length}개 — 상한(${config.maxOptions}) 초과, 색상별로 나눠야 할 수 있다`);

  // 네이버 규칙: 옵션가는 판매가의 -50%~+50%, 그리고 옵션 하나는 0 이어야 한다.
  // 그래서 판매가는 '어떤 옵션의 값'이면서 [최고가/1.5, 최저가×2] 안이어야 한다 — 그중 가장 낮은 값.
  const prices = vs.map((v) => v.price_krw);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  // 그리고 옵션가 0 인 옵션 중 하나는 재고가 있어야 한다(업로드 실패 2026-12-20) — 판매가는 살 수 있는 옵션의 값에서 고른다.
  const sellable = vs.filter((v) => v.purchasable).map((v) => v.price_krw);
  if (!sellable.length) {
    warn(p.slug, '살 수 있는 옵션이 하나도 없어 건너뜀 — 네이버는 재고 있는 0원 옵션이 없으면 등록을 거부한다');
    continue;
  }
  const base = [...new Set(sellable)].sort((a, b) => a - b).find((x) => x * 1.5 >= hi && x * 0.5 <= lo);
  if (base === undefined) {
    warn(p.slug, `옵션 가격 폭이 너무 넓다(${lo}~${hi}원) — 네이버 옵션가 ±50% 규칙에 안 맞아 건너뜀, 색상별로 나눠야 한다`);
    continue;
  }
  if (base !== lo) warn(p.slug, `판매가를 최저가 ${lo}원이 아닌 ${base}원으로 둔다(재고 있는 0원 옵션 · 옵션가 ±50% 규칙) — 검색 결과에 ${base}원으로 보인다`);
  const deltas = prices.map((x) => x - base);
  const stock = vs.map((v) => (v.purchasable ? config.stockPerOption : 0));

  const brandKo = p.brands?.name ?? cat?.brand ?? '';
  const nameKo = koProductName(p.name);
  const name = clean([brandKo, nameKo, p.name, GENDER_KO[p.gender]].filter(Boolean).join(' ')).slice(0, 100);

  const originText = countryLabel(p.origin_country) ?? p.origin_note ?? originNoteFor(p.brands?.slug, p.origin_country) ?? '';
  // 수입산 코드를 쓰면 네이버가 수입사를 필수로 요구한다. 수입사를 정하기 전에는 전부 「상세설명에 표시」 —
  // 상세설명 맨 위 고시 표에 제조국(또는 나열 표기)이 들어간다.
  const countryCode = config.importer && p.origin_country ? config.originCode.countries[p.origin_country] : '';
  if (config.importer && p.origin_country && !countryCode) warn(p.slug, `원산지 나라 코드 없음 (${p.origin_country}) — 상세설명 표시로 낸다`);
  const originCode = countryCode || config.originCode.fallback;

  // 설정 파일의 slug 지정이 이긴다 — 규칙이 틀린 상품만 거기 적는다
  const category = config.categoryCode[p.slug] || categoryFor(p);
  const shipping = p.shipping_krw ?? cat?.shippingKrw ?? null;
  const shipTpl = shipping != null ? config.shippingTemplate[String(shipping)] ?? '' : '';
  if (!shipTpl) warn(p.slug, `배송비 템플릿 미정 (배송비 ${shipping ?? '없음'}원)`);

  // 대표: 첫 색상 카드, 추가: 나머지 색상 카드 (최대 9)
  const cards = [...new Set(cat?.variants.map((v) => v.cardImage).filter(Boolean) ?? [])];
  if (!cards.length) warn(p.slug, '대표 이미지 없음');

  const code = p.id.replace(/-/g, '').slice(0, 20);
  optionMap[code] = { slug: p.slug, options: Object.fromEntries(values.map((v, i) => [v, vs[i].sku])) };

  rows.push({
    A: code,
    B: category,
    C: name,
    D: '신상품',
    E: base,
    J: config.vatType,
    K: '관부가세 미포함',
    L: stock.reduce((a, b) => a + b, 0) || 0,
    M: '조합형',
    N: '색상/사이즈',
    O: values.join(','),
    P: deltas.join(','),
    Q: stock.join(','),
    W: cards[0] ? jpg(cards[0], 1000) : '',
    X: cards.slice(1, 10).map((c) => jpg(c, 1000)).join('\n'),
    Y: detailHtml(p, cat, originText),
    Z: brandKo,
    AA: p.manufacturer ?? '',
    AD: originCode,
    AE: countryCode ? config.importer : '',
    AF: 'N',
    AG: originCode === config.originCode.direct ? originText.slice(0, 100) : '',
    AH: 'Y',
    AI: shipTpl,
    AZ: nameKo,
    BA: p.name,
    BC: p.manufacturer ?? '',
    BE: config.asPhone,
    BF: (p.as_contact ?? '').slice(0, 1000),
  });
}

await mkdir(outDir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const base = join(outDir, `RICKY-스마트스토어-등록-${stamp}`);
await writeFile(`${base}.rows.json`, JSON.stringify(rows), 'utf8');
await writeFile(`${base}-옵션맵.json`, `${JSON.stringify(optionMap, null, 2)}\n`, 'utf8');
execFileSync('python3', ['-I', join(ROOT, 'scripts', 'smartstore-xlsx.py'), template, `${base}.rows.json`, `${base}.xlsx`], {
  stdio: 'inherit',
});
await rm(`${base}.rows.json`);

console.log(`상품 ${rows.length}개 · 옵션 ${Object.values(optionMap).reduce((n, x) => n + Object.keys(x.options).length, 0)}개 → ${base}.xlsx`);
if (!config.asPhone) warnings.unshift('(전체) A/S 전화번호 미정 — smartstore-config.json asPhone');
if (warnings.length) console.log(`\n확인할 것 ${warnings.length}건:\n  ${warnings.join('\n  ')}`);
