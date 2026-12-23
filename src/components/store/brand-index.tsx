'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import type { BrandEntry } from '@/lib/catalog';
import { brandHref } from '@/lib/nav';
import { cn } from '@/lib/utils/cn';

/**
 * 홈 브랜드 목록. 이름을 크게 세우고, 올리면 오른쪽 사진이 그 브랜드의 상품으로 바뀐다.
 * 어떤 브랜드가 몇 점 있는지가 한눈에 보인다 — 흐르는 로고 띠는 알려 주는 것이 없었다.
 *
 * 다른 브랜드에 올리면 나머지는 옅어진다. 글자를 옅게 하는 것은 올리고 있는 동안뿐이고
 * 그때도 #767676(4.54:1)이라 읽힌다. 사진은 넓은 화면에만 있고, 좁은 화면은 목록만 남긴다.
 */
export function BrandIndex({ brands }: { brands: BrandEntry[] }) {
  const [active, setActive] = useState(0);

  return (
    <div className="grid gap-8 lg:grid-cols-[7fr_5fr]">
      <ul className="group/list border-b border-outline">
        {brands.map((b, i) => (
          <li key={b.slug} className="border-t border-outline">
            <Link
              href={brandHref(b.slug)}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              className="flex items-baseline justify-between py-3 text-index text-ink transition-colors
                         duration-[var(--motion-quick)] group-hover/list:text-[#767676] hover:!text-ink"
            >
              {b.label}
              <span data-numeric className="text-label text-muted-text">
                {b.count}
                <span className="sr-only">개</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="relative hidden min-h-[480px] overflow-hidden bg-plate lg:block">
        {brands.map((b, i) => (
          <div
            key={b.slug}
            className={cn(
              'absolute inset-0 isolate bg-plate transition-opacity duration-[var(--motion-cut)] ease-out',
              i === active ? 'opacity-100' : 'opacity-0',
            )}
          >
            <Image
              src={b.imageUrl}
              alt=""
              fill
              sizes="(max-width: 1023px) 1px, 42vw"
              className="object-cover object-[50%_15%] mix-blend-multiply"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
