'use client';

import { useState, useTransition } from 'react';
import { updateProductInline, type InlineField } from '@/app/admin/products/inline-actions';
import { competitorShippingKrw } from '@/lib/shipping';
import { storeMargin } from '@/lib/pricing';
import { formatKrw } from '@/lib/money';
import { cn } from '@/lib/utils/cn';

/**
 * 관리자 상품 목록의 고칠 수 있는 칸들 (운영자 요청 2026-11-16).
 *
 * 칸을 고치고 **Enter 또는 칸을 벗어나면** 저장한다. Esc 는 되돌린다. 저장 버튼을 따로 두지 않는다 —
 * 표에서 여러 상품을 차례로 고치는 화면이라 행마다 버튼이 있으면 눈이 버튼을 쫓는다.
 * 박스형 입력이라 Outline Strong(#949494) 보더다 (DESIGN.md §2).
 */

const INPUT =
  'h-9 rounded-ghost border border-outline-strong bg-paper px-2 text-meta text-ink ' +
  'transition-colors duration-[var(--motion-quick)] focus:border-ink disabled:opacity-40';

const commas = (n: number | null) => (n === null ? '' : n.toLocaleString('ko-KR'));
const num = (s: string) => {
  const v = s.replace(/[,\s원₩]/g, '');
  return v === '' || Number.isNaN(Number(v)) ? null : Number(v);
};

function useInline(
  id: string,
  field: InlineField,
  initial: string,
  format: (saved: string) => string = (s) => s,
  colour?: string,
) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [pending, start] = useTransition();

  const commit = () => {
    if (value.trim() === saved.trim()) return;
    start(async () => {
      const r = await updateProductInline(id, field, value, colour);
      if (r.ok) {
        const shown = format(r.value);
        setValue(shown);
        setSaved(shown);
        setMessage({ kind: 'ok', text: '저장했습니다' });
      } else {
        setMessage({ kind: 'error', text: r.message });
      }
    });
  };
  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
    if (e.key === 'Escape') {
      setValue(saved);
      setMessage(null);
    }
  };
  return { value, setValue, saved, commit, keys, pending, message };
}

function Note({ message, pending }: { message: { kind: 'ok' | 'error'; text: string } | null; pending: boolean }) {
  if (pending) return <p className="mt-1 text-meta text-muted-text">저장하는 중</p>;
  if (!message) return null;
  return (
    <p role={message.kind === 'error' ? 'alert' : 'status'} className={cn('mt-1 text-meta', message.kind === 'error' ? 'text-error' : 'text-muted-text')}>
      {message.text}
    </p>
  );
}

export function NameCell({ id, name }: { id: string; name: string }) {
  const f = useInline(id, 'name', name);
  return (
    <>
      <input
        aria-label="상품명"
        value={f.value}
        onChange={(e) => f.setValue(e.target.value)}
        onBlur={f.commit}
        onKeyDown={f.keys}
        disabled={f.pending}
        className={cn(INPUT, 'w-full min-w-[240px] text-product font-bold')}
      />
      <Note message={f.message} pending={f.pending} />
    </>
  );
}

export type FinanceRow = {
  id: string;
  category: string;
  brandSlug: string;
  /** 판매 중 옵션의 판매가. 색상마다 다르면 null 이고 range 가 찬다 */
  priceKrw: number | null;
  priceRange: [number, number] | null;
  /** 범위가 색상끼리만 다른지, 사이즈마다도 다른지 (rangeCause) */
  priceRangeBy?: 'colour' | 'option';
  costCadCents: number | null;
  costRange: [number, number] | null;
  costRangeBy?: 'colour' | 'option';
  shippingKrw: number | null;
  priceManual: boolean;
  /** 공식몰이 직접 세일이라고 한 색상 수와 최대 할인율. 없으면 null */
  sale: { colours: number; total: number; maxPct: number; listCad: number | null } | null;
  /**
   * 색상 한 줄이면 그 색상 이름. 판매가·원가는 그 색상 옵션만 고치고, 배송비는 상품 단위라 보여 주기만 한다.
   * (수정 화면의 색상별 가격 표 — colour-price-table.tsx)
   */
  colour?: string;
};

/**
 * 판매가 · 원가 · 배송비 · 순마진 네 칸. 한 컴포넌트인 이유 — 판매가를 고치는 **도중에** 마진이 따라 움직여야
 * 저장하기 전에 판단할 수 있다.
 */
