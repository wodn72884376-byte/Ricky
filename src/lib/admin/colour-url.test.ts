import { describe, expect, it } from 'vitest';
import { colourIntakeUrl, listPriceMatches } from './colour-url';
import { findRegistered } from './intake';

describe('colourIntakeUrl', () => {
  it('폴로는 공식몰이 쓰는 dwvar{상품번호}_colorname 모양으로 만든다', () => {
    expect(
      colourIntakeUrl('polo', 'https://www.ralphlauren.ca/men-clothing/relaxed-fit-cable-knit-sweater-jacket/100103909.html?cgid=men-clothing', 'Hunter Navy'),
    ).toBe('https://www.ralphlauren.ca/men-clothing/relaxed-fit-cable-knit-sweater-jacket/100103909.html?dwvar100103909_colorname=Hunter%20Navy');
  });
  it('다른 브랜드·모양이 다른 주소는 만들지 않는다', () => {
    expect(colourIntakeUrl('lululemon', 'https://shop.lululemon.com/p/x/_/prod1', 'Black')).toBeNull();
    expect(colourIntakeUrl('polo', 'https://www.ralphlauren.ca/men', 'Black')).toBeNull();
  });
  it('만든 주소는 등록 화면이 "새 색상일 수 있는 주소" 로 본다 — 이미 등록된 상품으로 막지 않는다', () => {
    const url = colourIntakeUrl('polo', 'https://www.ralphlauren.ca/men-clothing/x/100103909.html', 'Hunter Navy')!;
    const registered = [{ slug: 's', name: 'n', urls: ['https://www.ralphlauren.ca/men-clothing/x/100103909.html?cgid=men-clothing'] }];
    expect(findRegistered(url, registered)).toBeNull();
  });
});


describe('listPriceMatches', () => {
  it('켜진 옵션의 원가 기준이 하나이고 공식몰 정가와 같아야 같은 상품의 색상으로 넣는다', () => {
    expect(listPriceMatches([{ active: true, cost_cad_cents: 79800 }], 79800).same).toBe(true);
    expect(listPriceMatches([{ active: true, cost_cad_cents: 79800 }], 69800).same).toBe(false);
    expect(listPriceMatches([{ active: true, cost_cad_cents: 79800 }, { active: true, cost_cad_cents: 69800 }], 79800).same).toBe(false);
    expect(listPriceMatches([{ active: true, cost_cad_cents: 79800 }], null).same).toBe(false);
  });
  it('켜진 옵션이 없으면 꺼 둔 옵션으로 본다 (실측: Sweater Jacket 은 기존 색상을 전부 껐다)', () => {
    expect(listPriceMatches([{ active: false, cost_cad_cents: 79800 }], 79800)).toEqual({ same: true, basis: [79800] });
    expect(listPriceMatches([{ active: true, cost_cad_cents: 69800 }, { active: false, cost_cad_cents: 79800 }], 79800).same).toBe(false);
    expect(listPriceMatches([], 79800)).toEqual({ same: false, basis: [] });
  });
});
