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
    expect(plan).toEqual({ discontinue: [], deactivate: [], unconfirm: [] });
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
    expect(plan).toEqual({ discontinue: [], deactivate: [], unconfirm: [] });
  });
});

describe('planListingCleanup — 공식몰 404 (2026-12-14)', () => {
  const ALO = 'https://www.aloyoga.com/en-ca/products/w5766r-7-8-high-waist-airlift-legging-dune-grass';
  const at404 = '2026-11-10T06:00:00.000Z';
  const alo = (id: string, over: Partial<ActiveListing> = {}) =>
    listing(id, `v-${id}`, 'Dune Grass', { product_url: ALO, last_success_at: '2026-11-10T05:00:00.000Z', ...over });

  it('404 가 그 주소의 마지막 소식이면 그 시각으로 단종이다', () => {
    const plan = planListingCleanup({
      active: [alo('xs'), alo('s')],
      observed: [],
      collectedUrls: new Set(),
      now: NOW,
      gone: new Map([[ALO, at404]]),
    });
    expect(plan.discontinue).toEqual([
      { id: 'xs', at: new Date(at404).toISOString(), why: 'gone' },
      { id: 's', at: new Date(at404).toISOString(), why: 'gone' },
    ]);
    expect(plan.deactivate).toEqual([]);
  });

  it('404 뒤에 같은 주소가 다시 읽혔으면 404 는 지난 일이다 — 단종하지 않는다', () => {
    const plan = planListingCleanup({
      active: [alo('xs')],
      observed: [seen('v-xs', { product_url: ALO, last_checked_at: '2026-11-10T07:00:00.000Z' })],
      collectedUrls: new Set([ALO]),
      now: NOW,
      gone: new Map([[ALO, at404]]),
    });
    expect(plan.discontinue).toEqual([]);
  });

  it('404 보다 뒤에 성공한 리스팅은 건드리지 않는다', () => {
    const plan = planListingCleanup({
      active: [alo('xs', { last_success_at: '2026-11-10T07:30:00.000Z' })],
      observed: [],
      collectedUrls: new Set(),
      now: NOW,
      gone: new Map([[ALO, at404]]),
    });
    expect(plan.discontinue).toEqual([]);
  });

  it('404 목록에 없는 주소는 예전 규칙 그대로다', () => {
    const plan = planListingCleanup({
      active: [listing('a', 'v-a', 'Black', { last_success_at: '2026-11-10T05:00:00.000Z' })],
      observed: [],
      collectedUrls: new Set(),
      now: NOW,
      gone: new Map([[ALO, at404]]),
    });
    expect(plan).toEqual({ discontinue: [], deactivate: [], unconfirm: [] });
  });
});

describe('planListingCleanup — 옵션을 못 읽은 페이지 (2026-12-16)', () => {
  const COACH = 'https://ca.coach.com/en/products/emily-shoulder-bag/CDW87.html';
  const at = '2026-11-10T06:00:00.000Z';
  const bag = (id: string, over: Partial<ActiveListing> = {}) =>
    listing(id, `v-${id}`, 'Silver/Black', { product_url: COACH, last_success_at: '2026-11-07T05:00:00.000Z', availability: 'in_stock', ...over });

  it('판매 가능으로 남은 리스팅을 미확인으로 내린다 — 단종이 아니다', () => {
    const plan = planListingCleanup({
      active: [bag('a'), bag('b', { availability: 'low_stock' })],
      observed: [],
      collectedUrls: new Set(),
      now: NOW,
      unreadable: new Map([[COACH, at]]),
    });
    expect(plan.unconfirm).toEqual([{ id: 'a', at: new Date(at).toISOString() }, { id: 'b', at: new Date(at).toISOString() }]);
    expect(plan.discontinue).toEqual([]);
    expect(plan.deactivate).toEqual([]);
  });

  it('이미 품절·단종·미확인이면 건드리지 않는다', () => {
    const plan = planListingCleanup({
      active: [bag('a', { availability: 'out_of_stock' }), bag('b', { availability: 'unknown' })],
      observed: [],
      collectedUrls: new Set(),
      now: NOW,
      unreadable: new Map([[COACH, at]]),
    });
    expect(plan).toEqual({ discontinue: [], deactivate: [], unconfirm: [] });
  });

  it('그 뒤에 다시 읽혔거나 성공했으면 지난 일이다', () => {
    const later = '2026-11-10T07:00:00.000Z';
    const reread = planListingCleanup({
      active: [bag('a')],
      observed: [seen('v-a', { product_url: COACH, last_checked_at: later })],
      collectedUrls: new Set([COACH]),
      now: NOW,
      unreadable: new Map([[COACH, at]]),
    });
    expect(reread.unconfirm).toEqual([]);
    const succeeded = planListingCleanup({
      active: [bag('a', { last_success_at: later })],
      observed: [],
      collectedUrls: new Set(),
      now: NOW,
      unreadable: new Map([[COACH, at]]),
    });
    expect(succeeded.unconfirm).toEqual([]);
  });
});

describe('planListingCleanup — 수집하는 컴퓨터가 둘 (2026-12-20)', () => {
  const OTHER = 'https://arcteryx.com/ca/en/shop/womens/atom-sl-hoody-9511?colour=2';
  it('다른 주소에서 본 뒤에 이 주소가 성공했으면 끄지 않는다', () => {
    const plan = planListingCleanup({
      active: [listing('a', 'v1', 'Black', { product_url: OTHER, last_success_at: '2026-11-10T07:00:00.000Z' })],
      observed: [seen('v1', { last_checked_at: '2026-11-10T04:44:01.000Z' })],
      collectedUrls: new Set([URL]),
      now: NOW,
    });
    expect(plan.deactivate).toEqual([]);
  });
  it('이 주소가 더 오래됐으면 옮겨 간 것이다', () => {
    const plan = planListingCleanup({
      active: [listing('a', 'v1', 'Black', { product_url: OTHER, last_success_at: '2026-11-01T00:00:00.000Z' })],
      observed: [seen('v1')],
      collectedUrls: new Set([URL]),
      now: NOW,
    });
    expect(plan.deactivate).toEqual([{ id: 'a', why: 'superseded' }]);
  });
});
