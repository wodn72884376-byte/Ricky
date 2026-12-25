import { hasStripeEnv } from '@/lib/env';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Container } from '@/components/layout/container';
import { ProductRail } from '@/components/store/product-rail';
import { ProductDisclosureTable } from '@/components/store/product-disclosure-table';
import { ProductSpecs } from '@/components/store/product-specs';
import { ProductDetails } from '@/components/store/product-details';
import { ProductDetailPage } from '@/components/store/product-detail-page';
import { ProductPackaging } from '@/components/store/product-packaging';
import { ProductSizeChart } from '@/components/store/product-size-chart';
import { sizeChartsFor } from '@/lib/size-charts';
import { AloFabricCompare, AloFitGuide } from '@/components/store/alo-guide';
import { aloFabricOf, aloShowsFit } from '@/lib/alo-guide';
import { ProductMain, type ColorView } from './product-main';
import { loadWishedKeys } from './wished';
import { productMetadata } from '@/lib/seo';
import { allProducts, byBrand, priceOf, shippingKrwOf, toCardProps, type CatalogProduct } from '@/lib/catalog';
import type { PricedVariant } from '@/lib/live-price';
import { storeProduct, storeProducts, visibleColours } from '@/lib/store-catalog.server';
import { loadCustomsRate } from '@/lib/customs-rate.server';
import { CUSTOMS_ESTIMATE_NOTICE, estimateCustoms } from '@/lib/customs';
import { formatKrw } from '@/lib/money';

/**
 * 상품 상세. 첫 화면(사진 + 구매 패널)은 `product-main.tsx`, 그 아래는 설명 · 상세 이미지 ·
 * 사이즈표 · 고시 · 같은 브랜드 순서다. 상품 정보 고시에 모르는 값을 채우지 않는다.
 */

export function generateStaticParams() {
  return allProducts().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<'/products/[slug]'>) {
  const { slug } = await params;
  const p = await storeProduct(slug);
  // 없는 상품이면 페이지가 notFound() 를 부르지만 메타데이터는 그 전에 만들어진다
  if (!p) return { title: '상품을 찾을 수 없습니다' };
  // 검색·공유용 제목·설명·대표 주소·공유 사진 (src/lib/seo.ts). 단종 색상의 옛 가격이 `부터` 로 나가지 않게 보이는 색만 넘긴다
  return productMetadata({ ...p, variants: (await visibleColours(p)).map((i) => p.variants[i]!) }, undefined);
}

