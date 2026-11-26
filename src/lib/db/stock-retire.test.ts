import { describe, expect, it } from 'vitest';
import { planListingCleanup, type ActiveListing, type ObservedListing } from './stock-retire';

const NOW = new Date('2026-11-10T08:00:00.000Z');
const T = '2026-11-10T04:44:01.000Z';
const URL = 'https://arcteryx.com/ca/en/shop/womens/atom-sl-hoody-9511';

const listing = (id: string, variant: string, color: string, over: Partial<ActiveListing> = {}): ActiveListing => ({
  id,
  variant_id: variant,
  product_url: URL,
  last_success_at: '2026-10-14T03:17:00.000Z',
  color,
  ...over,
});
const seen = (variant: string, over: Partial<ObservedListing> = {}): ObservedListing => ({
  variant_id: variant,
  product_url: URL,
  last_checked_at: T,
  ...over,
});

describe('planListingCleanup', () => {
  it('읽은 페이지에 없는 색상은 그 페이지를 읽은 시각으로 단종 처리한다', () => {
    const plan = planListingCleanup({
      active: [listing('a', 'v-black-m', 'Black'), listing('b', 'v-gone-m', 'Euphoria')],
      observed: [seen('v-black-m')],
      collectedUrls: new Set([URL]),
      now: NOW,
    });
    expect(plan.discontinue).toEqual([{ id: 'b', at: new Date(T).toISOString(), why: 'colour' }]);
    expect(plan.deactivate).toEqual([]);
  });

  it('색상은 그대로인데 사이즈만 빠지면 size 로 적는다', () => {
    const plan = planListingCleanup({
      active: [listing('a', 'v-black-m', 'Black'), listing('b', 'v-black-xxl', 'Black')],
      observed: [seen('v-black-m')],
      collectedUrls: new Set([URL]),
      now: NOW,
    });
    expect(plan.discontinue.map((d) => [d.id, d.why])).toEqual([['b', 'size']]);
  });

  it('같은 주소의 옛 회차에만 보인 옵션도 최신 회차에 없으면 단종이다', () => {
    const plan = planListingCleanup({
      active: [listing('a', 'v1', 'Black'), listing('b', 'v2', 'Red')],
      observed: [seen('v1'), seen('v2', { last_checked_at: '2026-11-09T22:00:00.000Z' })],
      collectedUrls: new Set([URL]),
      now: NOW,
    });
    expect(plan.discontinue.map((d) => d.id)).toEqual(['b']);
  });

  it('같은 페이지를 읽는 몇 분 사이의 시각 차이는 같은 회차로 본다', () => {
    const plan = planListingCleanup({
      active: [listing('a', 'v1', 'Black'), listing('b', 'v2', 'Red')],
      observed: [seen('v1'), seen('v2', { last_checked_at: '2026-11-10T04:43:10.000Z' })],
      collectedUrls: new Set([URL]),
      now: NOW,
    });
    expect(plan.discontinue).toEqual([]);
  });

  it('수집은 됐지만 옵션과 하나도 안 맞은 주소(랄프로렌 사이즈 누락)는 건드리지 않는다', () => {
    /* 단종으로 적으면 고객 화면에 없는 품절이 생긴다 — 우리 수집기가 못 읽은 것이다 */
    const polo = 'https://www.ralphlauren.ca/x/638619.html';
    const plan = planListingCleanup({
      active: [listing('p', 'v-polo', 'Polo Black', { product_url: polo, last_success_at: '2026-09-04T04:17:00.000Z' })],
      observed: [],
      collectedUrls: new Set([polo]),
      now: NOW,
    });
    expect(plan).toEqual({ discontinue: [], deactivate: [] });
  });

  it('옵션이 다른 주소에서 관측되면 옛 주소 리스팅을 끈다', () => {
    const old = 'https://outlet.arcteryx.com/ca/en/shop/mens/alpha-sl-jacket-0287';
    const plan = planListingCleanup({
      active: [listing('old', 'v1', 'Black', { product_url: old })],
      observed: [seen('v1')],
      collectedUrls: new Set([URL]),
      now: NOW,
    });
    expect(plan.deactivate).toEqual([{ id: 'old', why: 'superseded' }]);
  });

  it('수집 대상이 아니고 7일 넘게 성공이 없으면 방치로 끈다', () => {
    const gone = 'https://www.canadagoose.com/ca/en/pr/freestyle-crew-vest-2054M.html';
    const plan = planListingCleanup({
      active: [listing('g', 'v9', 'Black', { product_url: gone, last_success_at: '2026-10-14T06:14:00.000Z' })],
      observed: [],
      collectedUrls: new Set(),
      now: NOW,
    });
    expect(plan.deactivate).toEqual([{ id: 'g', why: 'abandoned' }]);
  });

  it('최근에 성공했거나 한 번도 성공 못 한 미수집 주소는 남긴다 — 하루 쉰 것일 수 있다', () => {
    const other = 'https://nobis.com/products/x';
    const plan = planListingCleanup({
      active: [
        listing('recent', 'v1', 'Black', { product_url: other, last_success_at: '2026-11-08T00:00:00.000Z' }),
        listing('never', 'v2', 'Black', { product_url: other, last_success_at: null }),
      ],
      observed: [],
      collectedUrls: new Set(),
      now: NOW,
    });
    expect(plan).toEqual({ discontinue: [], deactivate: [] });
  });
});
