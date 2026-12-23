import Image from 'next/image';
import type { CatalogProduct } from '@/lib/catalog';
import { packagingFor } from '@/lib/packaging';

/**
 * 상품 상세 '포장' — 브랜드 공식 패키지를 그대로 보내는 상품만 (src/lib/packaging.ts).
 *
 * 다른 상세 섹션과 같은 2단(좌 제목 · 우 본문)이다. 사진은 공식몰 원본 크기(248px)를
 * 넘기지 않는다 — 원본이 작아 키우면 흐려진다. 그림자·반경 없음(DESIGN.md §4·§6).
 */
export function ProductPackaging({ product }: { product: CatalogProduct }) {
  const p = packagingFor(product);
  if (!p) return null;

  return (
    <section className="mt-20 grid gap-8 border-t border-outline pt-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-16">
      <h2 className="text-editorial font-medium text-ink">포장</h2>

      <div className="max-w-[var(--measure-prose)]">
        <p className="text-label leading-relaxed text-ink">{p.body}</p>

        <div className="mt-6 grid max-w-[520px] grid-cols-2 gap-4">
          {p.images.map((img) => (
            <Image
              key={img.src}
              src={img.src}
              alt={img.alt}
              width={img.width}
              height={img.height}
              sizes="(min-width: 768px) 248px, 50vw"
              className="h-auto w-full max-w-[248px]"
            />
          ))}
        </div>

        <p className="mt-4 text-meta text-muted-text">
          사진 출처: {p.source.label}.{' '}
          <a href={p.source.url} target="_blank" rel="noopener noreferrer" className="text-ink underline underline-offset-4">
            원문 보기
          </a>
        </p>
      </div>
    </section>
  );
}
