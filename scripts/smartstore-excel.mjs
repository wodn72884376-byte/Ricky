/**
 * 스마트스토어 상품 일괄등록 엑셀을 만든다.
 *
 *   DB(products · store_variants) + 카탈로그(이미지·한글 색상명) + 상세페이지 이미지(상세이미지/export)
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
 * 상세설명 (운영자 결정 2026-12-25): 스튜디오 이미지와 **검색용 글자**(상품명·소개·특징·사이즈·고시)를 함께 넣는다.
 * 네이버에는 이미지 주소를 주므로, 엑셀에 들어가는 상품의 이미지를 public/images/smartstore/<slug>/ 로 옮긴다.
 * **배포된 뒤에 엑셀을 올려야** 이미지가 보인다. 이미지에는 가격·예상 세액이 박혀 있어, 지금 판매가와 다르면
 * 쓰지 않고 가격 없는 이미지(또는 글+사진)로 대신하며 경고한다. 가격이 바뀌면 build-catalog-data → export → 이 스크립트 순서.
 *
 * 원가·환율·마진은 넣지 않는다 (CLAUDE.md 규칙 1) — 원가 열은 조회하지도 않는다.
 *
 * --all 은 파일을 나눠 만든다:
 *   …-등록-<시각>.xlsx        바로 올릴 성인 상품
 *   …-아동-<시각>.xlsx        아동 상품. KC 인증 확인 전에는 올리지 않는다
 *   …-제외목록-<시각>.csv     빠진 상품과 이유
 * 이미 등록한 상품(config.registered)·보류(hold)·고시 필수 항목(소재·제조국)이 빈 상품은 빠진다.
 * --slugs 로 직접 지정하면 registered 는 무시한다(재등록용).
 *
 * 사용:
 *   npx tsx scripts/smartstore-excel.mjs --slugs arcteryx-atom-hoody-women,lululemon-...
 *   npx tsx scripts/smartstore-excel.mjs --all
 *   옵션: --template <양식.xlsx>  --out <폴더>
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import sharp from 'sharp';

import { ROOT, adminClient, dbUnreachable, loadEnv } from './db-env.mjs';

await loadEnv();
const { CATALOG } = await import('../src/lib/catalog.generated.ts');
const { DETAIL_PAGES } = await import('../src/lib/detail-pages.generated.ts');
const { koProductName } = await import('../src/lib/product-name-ko.ts');
const { countryLabel } = await import('../src/lib/customs/country.ts');
const { originNoteFor } = await import('../src/lib/disclosure.ts');
const { audienceLabel, catalogSize, categoryFor, cleanText, colourLabel, dedupeOptions, fitWords, listingName, priceOptions } =
  await import('../src/lib/smartstore/listing.ts');
const { formatCell, sizeChartsFor } = await import('../src/lib/size-charts.ts');
const { CUSTOMS_ESTIMATE_NOTICE, estimateCustoms } = await import('../src/lib/customs/index.ts');
const { DEFECT_WINDOW, EXCHANGE_AS_REORDER } = await import('../src/lib/returns-policy.ts');
const { kstDate, pickCustomsRate } = await import('../src/lib/customs-rate.ts');

/** 상세페이지 스튜디오와 같은 말투 변환(~합니다). 브라우저용 파일이라 window 를 넣어 읽는다 */
const toneSandbox = { window: {} };
runInNewContext(await readFile(join(ROOT, '상세이미지', 'js', 'formal-tone.js'), 'utf8'), toneSandbox);
const formal = (s) => toneSandbox.window.toFormalTone(String(s ?? ''));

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
const excluded = [];
const warn = (slug, msg) => warnings.push(`${slug}: ${msg}`);
const exclude = (p, reason) => excluded.push({ slug: p.slug, brand: p.brands?.name ?? '', name: p.name, reason });

