import { describe, expect, it } from 'vitest';
import { embeddedListPrice } from '../adapters/generic.ts';

/*
 * 실측(2026-12-15 아크테릭스 Atom Hoody 9556): JSON-LD 는 할인가 304 만 싣고
 * __NEXT_DATA__ 에 옵션마다 정가·할인가 쌍이 있다(JSON 문자열 안이라 따옴표가 이스케이프돼 있다).
 */
describe('embeddedListPrice', () => {
  it('이스케이프된 정가·할인가 쌍에서 정가를 센트로 읽는다', () => {
    const html = String.raw`{\"id\":\"X1\",\"price\":380,\"discountPrice\":304,\"colourId\":\"17182\"}`;
    expect(embeddedListPrice(html)).toBe(38000);
  });

  it('할인이 없으면(price == discountPrice) 정가로 치지 않는다', () => {
    expect(embeddedListPrice('{"price":380,"discountPrice":380}')).toBeNull();
    expect(embeddedListPrice('<html>no data</html>')).toBeNull();
  });

  it('일부 색상만 세일이면 세일인 쌍의 정가를 쓴다', () => {
    const html = '{"price":440,"discountPrice":440},{"price":440,"discountPrice":352}';
    expect(embeddedListPrice(html)).toBe(44000);
  });
});
