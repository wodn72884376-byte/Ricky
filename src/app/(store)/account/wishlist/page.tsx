import Image from 'next/image';
import Link from 'next/link';
import { Container } from '@/components/layout/container';
import { Button, ButtonLink } from '@/components/ui/button';
import { findProduct } from '@/lib/catalog';
import { formatKrw } from '@/lib/money';
import { createClient } from '@/lib/supabase/server';
import { colorOf, type WishItem } from '@/lib/wishlist';
import { removeWish } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: '찜한 상품' };

/**
 * 찜한 상품 (docs/IA.md §3).
 *
 * 로그인 확인은 `../layout.tsx` 가 끝냈다. 소유자 확인은 RLS `wishlists_self_all` 이 한다 —
 * `customer_id` 를 여기서 다시 비교하지 않는다.
 *
 * **한 줄은 옵션이다** — 상품이 아니라 (색상 · 사이즈). 이 브랜드에서 기다리는 대상이
 * 그것이기 때문이다 (src/lib/wishlist.ts 주석 참조).
 *
 * 사진·브랜드·색상 한국어 표기는 **카탈로그 파일**에서, 가격과 재고는 **`store_variants`**
 * 에서 온다. 스토어가 아직 파일로 그려지기 때문이고, DB 조회로 갈아탈 때 이 함수만 바뀐다.
 */

const LIMIT = 100;

/** 비어 있음과 못 읽음을 구분한다 — 장애를 "찜이 없어요"로 덮지 않는다 (§12-8). */
type Result = { ok: true; items: WishItem[] } | { ok: false };

async function loadWishlist(): Promise<Result> {
  try {
    const supabase = await createClient();

    const { data: rows, error } = await supabase
      .from('wishlists')
      .select('variant_id, created_at')
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (error || !rows) return { ok: false };
    if (rows.length === 0) return { ok: true, items: [] };

    const ids = rows.map((r) => r.variant_id);

    /*
      옵션은 뷰로만 읽는다. `product_variants` 는 원가 컬럼 때문에 고객 롤에 닫혀 있다
      (20260830000011). 뷰는 게시된 상품만 내보내므로 **게시가 내려간 옵션은 여기서 사라진다** —
      찜은 남아 있지만 보여줄 것이 없는 상태이고, 그게 맞다. 못 사는 것을 팔 것처럼 두지 않는다.
    */
    const { data: variants, error: vErr } = await supabase
      .from('store_variants')
      // 셀렉트 문자열은 한 줄이어야 한다. 이어 붙이면 타입 추론이 리터럴을 잃는다.
      .select('variant_id, product_id, size, color, price_krw, purchasable')
      .in('variant_id', ids);
    if (vErr) return { ok: false };
    if (!variants || variants.length === 0) return { ok: true, items: [] };

    const { data: products, error: pErr } = await supabase
      .from('products')
      .select('id, slug')
      .in('id', [...new Set(variants.map((v) => v.product_id))]);
    if (pErr) return { ok: false };

    const slugById = new Map((products ?? []).map((p) => [p.id, p.slug]));
    const order = new Map(ids.map((id, i) => [id, i]));

    const items: WishItem[] = [];
    for (const v of variants) {
      const slug = slugById.get(v.product_id);
      if (!slug) continue;
      const product = findProduct(slug);
      // 카탈로그에 없는 상품은 건너뛴다. 사진 없는 줄을 그리느니 없는 편이 낫다.
      if (!product) continue;
      const chosen = colorOf(product, v.color ?? '');
      if (!chosen) continue;

      items.push({
        variantId: v.variant_id,
        slug,
        brand: product.brand,
        name: product.name,
        color: v.color ?? chosen.color,
        colorKo: chosen.colorKo,
        size: v.size ?? '',
        imageUrl: chosen.cardImage,
        imageAlt: `${product.brand} ${product.name} ${chosen.colorKo}`,
        priceKrw: v.price_krw,
        purchasable: v.purchasable === true,
      });
    }

    // 담은 순서(최신 우선)를 지킨다. `in()` 은 순서를 보장하지 않는다.
    items.sort((a, b) => (order.get(a.variantId) ?? 0) - (order.get(b.variantId) ?? 0));
    return { ok: true, items };
  } catch {
    // Supabase 미설정·네트워크 장애. 여기서 던지면 화면이 통째로 500이 된다.
    return { ok: false };
  }
}

