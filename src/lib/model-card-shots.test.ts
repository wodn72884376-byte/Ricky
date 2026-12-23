import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allProducts, toCardProps } from './catalog';
import { LIST_SHOTS, MODEL_SHOT_GAP, isListShot, modelShotSlots } from './model-card-shots';

const card = (has: boolean) => ({ modelShot: has ? {} : undefined });

describe('착용 컷 허용 목록', () => {
  it('적힌 컷은 모두 카탈로그에 있고 파일도 있다', () => {
    const known = allProducts()
      .flatMap((p) => p.variants)
      .flatMap((v) => v.modelCardImages ?? [])
      .filter(isListShot);
    expect(known).toHaveLength(LIST_SHOTS.size);
    for (const src of known) expect(existsSync(`public${src}`)).toBe(true);
  });

  it('카드 대표는 언제나 공식 사진이고 착용 컷은 허용된 것만 넘긴다', () => {
    for (const p of allProducts()) {
      const c = toCardProps(p);
      expect(c.imageUrl).not.toContain('-model-');
      if (c.modelShot) expect(isListShot(c.modelShot.src)).toBe(true);
    }
  });
});

describe('modelShotSlots', () => {
  /** 상품 번호 → 그 상품이 걸치는 줄 번호들. `lead` 면 첫 상품이 2×2 칸이다 */
  function rowsOf(i: number, cols: number, lead: boolean): number[] {
    if (!lead) return [Math.floor(i / cols)];
    if (cols === 2) return i === 0 ? [0, 1] : [2 + Math.floor((i - 1) / 2)];
    if (i === 0) return [0, 1];
    const side = cols - 2;
    if (i <= side * 2) return [Math.floor((i - 1) / side)];
    return [2 + Math.floor((i - 1 - side * 2) / cols)];
  }

  it.each([2, 3, 4, 5])('%i열에서 한 줄에 한 장을 넘지 않는다', (cols) => {
    const cards = Array.from({ length: 60 }, () => card(true));
    for (const lead of [false, true]) {
      const rows = [...modelShotSlots(cards)].flatMap((i) => rowsOf(i, cols, lead));
      expect(new Set(rows).size).toBe(rows.length);
    }
  });

  it('첫 칸은 비우고, 컷이 없는 상품은 건너뛴다', () => {
    const cards = [true, false, false, true, true].map(card);
    expect([...modelShotSlots(cards)]).toEqual([3]);
  });

  it('간격을 지켜 이어 놓는다', () => {
    const cards = Array.from({ length: 20 }, () => card(true));
    expect([...modelShotSlots(cards)]).toEqual([1, 1 + MODEL_SHOT_GAP, 1 + MODEL_SHOT_GAP * 2]);
  });
});
