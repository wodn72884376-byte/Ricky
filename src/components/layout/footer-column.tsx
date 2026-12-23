import Link from 'next/link';

/**
 * 푸터 링크 묶음. 모바일은 접히고, 태블릿부터는 펼친 채 고정이다.
 *
 * 같은 목록을 두 벌 두고 CSS 로 하나만 보인다. `<details>` 를 넓은 화면에서 강제로 펴는
 * 방법은 브라우저마다 다르고, 자바스크립트로 펴면 첫 화면이 한 번 출렁인다.
 */
export function FooterColumn({
  heading,
  links,
}: {
  heading: string;
  links: { label: string; href: string }[];
}) {
  const list = (
    <ul className="flex flex-col">
      {links.map((link) => (
        <li key={link.label}>
          <Link
            href={link.href}
            className="flex min-h-11 items-center text-label text-paper no-underline hover:underline"
          >
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <details className="group border-t border-paper/25 last-of-type:border-b md:hidden">
        <summary className="flex h-[var(--size-tap-nav)] cursor-pointer list-none items-center justify-between text-product font-medium text-paper [&::-webkit-details-marker]:hidden">
          {heading}
          <span aria-hidden="true" className="relative block size-3">
            <span className="absolute inset-x-0 top-1/2 h-px bg-paper" />
            <span className="absolute inset-y-0 left-1/2 w-px bg-paper group-open:hidden" />
          </span>
        </summary>
        <div className="pb-3">{list}</div>
      </details>
      <nav aria-label={heading} className="hidden md:block">
        <h2 className="mb-1 text-meta text-paper/70">{heading}</h2>
        {list}
      </nav>
    </>
  );
}
