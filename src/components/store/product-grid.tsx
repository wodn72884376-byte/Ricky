import { cn } from '@/lib/utils/cn';
import { modelShotSlots } from '@/lib/model-card-shots';
import { ProductCard, type ProductCardProps } from './product-card';

/**
 * 상품 그리드 한 벌. 목록·검색·BEST·홈이 같은 열 수와 간격을 쓴다 (DESIGN.md §5).
 * 우리 착용 컷을 어느 칸에 놓을지도 여기서 정한다 — 한 줄에 한 장까지다 (`model-card-shots.ts`).
 */
export const GRID =
  'grid grid-cols-2 gap-x-2 gap-y-8 md:grid-cols-3 md:gap-x-3 md:gap-y-12 lg:grid-cols-4 2xl:grid-cols-5';

export function ProductGrid({
  products,
  lead = false,
  priorityCount = 0,
  className,
}: {
  products: (ProductCardProps & { id: string })[];
  /** 첫 상품을 2×2 로 */
  lead?: boolean;
  /** 첫 화면에 보이는 카드 수 — 이만큼은 미루지 않고 받는다 */
  priorityCount?: number;
  className?: string;
}) {
  const slots = modelShotSlots(products);
  return (
    <div className={cn(GRID, className)}>
      {products.map((product, i) => (
        <ProductCard
          key={product.id}
          {...product}
          lead={lead && i === 0}
          useModelShot={slots.has(i)}
          priority={i < priorityCount}
        />
      ))}
    </div>
  );
}