export default async function WishlistPage() {
  const result = await loadWishlist();

  return (
    <Container as="section" className="py-12 lg:py-16">
      <h1 className="text-headline font-medium">찜한 상품</h1>

      {!result.ok ? (
        <Unavailable />
      ) : result.items.length === 0 ? (
        <Empty />
      ) : (
        <>
          <p className="mt-2 text-meta text-muted-text">
            <span data-numeric>{result.items.length}</span>개 · 선택하신 색상과 사이즈 조합으로 저장됩니다.
          </p>

          <ul className="mt-8 border-t border-outline">
            {result.items.map((item) => (
              <li
                key={item.variantId}
                className="flex items-start gap-4 border-b border-outline py-5 md:gap-6"
              >
                <Link
                  href={`/products/${item.slug}`}
                  className="relative aspect-[var(--aspect-product)] w-20 shrink-0 overflow-hidden bg-skeleton md:w-24"
                >
                  <Image
                    src={item.imageUrl}
                    alt={item.imageAlt}
                    fill
                    sizes="96px"
                    className="object-cover"
                  />
                </Link>

                <div className="min-w-0 flex-1">
                  <p className="text-meta text-muted-text">{item.brand}</p>
                  <Link
                    href={`/products/${item.slug}`}
                    className="mt-1 block text-product text-ink hover:underline"
                  >
                    {item.name}
                  </Link>
                  <p className="mt-1 text-meta text-muted-text">
                    {item.colorKo} · {item.size}
                  </p>
                  {/* 재고를 모르면 모른다고 쓴다 (DESIGN.md §14) */}
                  {!item.purchasable && (
                    <p className="mt-1 text-meta text-muted-text">재고를 확인하고 있습니다</p>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-3">
                  <p data-numeric className="text-product font-semibold text-ink">
                    {item.priceKrw === null ? '--' : formatKrw(item.priceKrw)}
                  </p>
                  <form action={removeWish}>
                    <input type="hidden" name="variantId" value={item.variantId} />
                    <Button type="submit" variant="ghost" size="sm">
                      삭제
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-8 max-w-[var(--measure-prose)] text-meta leading-relaxed text-muted-text">
            판매가 종료되었거나 게시가 중단된 옵션은 목록에 표시되지 않습니다. 찜 기록은 유지되므로
            다시 게시되면 목록에서 바로 확인하실 수 있습니다.
          </p>
        </>
      )}
    </Container>
  );
}

/** 빈 상태 — 부재를 설명하는 한 줄과 고스트 CTA 하나 (DESIGN.md §14). */
function Empty() {
  return (
    <div className="mt-10 max-w-[var(--measure-prose)]">
      <p className="text-body text-ink">아직 찜한 상품이 없습니다.</p>
      <p className="mt-2 text-meta text-muted-text">
        상품 상세 페이지에서 색상과 사이즈를 선택하시면 해당 조합을 그대로 저장해 두실 수 있습니다.
      </p>
      <div className="mt-8">
        <ButtonLink href="/shop" chevron>상품 둘러보기</ButtonLink>
      </div>
    </div>
  );
}

/** 조회 실패 — 비어 있다고 말하지 않는다. */
function Unavailable() {
  return (
    <div className="mt-10 max-w-[var(--measure-prose)]">
      <p className="text-body text-ink">찜한 상품을 불러오지 못했습니다.</p>
      <p className="mt-2 text-meta text-muted-text">
        일시적인 조회 오류이며 찜한 목록이 사라진 것은 아닙니다. 잠시 후 다시 시도해 주시기 바랍니다.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <ButtonLink href="/account/wishlist" chevron>다시 시도하기</ButtonLink>
        <ButtonLink href="/support">문의하기</ButtonLink>
      </div>
    </div>
  );
}
