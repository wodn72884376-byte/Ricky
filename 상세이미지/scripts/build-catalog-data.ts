/**
 * 상세페이지 스튜디오용 상품 데이터 생성.
 *
 *   cd ~/스마일리키 && npx tsx 상세이미지/scripts/build-catalog-data.ts
 *
 * 상품 정보는 스토어와 같은 `src/lib/catalog.generated.ts` 다 (npm run catalog:import 결과).
 * **판매가·배송비·정발가는 DB(`store_variants`)에서 읽어 덮어쓴다** (2026-12-25). 카탈로그 파일의 값은 만들 때
 * 값이라 262개 중 215개가 실제 판매가·배송비와 달랐고, 그대로 이미지에 박혔다. 스토어 화면과 같은 함수를 쓴다.
 * DB 를 못 읽으면 멈춘다 — 옛 가격으로 만들지 않는다. 가격이 바뀌었으면 이 스크립트부터 다시 돌리고 내보낸다.
 *
 * 규칙 (CLAUDE.md):
 *   - 원가(cadCents·costKrw)·마진·환율 원가는 내보내지 않는다 (규칙 1). 판매가(원화 단일가)와 국내 정발가만 넣는다.
 *   - 관세 예상액은 스토어 상품 상세와 같은 estimateCustoms() + shippingKrwOf() 로 계산한다 (규칙 3).
 *   - 원산지는 카탈로그 값만 쓴다. null 이면 null 그대로 둔다 — 브랜드로 추정하지 않는다 (규칙 5).
 */
import { writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../../src/lib/catalog.generated';
import { estimateCustoms } from '../../src/lib/customs';
import { countryLabel } from '../../src/lib/customs/country';
import { shippingKrwOf } from '../../src/lib/catalog';
import { kstDate, pickCustomsRate } from '../../src/lib/customs-rate';
import { buildLivePriceIndex, dropStalePrices, withLivePrice, type LivePriceRow, type PricedVariant } from '../../src/lib/live-price';
import { buildStockIndex, visibleIndexes, type StockStatusRow } from '../../src/lib/stock-visibility';
import { adminClient, dbUnreachable, loadEnv } from '../../scripts/db-env.mjs';
import { packagingFor } from '../../src/lib/packaging';
import { originNoteFor } from '../../src/lib/disclosure';

const HERE = dirname(fileURLToPath(import.meta.url));
const STUDIO = join(HERE, '..');
const PUBLIC = join(STUDIO, '..', 'public');

const BRAND_KO: Record<string, string> = {
  arcteryx: '아크테릭스',
  alo: '알로 요가',
  coach: '코치',
  polo: '폴로 랄프로렌',
  lululemon: '룰루레몬',
  'canada-goose': '캐나다구스',
  nobis: '노비스',
  tumi: '투미',
};

const GENDER_KO: Record<string, string> = { men: '남성', women: '여성', unisex: '남녀공용', kids: '키즈' };
const CATEGORY_KO: Record<string, string> = { outerwear: '아우터', top: '상의', bottom: '하의', bag: '가방', shoes: '신발', accessory: '액세서리' };

// 이 파일은 CommonJS 로 풀려 최상위 await 를 못 쓴다
async function main() {
  await loadEnv();
  const db = adminClient();
  /** 1000줄씩 끝까지 읽는다. 원가 칸이 없는 것만 읽는다 (규칙 1) */
  async function readAll<T>(view: string, columns: string, order: string[], where: (q: any) => any = (q) => q): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += 1000) {
      let q = where(db.from(view).select(columns));
      for (const o of order) q = q.order(o);
      const { data, error } = await q.range(from, from + 999);
      if (error) dbUnreachable(`${view} 조회`, error);
      rows.push(...((data ?? []) as T[]));
      if ((data ?? []).length < 1000) return rows;
    }
  }
  type RawPrice = Omit<LivePriceRow, 'slug'> & { products: { slug: string } | null };
  const liveRows: LivePriceRow[] =
    (await readAll<RawPrice>('store_variants', 'color, size, price_krw, shipping_krw, kr_retail_krw, purchasable, products!inner(slug)', ['variant_id']))
      .flatMap(({ products, ...row }) => (products ? [{ ...row, slug: products.slug }] : []));
  /*
   * 게시 전 상품은 뷰에 없다. 스마트스토어에는 게시 전에 올리므로 이 상품들이야말로 실제 가격이 필요하다.
   * 등록 엑셀(scripts/smartstore-excel.mjs)과 같은 표·같은 판정으로 읽는다. 원가 칸은 고르지 않는다.
   */
  const inView = new Set(liveRows.map((row) => row.slug));
  const { data: windowRow } = await db.from('settings').select('value').eq('key', 'stock_sell_window').maybeSingle();
  const hours = Number((windowRow?.value as { hours?: unknown } | null)?.hours);
  const sellSince = Date.now() - (hours > 0 ? hours : 48) * 3_600_000;
  type RawDraft = {
    color: string | null; size: string | null; price_krw: number | null; stock_type: string;
    products: { slug: string; status: string; shipping_krw: number | null; kr_retail_krw: number | null };
    supplier_listings: { active: boolean; availability: string; last_success_at: string | null }[] | null;
  };
  const drafts = await readAll<RawDraft>(
    'product_variants',
    'color, size, price_krw, stock_type, products!inner(slug, status, shipping_krw, kr_retail_krw), supplier_listings(active, availability, last_success_at)',
    ['id'],
    (q) => q.eq('active', true).neq('products.status', 'active'),
  );
  for (const v of drafts) {
    if (inView.has(v.products.slug)) continue;
    liveRows.push({
      slug: v.products.slug, color: v.color, size: v.size, price_krw: v.price_krw,
      shipping_krw: v.products.shipping_krw, kr_retail_krw: v.products.kr_retail_krw,
      purchasable: v.stock_type === 'on_demand' && (v.supplier_listings ?? []).some(
        (l) => l.active && ['in_stock', 'low_stock'].includes(l.availability) && !!l.last_success_at && new Date(l.last_success_at).getTime() > sellSince,
      ),
    });
  }
  const prices = buildLivePriceIndex(liveRows);
  const stock = buildStockIndex(await readAll<StockStatusRow>('store_stock_status', 'slug, product_status, color, sellable, checked', ['slug', 'color']));
  const { data: fxRows, error: fxError } = await db.from('fx_rates').select('rate, effective_date').eq('pair', 'USD/KRW').eq('source', 'customs_notice');
  if (fxError) dbUnreachable('고시환율 조회', fxError);
  /** 관세청 고시환율 — 스토어 세액 안내와 같은 값 */
  const usdKrwRate = pickCustomsRate(fxRows ?? [], kstDate()).rate;
  const noPrice = CATALOG.filter((p) => !prices.has(p.slug)).map((p) => p.slug);
  /** 스토어와 같은 금액. 살 수 없는 색상에 남은 옛 판매가는 버린다(대표가로 읽힌다) */
  const PRICED = CATALOG.map((p) => dropStalePrices(withLivePrice(p, prices), visibleIndexes(p.slug, p.variants, stock)));

  const missingImages: string[] = [];
  /** 스토어 경로(/images/...)를 스튜디오 경로(images/...)로. 스튜디오의 images 는 public/images 심볼릭 링크다 */
  function img(p: string): string {
    if (!existsSync(join(PUBLIC, p))) missingImages.push(p);
    return p.replace(/^\//, '');
  }

  type Customs = ReturnType<typeof estimateCustoms>;
  function customsOf(p: (typeof CATALOG)[number], priceKrw: number) {
    const c: Customs = estimateCustoms({
      goodsValueKrw: priceKrw,
      internationalShippingKrw: shippingKrwOf(p),
      usdKrwRate,
      category: p.category,
      ckftaEligible: p.originCountry === 'CA',
    });
    return {
      dutyFree: c.dutyFree,
      dutyKrw: c.dutyKrw,
      vatKrw: c.vatKrw,
      totalTaxKrw: c.totalTaxKrw,
      appliedDutyRate: c.appliedDutyRate,
      ckftaApplied: c.ckftaApplied,
      usdKrwRate,
      shippingIncluded: true,
      shippingEstimated: p.shippingKrw == null,
    };
  }

  const out = PRICED.map((p) => {
    // 스토어 상품 상세의 '포장' 섹션과 같은 판단(src/lib/packaging.ts). 대상이 아니면 null
    const pack = packagingFor(p);
    return {
      slug: p.slug,
      brand: p.brand,
      brandSlug: p.brandSlug,
      brandKo: BRAND_KO[p.brandSlug] ?? p.brand,
      name: p.name,
      gender: p.gender,
      genderKo: GENDER_KO[p.gender] ?? '',
      category: p.category,
      categoryKo: CATEGORY_KO[p.category] ?? p.category,
      originCountry: p.originCountry,
      originLabel: countryLabel(p.originCountry),
      /** 제조국을 모를 때 고시 표에 쓰는 나열 문구 (스토어 고시 표와 같은 값). 표시용 — 관세에는 안 쓴다 */
      originNote: countryLabel(p.originCountry) ? null : (p.originNote ?? originNoteFor(p.brandSlug, p.originCountry)),
      /** 대표 판매가(원화 단일가). 색상별로 다르면 variants[].priceKrw */
      priceKrw: p.priceKrw,
      /** 국내 정발가. 판매가보다 높을 때만 (스토어 할인율 표시와 같은 조건) */
      krRetailKrw: p.krRetailKrw && p.krRetailKrw > p.priceKrw ? p.krRetailKrw : null,
      ckfta: p.originCountry === 'CA',
      material: p.material,
      care: p.care,
      manufacturer: p.manufacturer,
      weightG: p.weightG ?? null,
      details: p.details ?? null,
      officialUrl: p.officialUrl,
      sizes: p.sizes,
      variants: p.variants.map((v) => ({
        color: v.color,
        colorKo: v.colorKo,
        cardImage: img(v.cardImage),
        detailImages: v.detailImages.map(img),
        modelImages: (v.modelImages ?? []).map(img),
        specs: v.specs ?? null,
        priceKrw: v.priceKrw ?? p.priceKrw,
        /** 색상별 값이 다르면(코치) 그 값으로 계산한 예상 세액 */
        customs: v.priceKrw != null && v.priceKrw !== p.priceKrw ? customsOf(p, v.priceKrw) : null,
      })),
      packaging: pack && {
        body: pack.body,
        images: pack.images.map((i) => ({ ...i, src: img(i.src) })),
        source: pack.source,
      },
      /** 판매가 + 이 상품 배송비 기준 예상치 (스토어 상품 상세와 같은 계산) */
      customs: customsOf(p, p.priceKrw),
    };
  });

  const generatedAt = new Date().toISOString().slice(0, 10);
  const js =
    `/* 생성 파일 — 직접 고치지 말 것. scripts/build-catalog-data.ts 로 다시 만든다. (${generatedAt}) */\n` +
    `window.RICKY_CATALOG_GENERATED_AT = ${JSON.stringify(generatedAt)};\n` +
    `window.RICKY_CATALOG = ${JSON.stringify(out)};\n`;
  writeFileSync(join(STUDIO, 'js', 'catalog-data.js'), js);

  console.log(`상품 ${out.length}개 → js/catalog-data.js`);
  console.log(`  포장 섹션 ${out.filter((p) => p.packaging).length} · 공식몰 상세 있음 ${out.filter((p) => p.details).length} · 원산지 있음 ${out.filter((p) => p.originCountry).length} · 무게 있음 ${out.filter((p) => p.weightG).length}`);
  console.log(`  판매가·배송비: DB 기준 ${out.length - noPrice.length}개 · 고시환율 ${usdKrwRate}원`);
  const bySize = PRICED.filter((p) => (p.variants as PricedVariant[]).some((v) => v.sizePricesKrw));
  for (const p of bySize) {
    const open = p.variants.flatMap((v) => [...(prices.get(p.slug)?.colors.get(v.color)?.values() ?? [])]).filter((c) => c.purchasable).map((c) => c.priceKrw);
    console.log(`  사이즈별 값 ${p.slug}: 대표 ${p.priceKrw} · 살 수 있는 칸 ${[...new Set(open)].sort((a, b) => a - b).join('/') || '없음'}`);
  }
  if (noPrice.length) console.log(`  ⚠ DB 에 판매가가 없어 카탈로그 파일의 가격을 쓴 상품 ${noPrice.length}개: ${noPrice.join(', ')}`);
  if (missingImages.length) {
    console.log(`  ⚠ 파일이 없는 이미지 ${missingImages.length}개 (첫 5개):`);
    missingImages.slice(0, 5).forEach((m) => console.log('    ' + m));
  }
}

void main();