// ── DB ─────────────────────────────────────────────────────────────────────
const db = adminClient();
const products = [];
for (let from = 0; ; from += 500) {
  let q = db
    .from('products')
    .select('id, slug, name, status, category, gender, origin_country, origin_note, material, care, manufacturer, shipping_krw, brands(slug, name)')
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

const { data: fxRows, error: fxError } = await db
  .from('fx_rates')
  .select('rate, effective_date')
  .eq('pair', 'USD/KRW')
  .eq('source', 'customs_notice');
if (fxError) dbUnreachable('고시환율 조회', fxError);
const customsRate = pickCustomsRate(fxRows ?? [], kstDate());

// ── 변환 ───────────────────────────────────────────────────────────────────
const catalogBySlug = new Map(CATALOG.map((p) => [p.slug, p]));
/** 네이버는 jpg/png 만 받는다. 사이트 이미지는 webp 라 Netlify 이미지 변환 주소로 jpg 를 준다 */
function jpg(path, w) {
  if (/^https?:\/\//.test(path)) return path;
  const q = new URLSearchParams({ url: path, fm: 'jpg', q: '90' });
  if (w) q.set('w', String(w));
  return `${config.imageBase}/.netlify/images?${q}`;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const won = (n) => `₩${Math.round(n).toLocaleString('ko-KR')}`;
const uniq = (xs) => [...new Set(xs.filter(Boolean))];
const colourOf = (v) => colourLabel(v.colorKo || v.color, config.colourWords);
/** 상세페이지 이미지와 공식몰은 영문 색상명을 쓰므로 함께 적는다 */
const colourBoth = (v) => (colourOf(v) === v.color ? v.color : `${colourOf(v)} (${v.color})`);

// ── 상세설명 HTML ──────────────────────────────────────────────────────────
// 네이버는 <style> 을 지운다 → 전부 인라인. 외부로 나가는 링크는 넣지 않는다(양식 안내: 사용 제한).
const FONT = "font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#000;word-break:keep-all;overflow-wrap:anywhere";
const para = (t, style = '') => `<p style="margin:0 0 12px;font-size:16px;line-height:1.7;${style}">${t}</p>`;
const note = (t) => `<p style="margin:12px 0 0;font-size:13px;line-height:1.6;color:#5d5d5d">${t}</p>`;
const section = (title, body) =>
  `<div style="padding:48px 0 0"><h3 style="margin:0 0 16px;font-size:22px;font-weight:500;line-height:1.4">${esc(title)}</h3>${body}</div>`;
const image = (src, alt, w = 860) => `<img src="${esc(jpg(src, w))}" alt="${esc(alt)}" style="width:100%;display:block">`;
const infoTable = (rows) =>
  '<table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.6">' +
  rows
    .map(
      ([k, v]) =>
        `<tr><th style="width:30%;text-align:left;vertical-align:top;font-weight:500;padding:10px 8px;border-top:1px solid #c4c4c4;border-bottom:1px solid #c4c4c4">${esc(k)}</th>` +
        `<td style="padding:10px 8px;border-top:1px solid #c4c4c4;border-bottom:1px solid #c4c4c4">${esc(v).replace(/\n/g, '<br>')}</td></tr>`,
    )
    .join('') +
  '</table>';

function sizeChartHtml(cat) {
  return sizeChartsFor(cat)
    .map((c) => {
      const cell = 'padding:8px 4px;border-bottom:1px solid #c4c4c4;text-align:center';
      return (
        `<p style="margin:16px 0 8px;font-size:14px;font-weight:500">${esc(c.title)}</p>` +
        '<table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.5">' +
        `<tr>${[c.rowHeader ?? '사이즈', ...c.columns].map((h) => `<th style="${cell};border-top:1px solid #000;font-weight:500">${esc(h)}</th>`).join('')}</tr>` +
        c.rows.map((r) => `<tr>${[r.size, ...r.cells.map(formatCell)].map((v) => `<td style="${cell}">${esc(v)}</td>`).join('')}</tr>`).join('') +
        '</table>' +
        note([...c.notes, `출처: ${c.source.label} (${c.source.checked} 확인)`].map(esc).join('<br>'))
      );
    })
    .join('');
}

/** 색상마다 값이 다른 표기(코치 가방의 소재·치수). 같으면 한 줄, 다르면 색상별로 적는다 */
function specByColour(variants, label) {
  const per = variants
    .map((v) => [colourOf(v), (v.specs ?? []).filter((s) => s.label === label).flatMap((s) => s.values).join(', ')])
    .filter(([, text]) => text);
  if (!per.length) return '';
  const texts = uniq(per.map(([, t]) => t));
  if (texts.length === 1) return texts[0];
  return texts.map((t) => `${per.filter(([, x]) => x === t).map(([c]) => c).join(' · ')}: ${t}`).join('\n');
}

const customsEstimate = (p, goodsValueKrw, shippingKrw) =>
  estimateCustoms({
    goodsValueKrw,
    internationalShippingKrw: shippingKrw ?? 0,
    usdKrwRate: customsRate.rate,
    category: p.category,
    ckftaEligible: p.origin_country === 'CA',
  }).totalTaxKrw;

function customsHtml(p, prices, shippingKrw) {
  const est = (krw) => customsEstimate(p, krw, shippingKrw);
  const [lo, hi] = [est(Math.min(...prices)), est(Math.max(...prices))];
  const amount =
    hi === 0
      ? '한 점만 주문하시면 관세·부가세 면제가 예상됩니다.'
      : lo === hi
        ? `한 점 기준 예상 관세·부가세는 약 ${won(hi)}입니다.`
        : `한 점 기준 예상 관세·부가세는 옵션에 따라 ${lo === 0 ? '면제' : `약 ${won(lo)}`}에서 약 ${won(hi)}까지입니다.`;
  return (
    para('판매가에는 한국 관세·부가세가 포함되어 있지 않습니다. 과세 대상이면 통관할 때 받으시는 분이 납부하십니다.') +
    para(`<b style="font-weight:600">${amount}</b>`) +
    note(
      `${kstDate()} 기준, 1달러 ${customsRate.rate.toLocaleString('ko-KR')}원으로 계산한 예상 금액입니다. 실제 세액은 통관 시점의 환율로 확정됩니다.<br>` +
        `${CUSTOMS_ESTIMATE_NOTICE}<br>` +
        '물품 가격이 미화 150달러 이하면 관세와 부가세가 면제됩니다. 이 기준에 국제 배송비는 넣지 않습니다.<br>' +
        '같은 날 같은 분께 도착하는 상품은 합산해 과세될 수 있습니다.' +
        (p.origin_country === 'CA' ? '<br>캐나다산이라 한-캐나다 FTA로 관세는 0%가 예상되며, 부가세 10%는 부과됩니다.' : ''),
    )
  );
}

function coloursHtml(variants) {
  const cell = (v) =>
    v
      ? `<td style="width:50%;padding:0 4px 20px;vertical-align:top">${image(v.cardImage, colourOf(v), 430)}<p style="margin:8px 0 0;font-size:14px">${esc(colourOf(v))}<br><span style="font-size:13px;color:#5d5d5d">${esc(v.color)}</span></p></td>`
      : '<td style="width:50%"></td>';
  const rows = [];
  for (let i = 0; i < variants.length; i += 2) rows.push(`<tr>${cell(variants[i])}${cell(variants[i + 1])}</tr>`);
  return section(
    `컬러 ${variants.length}가지`,
    `<table style="width:100%;border-collapse:collapse">${rows.join('')}</table>` +
      note('색상명은 공식몰 표기입니다. 화면 설정에 따라 실제 색과 다르게 보일 수 있습니다.'),
  );
}

/** 검색에 잡히는 글자 — 상품명(한글·영문)과 소개 문단, 특징 표. 이미지가 있든 없든 똑같이 넣는다 */
function textHtml(cat, names, variants) {
  const d = cat.details;
  const head =
    `<div style="padding:32px 0 24px;text-align:center"><p style="margin:0 0 8px;font-size:14px;color:#5d5d5d">${esc(names.brand)}</p>` +
    `<h2 style="margin:0;font-size:26px;font-weight:500;line-height:1.35">${esc(names.ko)}</h2>` +
    `<p style="margin:8px 0 0;font-size:14px;color:#5d5d5d">${esc(names.en)}</p></div>`;
  const story = (d?.description ?? '').split(/\n+/).map((t) => t.trim()).filter(Boolean).map((t) => para(esc(formal(t)))).join('');
  // 영문이 남은 줄은 옮기지 않은 값이다 — 스튜디오와 같이 한글이 있는 것만 싣는다
  const hasKo = (t) => /[가-힣]/.test(t);
  const groups = (d?.groups ?? [])
    .map((g) => ({ label: g.label, values: g.values.filter(hasKo) }))
    .filter((g) => g.values.length && hasKo(g.label));
  const specs = (variants[0].specs ?? []).filter((s) => !['소재', '치수'].includes(s.label));
  const features = groups.length ? groups : variants.length === 1 ? specs : [];
  const fit = d?.fit && hasKo(d.fit.label ?? '') ? `${d.fit.label}${d.fit.text && hasKo(d.fit.text) ? ` — ${formal(d.fit.text)}` : ''}` : '';
  const featureRows = [...(fit ? [['핏', fit]] : []), ...features.map((g) => [g.label, g.values.map(formal).join('\n')])];
  return { head, story, features: featureRows.length ? section('제품 특징', infoTable(featureRows)) : '' };
}

/** 우리 상세페이지 이미지가 없는 상품 — 같은 내용(소개·사진·특징·색상)을 글과 사진으로 채운다 */
function introHtml(cat, names, variants) {
  const { head, story, features } = textHtml(cat, names, variants);
  const photos = uniq(variants[0].detailImages?.length ? variants[0].detailImages : [variants[0].cardImage]);
  return (
    head +
    image(photos[0], altOf(names, `${colourOf(variants[0])} 상품 사진`)) +
    (story ? `<div style="padding:32px 0 0">${story}</div>` : '') +
    photos.slice(1, 8).map((src, i) => `<div style="padding:8px 0 0">${image(src, altOf(names, `${colourOf(variants[0])} 상품 사진 ${i + 2}`))}</div>`).join('') +
    features +
    (variants.length > 1 ? coloursHtml(variants) : '')
  );
}

const altOf = (names, what) => `${names.brand} ${names.ko} ${what}`;

/**
 * 스튜디오가 뽑은 상세 이미지(상세이미지/export/<slug>)를 사이트 폴더로 옮기고 주소를 돌려준다.
 * 이미지에 박힌 판매가·예상 세액이 지금 값과 다르면 null — 틀린 가격을 올리지 않는다.
 */
async function studioPages(p, cat, prices, shippingKrw) {
  const dir = join(ROOT, '상세이미지', 'export', p.slug, 'smartstore_860');
  let m;
  try {
    m = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  } catch {
    warn(p.slug, '스튜디오 상세 이미지가 없다 — 상세이미지/scripts/export.py 로 뽑아야 한다');
    return null;
  }
  const span = (xs) => [Math.min(...xs), Math.max(...xs)];
  const now = span(prices);
  const tax = span(prices.map((krw) => customsEstimate(p, krw, shippingKrw)));
  if (`${m.priceSpan}` !== `${now}` || `${m.taxSpan}` !== `${tax}`) {
    warn(p.slug, `상세 이미지의 금액이 지금과 다르다(이미지 ${m.priceSpan} · 세액 ${m.taxSpan} / 지금 ${now} · ${tax}) — 이미지를 쓰지 않았다. 다시 뽑을 것`);
    return null;
  }
  if (m.brokenImages?.length) {
    warn(p.slug, '상세 이미지에 깨진 사진이 있다 — 쓰지 않았다');
    return null;
  }
  const out = join(ROOT, 'public', 'images', 'smartstore', p.slug);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  return Promise.all(
    m.pieces.map(async (name) => {
      const file = name.replace(/\.jpg$/, '.webp');
      await sharp(join(dir, name)).webp({ quality: 85, effort: 5 }).toFile(join(out, file));
      return `/images/smartstore/${p.slug}/${file}`;
    }),
  );
}

async function detailHtml(p, cat, { names, variants, sizes, prices, originText, material, care, shippingKrw, asGuide }) {
  const pages = DETAIL_PAGES[p.slug]?.map((x) => x.src) ?? [];
  // 상세페이지 이미지의 컬러 칸은 앞의 8색까지만 그린다. 엑셀의 색상과 다르면 전체 목록을 이어 붙인다
  const drawn = cat.variants.slice(0, 8).map((v) => v.color);
  const sameColours = drawn.length === variants.length && variants.every((v) => drawn.includes(v.color));
  const text = textHtml(cat, names, variants);
  const studio = await studioPages(p, cat, prices, shippingKrw);
  const withText = (srcs) =>
    text.head +
    (text.story ? `<div style="padding:0 0 32px">${text.story}</div>` : '') +
    srcs.map((src, i) => image(src, altOf(names, `상세 이미지 ${i + 1}`))).join('') +
    text.features;
  const intro = studio
    ? withText(studio)
    : pages.length
      ? withText(pages) + (sameColours ? '' : coloursHtml(variants))
      : introHtml(cat, names, variants);
  const chart = sizeChartHtml(cat);
  const measures = specByColour(variants, '치수');
  const facts = [
    ['제품 소재', material],
    ['색상', variants.map(colourBoth).join(', ')],
    ['치수', measures || (sizes.length ? sizes.join(', ') : '원사이즈')],
    ['제조자', p.manufacturer],
    ['제조국', originText],
    ['세탁방법 및 취급시 주의사항', care],
    ['품질보증기준', '관련 법 및 소비자분쟁해결기준에 따름'],
    ['A/S 책임자와 전화번호', `RICKY 고객센터 ${config.asPhone}\n${asGuide}`],
  ].filter(([, v]) => v);
  return (
    `<div style="max-width:860px;margin:0 auto;${FONT}">${intro}` +
    (chart ? section('사이즈', chart) : '') +
    section('상품 정보', infoTable(facts)) +
    section(
      '배송',
      para('주문이 확인되면 캐나다 공식 스토어에서 RICKY가 직접 구매하고, 택·시리얼·봉제 상태를 사진으로 기록한 뒤 출고합니다.') +
        para('캘거리에서 주 3회 항공으로 출고하며, 출고일 기준 영업일 7~14일 안에 도착합니다. 통관 일정과 항공편 사정에 따라 달라질 수 있습니다.') +
        note('주문하실 때 개인통관고유부호(P로 시작하는 13자리)가 필요합니다. 받는 분의 성명·연락처·통관부호가 일치해야 통관이 늦어지지 않습니다.'),
    ) +
    section('관세·부가세', customsHtml(p, prices, shippingKrw)) +
    section(
      '교환·반품',
      infoTable([
        ['신청 기간', '수령일로부터 7일 이내'],
        ['상품 하자·오배송', DEFECT_WINDOW],
        ['단순 변심·사이즈·색상 교환', '국제 배송비와 반송비를 고객님이 부담하십니다. 금액은 이 페이지의 반품·교환 안내에 적혀 있습니다.'],
        ['교환 방법', EXCHANGE_AS_REORDER],
      ]) +
        note(
          'RICKY는 캐나다 공식 스토어에서 상품을 직접 구매해 판매하는 독립 사업자입니다. 각 브랜드의 공식 수입사·총판·대리점이 아니며, 브랜드와 직접적인 제휴 관계는 없습니다. 국제 배송 중 발생한 파손·분실에 대한 1차 책임은 RICKY가 집니다.',
        ),
    ) +
    '<div style="height:48px"></div></div>'
  );
}

// ── 상품 → 엑셀 행 ─────────────────────────────────────────────────────────
const CARE_FALLBACK = '제품에 부착된 라벨의 세탁 표시를 따라 주십시오.';
const listings = [];
for (const p of products) {
  const cat = catalogBySlug.get(p.slug);
  if (config.hold?.[p.slug]) {
    exclude(p, `등록 보류 — ${config.hold[p.slug]}`);
    continue;
  }
  if (!slugs && config.registered?.[p.slug]) {
    exclude(p, `이미 등록함 — ${config.registered[p.slug]}`);
    continue;
  }
  if (p.status === 'archived') {
    exclude(p, '보관 처리한 상품');
    continue;
  }
  if (!cat) {
    exclude(p, '카탈로그에 없음 — 대표 이미지가 없어 네이버가 거부한다');
    continue;
  }
  const originText = countryLabel(p.origin_country) ?? p.origin_note ?? originNoteFor(p.brands?.slug, p.origin_country) ?? '';

  // Skip combinations never linked to any supplier listing: the official store does not sell them
  // (e.g. seeded size 14 on colors that only come up to 12). They would only widen the price range.
  // Discontinued ones go too: they never come back, so they would just be dead choices.
  const live = (variantsByProduct.get(p.id) ?? []).filter((v) => {
    const seen = (v.supplier_listings ?? []).filter((l) => l.last_success_at);
    return v.price_krw > 0 && seen.length && (v.purchasable || seen.some((l) => l.active && l.availability !== 'discontinued'));
  });
  if (!live.some((v) => v.purchasable)) {
    exclude(p, '지금 살 수 있는 옵션이 없음 — 네이버는 재고 있는 옵션이 하나는 있어야 받는다');
    continue;
  }
  const missing = [!originText && '제조국', !p.material && !specByColour(cat.variants, '소재') && '소재'].filter(Boolean);
  if (missing.length) {
    exclude(p, `고시 필수 항목 없음 — ${missing.join(' · ')}`);
    continue;
  }

  const sizeOf = (v) => catalogSize(v.size, cat.sizes);
  const colorOrder = cat.variants.map((v) => v.color);
  const colorKo = new Map(cat.variants.map((v) => [v.color, colourOf(v)]));
  const unknownColour = uniq(live.filter((v) => !colorKo.has(v.color)).map((v) => v.color));
  if (unknownColour.length) warn(p.slug, `카탈로그에 없는 색상은 뺀다: ${unknownColour.join(', ')}`);
  const vs = live
    .filter((v) => colorKo.has(v.color))
    .sort(
      (a, b) =>
        colorOrder.indexOf(a.color) - colorOrder.indexOf(b.color) || cat.sizes.indexOf(sizeOf(a)) - cat.sizes.indexOf(sizeOf(b)),
    );

  // 옵션 값은 고객이 읽는 문구이자 주문 엑셀을 SKU 로 되돌리는 열쇠다 — 겹치면 안 된다
  // 사이즈가 하나뿐인 상품(가방 ONE SIZE 등)은 사이즈를 빼고 색상만 쓴다
  const oneSize = new Set(vs.map(sizeOf)).size <= 1;
  const colourOfSku = new Map(vs.map((v) => [v.sku, v.color]));
  const sizeOfSku = new Map(vs.map((v) => [v.sku, sizeOf(v)]));
  const options = dedupeOptions(
    vs.map((v) => ({
      sku: v.sku,
      label: cleanText([colorKo.get(v.color), oneSize ? null : sizeOf(v)].filter(Boolean).join(' ')),
      priceKrw: v.price_krw,
      purchasable: v.purchasable,
      checkedAt: (v.supplier_listings ?? []).map((l) => l.last_success_at).filter(Boolean).sort().at(-1) ?? null,
    })),
  );
  if (options.length < vs.length) warn(p.slug, `같은 옵션 문구 ${vs.length - options.length}개를 합쳤다`);
  const priced = priceOptions(options);
  if (!priced) {
    exclude(p, '옵션 가격 차이가 네이버 한도(판매가 ±50%)를 넘음 — 색상별로 나눠 등록해야 한다');
    continue;
  }
  if (priced.dropped.length) warn(p.slug, `가격 한도(±50%)를 벗어난 품절 옵션 ${priced.dropped.length}개를 뺐다`);
  const { base, options: opts } = priced;
  if (opts.length > config.maxOptions) {
    exclude(p, `옵션 ${opts.length}개 — 상한(${config.maxOptions}) 초과, 색상별로 나눠야 한다`);
    continue;
  }
  const buyable = opts.filter((o) => o.purchasable);
  const lowest = Math.min(...buyable.map((o) => o.priceKrw));
  if (base !== lowest) warn(p.slug, `살 수 있는 최저가는 ${lowest}원이지만 옵션가 ±50% 규칙 때문에 판매가를 ${base}원으로 둔다`);
  const stock = opts.map((o) => (o.purchasable ? config.stockPerOption : 0));

  // 엑셀에 남은 색상만, 살 수 있는 색상부터 — 대표 사진이 품절 색상이면 안 된다
  const inExcel = new Set(opts.map((o) => colourOfSku.get(o.sku)));
  const canBuy = new Set(buyable.map((o) => colourOfSku.get(o.sku)));
  const variants = cat.variants
    .filter((v) => inExcel.has(v.color))
    .sort((a, b) => Number(canBuy.has(b.color)) - Number(canBuy.has(a.color)))
    // 공식몰이 같은 색을 두 철자로 적은 경우(Atlantic Navy · Atlantic Nvy) 한 번만 보인다
    .filter((v, i, all) => all.findIndex((x) => colourOf(x) === colourOf(v)) === i);
  const usedSizes = new Set(opts.map((o) => sizeOfSku.get(o.sku)));
  const sizes = oneSize && /one ?size|^os$|free/i.test([...usedSizes][0] ?? '') ? [] : cat.sizes.filter((x) => usedSizes.has(x));

  const cards = uniq(variants.map((v) => v.cardImage));
  if (!cards.length) {
    exclude(p, '대표 이미지 없음');
    continue;
  }
  // 색상이 적으면 첫 색상의 다른 각도 사진으로 추가 이미지를 채운다 (최대 9장)
  const extra = uniq([...cards.slice(1), ...(variants[0].detailImages ?? [])]).filter((x) => x !== cards[0]).slice(0, 9);

  const brandKo = p.brands?.name ?? cat.brand ?? '';
  const nameKo = cleanText(config.names[p.slug]?.ko ?? koProductName(p.name));
  const nameEn = cleanText(config.names[p.slug]?.en ?? p.name);
  // 수입산 코드를 쓰면 네이버가 수입사를 필수로 요구한다. 수입사를 정하기 전에는 전부 「상세설명에 표시」 —
  // 상세설명의 상품 정보 표에 제조국(또는 나열 표기)이 들어간다.
  const countryCode = config.importer && p.origin_country ? config.originCode.countries[p.origin_country] : '';
  if (config.importer && p.origin_country && !countryCode) warn(p.slug, `원산지 나라 코드 없음 (${p.origin_country}) — 상세설명 표시로 낸다`);
  const originCode = countryCode || config.originCode.fallback;

  const shippingKrw = p.shipping_krw ?? cat.shippingKrw ?? null;
  const shipTpl = shippingKrw != null ? config.shippingTemplate[String(shippingKrw)] ?? '' : '';
  if (!shipTpl) {
    exclude(p, `배송비 템플릿 없음 (배송비 ${shippingKrw ?? '미정'}원)`);
    continue;
  }
  const care = config.careKo?.[p.slug] ?? p.care ?? CARE_FALLBACK;
  if (!p.care) warn(p.slug, '취급주의가 비어 있어 「라벨의 세탁 표시를 따라 주십시오」로 적었다');
  // 코치처럼 색상마다 소재가 다르면 색상별 표기가 상품 하나의 소재보다 정확하다
  const material = specByColour(variants, '소재') || p.material;
  for (const [k, v] of [['소재', material], ['취급주의', care]]) if (!/[가-힣]/.test(v)) warn(p.slug, `${k}가 영어로만 되어 있다: ${v.slice(0, 60)}`);

  const code = p.id.replace(/-/g, '').slice(0, 20);
  const asGuide = config.asGuide.join('\n');
  listings.push({
    kids: p.gender === 'kids',
    code,
    options: { slug: p.slug, options: Object.fromEntries(opts.map((o) => [o.label, o.sku])) },
    row: {
      A: code,
      // 설정 파일의 slug 지정이 이긴다 — 규칙이 틀린 상품만 거기 적는다
      B: config.categoryCode[p.slug] || categoryFor({ slug: p.slug, name: p.name, brandSlug: p.brands?.slug, gender: p.gender, category: p.category }),
      C: listingName(brandKo, nameKo, nameEn, audienceLabel(p)),
      D: '신상품',
      E: base,
      J: config.vatType,
      K: '관부가세 미포함',
      L: stock.reduce((a, b) => a + b, 0),
      M: '조합형',
      N: oneSize ? '색상' : '색상/사이즈',
      O: opts.map((o) => o.label).join(','),
      P: opts.map((o) => o.priceKrw - base).join(','),
      Q: stock.join(','),
      W: jpg(cards[0], 1000),
      X: extra.map((c) => jpg(c, 1000)).join('\n'),
      Y: await detailHtml(p, cat, {
        names: { brand: brandKo, ko: nameKo, en: nameEn },
        variants, sizes, originText, material, care, shippingKrw, asGuide,
        prices: buyable.map((o) => o.priceKrw),
      }),
      Z: brandKo,
      AA: p.manufacturer ?? '',
      AD: originCode,
      AE: countryCode ? config.importer : '',
      AF: 'N',
      AG: originCode === config.originCode.direct ? originText.slice(0, 100) : '',
      AH: 'Y',
      AI: shipTpl,
      AZ: fitWords(nameKo, 50),
      BA: fitWords(nameEn, 50),
      BC: cleanText(p.manufacturer),
      BE: config.asPhone,
      BF: asGuide.slice(0, 1000),
      BG: config.sellerNote,
    },
  });
}

// ── 파일 쓰기 ──────────────────────────────────────────────────────────────
await mkdir(outDir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
async function writeExcel(kind, items) {
  if (!items.length) return;
  const base = join(outDir, `RICKY-스마트스토어-${kind}-${stamp}`);
  await writeFile(`${base}.rows.json`, JSON.stringify(items.map((x) => x.row)), 'utf8');
  await writeFile(`${base}-옵션맵.json`, `${JSON.stringify(Object.fromEntries(items.map((x) => [x.code, x.options])), null, 2)}\n`, 'utf8');
  execFileSync('python3', ['-I', join(ROOT, 'scripts', 'smartstore-xlsx.py'), template, `${base}.rows.json`, `${base}.xlsx`], {
    stdio: 'inherit',
  });
  await rm(`${base}.rows.json`);
  console.log(`상품 ${items.length}개 · 옵션 ${items.reduce((n, x) => n + Object.keys(x.options.options).length, 0)}개 → ${base}.xlsx`);
}
if (slugs) {
  await writeExcel('지정상품', listings);
} else {
  await writeExcel('등록', listings.filter((x) => !x.kids));
  await writeExcel('아동', listings.filter((x) => x.kids));
}
if (excluded.length) {
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const path = join(outDir, `RICKY-스마트스토어-제외목록-${stamp}.csv`);
  // BOM 이 없으면 엑셀이 한글을 깨뜨린다
  await writeFile(path, `\ufeff${[['브랜드', '상품', '이유', 'slug'], ...excluded.map((x) => [x.brand, x.name, x.reason, x.slug])].map((r) => r.map(q).join(',')).join('\r\n')}\r\n`, 'utf8');
  console.log(`뺀 상품 ${excluded.length}개 → ${path}`);
}
if (!customsRate.effectiveDate) warnings.unshift(`(전체) 관세청 고시환율이 등록되지 않아 예상 세액을 기준값 ${customsRate.rate}원으로 계산했다`);
if (warnings.length) console.log(`\n확인할 것 ${warnings.length}건:\n  ${warnings.join('\n  ')}`);