export default async function ProductPage({ params }: PageProps<'/products/[slug]'>) {
  const { slug } = await params;
  const product = await storeProduct(slug);
  if (!product) notFound();
  // 결제 키 유무·찜·`?color=` 가 요청마다 다르다
  await connection();
  const sizeCharts = sizeChartsFor(product);
  // 공식몰에서 살 수 있는 색상. 첫 번째로 연다 — 브라우저에서 고르면 가격이 바뀌며 깜빡인다
  const visible = await visibleColours(product);

  /*
    이미 찜한 조합. **기다리지 않는다** (2026-12-19) — 로그인 상태에서 Supabase 를 서너 번
    다녀오는 조회라 여기서 await 하면 상품을 누른 뒤 화면이 몇 초 늦게 떴다. 약속째 넘기고
    찜 버튼만 Suspense 로 뒤에 채운다. 실패하면 빈 배열이라 버튼이 "찜하기"로 보일 뿐이다 (`wished.ts`).
  */
  const wishedKeys = loadWishedKeys(slug);

  // 상품마다 정해진 고정 금액이다 — 추정이 아니라 이 상품의 배송비다.
  const shippingKrw = shippingKrwOf(product);
  const { rate: usdKrwRate } = await loadCustomsRate();
  // 코치는 소재가 다르면 값이 다르다. 색상마다 계산해 넘기고 화면은 고르기만 한다.
  const retail = product.krRetailKrw;
  const priced = (priceKrw: number) => ({
    priceKrw,
    discount: retail && retail > priceKrw ? Math.round((1 - priceKrw / retail) * 100) : null,
    taxNote: taxNote(product, priceKrw, shippingKrw, usdKrwRate),
  });
  const colors: ColorView[] = product.variants.map((variant: PricedVariant) => ({
    ...priced(priceOf(product, variant)),
    sizes: variant.sizePricesKrw
      ? Object.fromEntries(Object.entries(variant.sizePricesKrw).map(([size, krw]) => [size, priced(krw)]))
      : undefined,
  }));
  const related = (await storeProducts(byBrand(product.brandSlug)))
    .filter((p) => p.slug !== product.slug && !p.soldOut)
    .slice(0, 6)
    .map(toCardProps);

  return (
    <>
      <ProductMain
        product={product}
        colors={colors}
        shippingKrw={shippingKrw}
        initialVisible={visible}
        wishedKeys={wishedKeys}
        hasSizeChart={sizeCharts.length > 0}
        stripeEnabled={hasStripeEnv()}
      />

      <Container as="section">
      {/* 설명 — 좌측 이름, 우측 본문. 레퍼런스와 같은 2단 구성 */}
      <section className="mt-20 grid gap-8 border-t border-outline pt-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-16">
        <h2 className="text-editorial font-medium">{product.name}</h2>
        <div className="max-w-[var(--measure-prose)] text-body leading-relaxed text-ink">
          {/* TODO(content): 상품 설명은 아직 없다. 지어내지 않고 사실만 둔다. */}
          <p>
            캐나다 공식 스토어에서 직접 구매한 {product.brand} {product.name}입니다.
            {visible.length > 1 && ` 색상은 ${visible.map((i) => product.variants[i]!.colorKo).join(', ')} 중에서 선택하실 수 있습니다.`}
          </p>
          <p className="mt-4">
            출고 전 실물 택과 시리얼, 사이즈 라벨, 봉제 상태를 빠짐없이 촬영해 기록하며,
            구매 인보이스를 함께 동봉해 발송합니다.
          </p>
        </div>
      </section>

      {/* 우리 모델 착용 컷으로 만든 상세페이지 — 만든 상품만. 없으면 섹션을 만들지 않는다 */}
      <ProductDetailPage slug={product.slug} name={`${product.brand} ${product.name}`} />

      {/* 공식몰 상품 상세 — 상품 단위 (아크테릭스) */}
      <ProductDetails product={product} />

      {/* 포장 — 공식 패키지를 그대로 보내는 상품만 (캐나다구스). 없으면 섹션을 만들지 않는다 */}
      <ProductPackaging product={product} />
      {/* 사이즈표 — 공식 출처로 확인한 상품만. 없으면 섹션을 만들지 않는다 */}
      {sizeCharts.length > 0 && <ProductSizeChart charts={sizeCharts} />}
      {aloShowsFit(product) && <AloFitGuide />}
      {(() => {
        const fabric = aloFabricOf(product);
        return fabric ? <AloFabricCompare current={fabric} /> : null;
      })()}

      {/* 상품 사양 — 선택한 색상 기준 (코치). 법정 고시 표보다 위에 둔다 */}
      <ProductSpecs specs={product.variants.map((v) => v.specs ?? [])} firstColor={visible[0] ?? 0} />

      <ProductDisclosureTable product={product} />

      {related.length > 0 && (
        <section className="mt-20 border-t border-outline pt-10">
          <ProductRail title="같은 브랜드" description="" products={related} />
        </section>
      )}

      {/* 후기는 구매 확인된 것만 존재한다. 없으면 섹션을 통째로 비운다 (docs/PDP-TEMPLATE.md §5) */}
      <section className="mt-20 border-t border-outline pt-8">
        <h2 className="text-editorial font-medium">후기</h2>
        <p className="mt-3 text-body text-muted-text">아직 등록된 후기가 없습니다.</p>
      </section>

      <p className="mt-16 max-w-[var(--measure-prose)] text-meta leading-relaxed text-muted-text">
        RICKY는 캐나다 공식 온라인 및 오프라인 스토어에서 상품을 직접 구매해 판매하는 독립 사업자입니다.
        각 브랜드의 공식 수입사·총판·대리점이 아니며, 브랜드와 직접적인 제휴 관계는 없습니다.
      </p>
    </Container>
    </>
  );
}

/** 예상 세액 한 문장. 통관할 때 확정되므로 언제나 `예상` 이고, 색·아이콘으로 강조하지 않는다 (§12-9) */
function taxNote(product: CatalogProduct, priceKrw: number, shippingKrw: number, usdKrwRate: number): string {
  const customs = estimateCustoms({
    goodsValueKrw: priceKrw,
    internationalShippingKrw: shippingKrw,
    usdKrwRate,
    category: product.category,
    ckftaEligible: product.originCountry === 'CA',
  });
  if (customs.dutyFree) return `한 점 기준 면제 예상. ${CUSTOMS_ESTIMATE_NOTICE}`;
  const amount = `약 ${formatKrw(customs.totalTaxKrw)} 예상, 통관 시 별도 납부`;
  // 관세만 0%이고 부가세 10%는 부과된다 — "완전 면세"로 읽히지 않게 쓴다
  const note = customs.ckftaApplied ? `${amount} (캐나다 원산지로 관세 면제, 부가세만 부과)` : amount;
  return `${note}. ${CUSTOMS_ESTIMATE_NOTICE}`;
}
