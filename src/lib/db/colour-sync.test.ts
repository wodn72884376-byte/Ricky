import { describe, expect, it } from 'vitest';
import { colourCandidates, goneColourListings, type ColourListing, type MissingObservation } from './colour-sync';

const NOW = new Date('2026-12-22T08:00:00Z');
const PAGE = 'https://www.ralphlauren.ca/men-clothing/relaxed-fit-cable-knit-sweater-jacket/100103909.html';
const SLUG = 'polo-relaxed-fit-cable-knit-sweater-jacket-men';

const listing = (over: Partial<ColourListing> = {}): ColourListing => ({
  id: 'l1',
  slug: SLUG,
  color: 'Dark Granite Heather',
  product_url: `${PAGE}?cgid=men-clothing`,
  last_success_at: '2026-12-18T20:43:00Z',
  availability: 'in_stock',
  ...over,
});
const miss = (readAt: string, over: Partial<MissingObservation> = {}): MissingObservation => ({
  slug: SLUG,
  color: 'Dark Granite Heather',
  url: `${PAGE}?cgid=men-clothing`,
  readAt,
  ...over,
});
const READS = ['2026-12-21T21:43:15Z', '2026-12-21T23:43:15Z', '2026-12-22T01:42:15Z', '2026-12-22T03:43:15Z', '2026-12-22T05:43:15Z'];

describe('goneColourListings — 공식몰에서 빠진 색상', () => {
  it('48시간 넘게 확인이 없고 그 뒤 3번 넘게 읽었는데 안 보이면 단종 (실측: Sweater Jacket Dark Granite Heather)', () => {
    const out = goneColourListings({ active: [listing()], missing: READS.map((t) => miss(t)), now: NOW });
    expect(out).toEqual([{ id: 'l1', at: '2026-12-22T05:43:15.000Z' }]);
  });

  it('48시간 안에 확인된 색상은 몇 번 안 보였어도 두지 않는다 — 폴로는 읽을 때마다 색상 수가 흔들린다', () => {
    const out = goneColourListings({
      active: [listing({ last_success_at: '2026-12-21T20:00:00Z' })],
      missing: READS.map((t) => miss(t)),
      now: NOW,
    });
    expect(out).toEqual([]);
  });

  it('안 보인 읽기가 3번이 안 되면 두지 않는다. 같은 회차에 겹친 기록은 한 번으로 센다', () => {
    const twice = [READS[0]!, READS[1]!, '2026-12-21T23:45:00Z'];
    expect(goneColourListings({ active: [listing()], missing: twice.map((t) => miss(t)), now: NOW })).toEqual([]);
  });

  it('마지막 성공 확인보다 앞선 "없음" 은 세지 않는다', () => {
    const before = ['2026-12-15T01:00:00Z', '2026-12-16T01:00:00Z', '2026-12-17T01:00:00Z'];
    expect(goneColourListings({ active: [listing()], missing: before.map((t) => miss(t)), now: NOW })).toEqual([]);
  });

  it('다른 페이지·다른 색상의 "없음" 은 이 리스팅과 상관없다. 이미 단종이면 다시 적지 않는다', () => {
    const other = READS.map((t) => miss(t, { url: 'https://www.ralphlauren.ca/x/100000000.html' }));
    expect(goneColourListings({ active: [listing()], missing: other, now: NOW })).toEqual([]);
    const otherColour = READS.map((t) => miss(t, { color: 'Hunter Navy' }));
    expect(goneColourListings({ active: [listing()], missing: otherColour, now: NOW })).toEqual([]);
    expect(goneColourListings({ active: [listing({ availability: 'discontinued' })], missing: READS.map((t) => miss(t)), now: NOW })).toEqual([]);
  });

  it('색상 이름은 대소문자·기호 차이를 같은 것으로 본다', () => {
    const out = goneColourListings({ active: [listing()], missing: READS.map((t) => miss(t, { color: 'dark granite  heather' })), now: NOW });
    expect(out).toHaveLength(1);
  });
});

describe('colourCandidates — 새 색상 후보', () => {
  const fresh = (colour: string, readAt = '2026-12-22T05:43:15Z') => ({
    slug: SLUG,
    url: PAGE,
    colour,
    sizes: ['XS', 'S', 'M'],
    inStock: 3,
    cadCents: 79800,
    listCadCents: 79800,
    onSale: false,
    readAt,
  });
  const product = { id: 'p1', slug: SLUG, status: 'draft', colours: ['Dark Granite Heather'] };

  it('카탈로그에 없는 색상만, 같은 색상은 가장 최근 것 하나', () => {
    const out = colourCandidates([fresh('Hunter Navy', '2026-12-22T01:00:00Z'), fresh('Hunter Navy'), fresh('dark granite heather')], [product]);
    expect(out).toEqual([
      expect.objectContaining({ product_id: 'p1', colour: 'Hunter Navy', last_seen_at: '2026-12-22T05:43:15Z', list_cad_cents: 79800 }),
    ]);
  });

  it('보관한 상품과 DB 에 없는 상품은 보지 않는다', () => {
    expect(colourCandidates([fresh('Hunter Navy')], [{ ...product, status: 'archived' }])).toEqual([]);
    expect(colourCandidates([fresh('Hunter Navy')], [])).toEqual([]);
  });
});