export function FinanceCells({ row }: { row: FinanceRow }) {
  const price = useInline(row.id, 'price', commas(row.priceKrw), (s) => commas(num(s)), row.colour);
  const cost = useInline(row.id, 'cost', row.costCadCents === null ? '' : String(row.costCadCents / 100), undefined, row.colour);
  const ship = useInline(row.id, 'shipping', commas(row.shippingKrw), (s) => commas(num(s)));
  const [manual, setManual] = useState(row.priceManual);

  const p = row.priceRange ? null : num(price.value);
  const c = row.costRange ? null : num(cost.value);
  const sNum = num(ship.value);
  const margin =
    p !== null && c !== null
      ? storeMargin({
          priceKrw: p,
          // 배송비가 비어 있으면(무게 기준) 경쟁사식 구간으로 본다 — 판매가 공식과 같은 값이다
          shippingKrw: sNum ?? competitorShippingKrw(row.brandSlug, row.category, p),
          cadCents: Math.round(c * 100),
          category: row.category,
          brandSlug: row.brandSlug,
        })
      : null;

  const commitPrice = () => {
    if (price.value.trim() === price.saved.trim()) return;
    // 비우면 공식으로, 숫자를 넣으면 직접 정함
    setManual(price.value.trim() !== '');
    price.commit();
  };

  return (
    <>
      <td className="px-4 py-4 text-right">
        {row.priceRange ? (
          <Range lo={row.priceRange[0]} hi={row.priceRange[1]} unit="krw" by={row.priceRangeBy} href={`/admin/products/${row.id}/edit#colour-prices`} />
        ) : (
          <>
            <input
              aria-label="판매가(원)"
              inputMode="numeric"
              value={price.value}
              onChange={(e) => price.setValue(e.target.value)}
              onBlur={commitPrice}
              onKeyDown={price.keys}
              disabled={price.pending}
              placeholder="공식"
              data-numeric
              className={cn(INPUT, 'w-32 text-right font-bold')}
            />
            <p className="mt-1 text-meta text-muted-text">{manual ? '직접 정함 · 비우면 공식' : '공식'}</p>
            <Note message={price.message} pending={price.pending} />
          </>
        )}
      </td>
      <td className="px-4 py-4 text-right">
        {row.sale && <SaleNote sale={row.sale} />}
        {row.costRange ? (
          <Range lo={row.costRange[0]} hi={row.costRange[1]} unit="cad" by={row.costRangeBy} href={`/admin/products/${row.id}/edit#colour-prices`} />
        ) : (
          <>
            <div className="flex items-center justify-end gap-1">
              <span className="text-meta text-muted-text">CA$</span>
              <input
                aria-label="원가(CAD)"
                inputMode="decimal"
                value={cost.value}
                onChange={(e) => cost.setValue(e.target.value)}
                onBlur={cost.commit}
                onKeyDown={cost.keys}
                disabled={cost.pending}
                data-numeric
                className={cn(INPUT, 'w-24 text-right')}
              />
            </div>
            {margin && (
              <p data-numeric className="mt-1 text-meta text-muted-text">
                {formatKrw(margin.costKrw)}
              </p>
            )}
            <Note message={cost.message} pending={cost.pending} />
          </>
        )}
      </td>
      <td className="px-4 py-4 text-right">
        {row.colour !== undefined ? (
          // 배송비는 상품 단위다 — 색상 줄에서 고치면 다른 색상까지 바뀐다. 위 상품 정보에서 고친다
          <span data-numeric className="text-meta text-muted-text">
            {row.shippingKrw === null ? '무게 기준' : formatKrw(row.shippingKrw)}
          </span>
        ) : (
        <input
          aria-label="배송비(원)"
          inputMode="numeric"
          value={ship.value}
          onChange={(e) => ship.setValue(e.target.value)}
          onBlur={ship.commit}
          onKeyDown={ship.keys}
          disabled={ship.pending}
          placeholder="무게 기준"
          data-numeric
          className={cn(INPUT, 'w-28 text-right')}
        />
        )}
        <Note message={ship.message} pending={ship.pending} />
      </td>
      <td data-numeric className="px-4 py-4 text-right text-meta">
        {margin ? (
          <>
            {/* 목표에 못 미치면 수치만 세일 레드 — 행을 칠하지 않는다 (DESIGN.md §14 마진 미달) */}
            <p className={cn('font-bold', margin.rate < margin.targetRate - 0.005 ? 'text-sale' : 'text-ink')}>
              {margin.netKrw < 0 ? `−${formatKrw(-margin.netKrw)}` : formatKrw(margin.netKrw)}
            </p>
            <p className={cn(margin.rate < margin.targetRate - 0.005 ? 'font-bold text-sale' : 'text-muted-text')}>
              {(margin.rate * 100).toFixed(1)}%
              <span className="text-muted-text"> / 목표 {Math.round(margin.targetRate * 100)}%</span>
            </p>
          </>
        ) : (
          <span className="text-muted-text">{row.priceRange || row.costRange
            ? row.priceRangeBy === 'option' || row.costRangeBy === 'option' ? '옵션별' : '색상별'
            : '—'}</span>
        )}
      </td>
    </>
  );
}

/**
 * 공식몰 세일 표시. 판매가를 정할 때 "지금 원가가 세일가다"를 알아야 한다 — 세일이 끝나면 원가가 오른다.
 * 퍼센트에만 세일 레드를 쓴다 (DESIGN.md §2 Sale Red).
 */
function SaleNote({ sale }: { sale: NonNullable<FinanceRow['sale']> }) {
  const all = sale.colours >= sale.total;
  return (
    <p className="mb-1 whitespace-nowrap text-meta">
      <span className="font-bold text-sale">공식몰 세일 −{Math.round(sale.maxPct * 100)}%</span>
      <span className="text-muted-text">
        {all ? '' : ` · ${sale.colours}/${sale.total}색`}
        {sale.listCad !== null && ` · 정가 CA$${(sale.listCad / 100).toLocaleString('en-CA')}`}
      </span>
    </p>
  );
}

/**
 * 옵션마다 값이 다른 상품. 한 칸으로 고치면 세일 색상까지 덮이므로 수정 화면으로 보낸다.
 * 색상끼리만 다르면 "색상별", 한 색상 안에서 사이즈마다 다르면 "옵션별"이라고 쓴다(rangeCause).
 */
function Range({ lo, hi, unit, by = 'colour', href }: { lo: number; hi: number; unit: 'krw' | 'cad'; by?: 'colour' | 'option'; href: string }) {
  const f = (n: number) => (unit === 'krw' ? formatKrw(n) : `CA$${(n / 100).toLocaleString('en-CA')}`);
  return (
    <>
      <p data-numeric className="text-meta font-bold text-ink">
        {f(lo)}~{f(hi)}
      </p>
      <a href={href} className="mt-1 inline-block text-meta text-muted-text underline underline-offset-4 hover:text-ink">
        {by === 'option' ? '옵션별로 고치기' : '색상별로 고치기'}
      </a>
    </>
  );
}
