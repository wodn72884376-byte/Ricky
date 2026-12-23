import Image from 'next/image';
import { ALO_FABRICS, ALO_LENGTHS, ALO_RISES, type AloFabric, type AloFitCard } from '@/lib/alo-guide';

/**
 * 알로 상세의 핏 가이드(기장·라이즈)와 원단 비교 — 공식몰 THE FIT · COMPARE FABRICS 를 옮긴 것.
 * 다른 상세 섹션과 같은 2단(좌 제목 · 우 본문). 아이콘은 싣지 않는다(DESIGN.md §4 장식 아이콘 금지).
 */
export function AloFitGuide() {
  return (
    <section className="mt-20 grid gap-8 border-t border-outline pt-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-16">
      <h2 className="text-editorial font-medium text-ink">핏 가이드</h2>
      <div className="min-w-0 space-y-12">
        <FitRow title="기장" model={ALO_LENGTHS.model} cards={ALO_LENGTHS.cards} />
        <FitRow title="라이즈" model={ALO_RISES.model} cards={ALO_RISES.cards} />
      </div>
    </section>
  );
}

function FitRow({ title, model, cards }: { title: string; model: string; cards: AloFitCard[] }) {
  return (
    <div>
      <p className="text-label font-semibold text-ink">{title}</p>
      <p className="mt-1 text-meta text-muted">{model}</p>
      <ul className="mt-4 grid grid-cols-3 gap-4">
        {cards.map((c) => (
          <li key={c.name}>
            {c.image && (
              <div className="relative mb-3 aspect-[4/5] bg-skeleton">
                <Image src={c.image} alt={`${c.name} 착용 모습`} fill sizes="(min-width: 1024px) 20vw, 33vw" className="object-cover" />
              </div>
            )}
            <p className="text-body font-semibold text-ink">{c.name}</p>
            <p className="mt-1 text-body text-ink">{c.text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AloFabricCompare({ current }: { current: AloFabric['key'] }) {
  return (
    <section className="mt-20 grid gap-8 border-t border-outline pt-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-16">
      <h2 className="text-editorial font-medium text-ink">원단 비교</h2>
      <div className="min-w-0 overflow-x-auto">
        <ul className="grid min-w-[720px] grid-cols-4 gap-4">
          {ALO_FABRICS.map((f) => {
            const mine = f.key === current;
            return (
              <li key={f.key} className={mine ? 'border border-ink p-4' : 'border border-transparent p-4'}>
                {f.image && (
                  <div className="relative mb-4 aspect-[3/2] bg-skeleton">
                    <Image src={f.image} alt={`${f.name} 원단`} fill sizes="20vw" className="object-cover" />
                  </div>
                )}
                <p className="text-body font-semibold text-ink">
                  {f.name}
                  {mine && <span className="ml-2 text-meta font-normal text-muted">이 상품</span>}
                </p>
                <dl className="mt-3 space-y-3 text-body text-ink">
                  <Item label="소재감">{f.look}</Item>
                  <Item label="착용감">{f.feel.join(' · ')}</Item>
                  <Item label="핏">{f.fit}</Item>
                  <Item label="추천 활동">{f.where}</Item>
                </dl>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-outline pt-3">
      <dt className="text-meta text-muted">{label}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  );
}
