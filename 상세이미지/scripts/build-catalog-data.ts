/**
 * 상세페이지 스튜디오용 상품 데이터 생성.
 *
 *   cd ~/스마일리키 && npx tsx 상세이미지/scripts/build-catalog-data.ts
 *
 * 원본은 스토어와 같은 `src/lib/catalog.generated.ts` 다 (npm run catalog:import 결과).
 * 카탈로그를 다시 만들었으면 이 스크립트도 다시 돌린다.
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
import { CUSTOMS_USD_KRW } from '../../src/lib/checkout';
import { shippingKrwOf } from '../../src/lib/catalog';
import { packagingFor } from '../../src/lib/packaging';
import { originNoteFor } from '../../src/lib/disclosure';

const HERE = dirname(fileURLToPath(import.meta.url));
const STUDIO = join(HERE, '..');
const PUBLIC = join(STUDIO, '..', 'public');

const BRAND_KO: Record<string, string> = {
  arcteryx: '아크테릭스',
  coach: '코치',
  polo: '폴로 랄프로렌',
  lululemon: '룰루레몬',
  'canada-goose': '캐나다구스',
  nobis: '노비스',
  tumi: '투미',
};

const GENDER_KO: Record<string, string> = { men: '남성', women: '여성', unisex: '남녀공용', kids: '키즈' };
const CATEGORY_KO: Record<string, string> = { outerwear: '아우터', top: '상의', bottom: '하의', bag: '가방', shoes: '신발', accessory: '액세서리' };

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
    usdKrwRate: CUSTOMS_USD_KRW,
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
    usdKrwRate: CUSTOMS_USD_KRW,
    shippingIncluded: true,
    shippingEstimated: p.shippingKrw == null,
  };
}

const out = CATALOG.map((p) => {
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
if (missingImages.length) {
  console.log(`  ⚠ 파일이 없는 이미지 ${missingImages.length}개 (첫 5개):`);
  missingImages.slice(0, 5).forEach((m) => console.log('    ' + m));
}
