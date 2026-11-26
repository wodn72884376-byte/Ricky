import { describe, expect, it } from 'vitest';
import { priceCadOf, sortCanadaGoose } from '../../scripts/parse-brands.mjs';

describe('details.txt 의 CAD 가격', () => {
  it('천 단위 쉼표를 읽는다 — 1,595CAD 를 595 로 읽어 판매가가 3분의 1 로 잡혔다 (2026-11-07)', () => {
    expect(priceCadOf('Wyndham Parka\n1,595CAD')).toBe(1595);
    expect(priceCadOf('12,345.99CAD')).toBe(12345.99);
  });
  it('쉼표 없는 값·소수·공백', () => {
    expect(priceCadOf('279CAD')).toBe(279);
    expect(priceCadOf('198.50 CAD')).toBe(198.5);
  });
  it('여러 개면 마지막 값 — 가격은 텍스트 끝에 있다', () => {
    expect(priceCadOf('Style 2048M\n650CAD\n1,795CAD')).toBe(1795);
  });
  it('없으면 null', () => {
    expect(priceCadOf(null)).toBeNull();
    expect(priceCadOf('no price')).toBeNull();
  });
});


describe('캐나다구스 사진 순서', () => {
  it('새 CDN 이름은 착용 정면이 카드, 전신이 호버 — 클로즈업이 앞에 오지 않는다 (2026-11-09)', () => {
    const files = [
      '5079MB_9061_off_detail_01.png', '5079MB_9061_off_flat_lay_01.png', '5079MB_9061_on_back_01.jpg',
      '5079MB_9061_on_detail_01.jpg', '5079MB_9061_on_front_01.jpg', '5079MB_9061_on_front_closed_01.jpg',
      '5079MB_9061_on_full_body_01.jpg', '5079MB_9061_on_side_01.jpg', '5079MB_9061_on_back_02.jpg',
    ];
    expect(sortCanadaGoose(files)).toEqual([
      '5079MB_9061_on_front_01.jpg', '5079MB_9061_on_full_body_01.jpg', '5079MB_9061_on_side_01.jpg',
      '5079MB_9061_on_back_01.jpg', '5079MB_9061_on_back_02.jpg', '5079MB_9061_on_front_closed_01.jpg',
      '5079MB_9061_on_detail_01.jpg', '5079MB_9061_off_flat_lay_01.png', '5079MB_9061_off_detail_01.png',
    ]);
  });
  it('옛 이름은 그대로 — 접미사 없는 정면이 먼저', () => {
    expect(sortCanadaGoose(['2052M_61_b.avif', '2052M_61.avif', '2052M_61_a.avif'])).toEqual(['2052M_61.avif', '2052M_61_a.avif', '2052M_61_b.avif']);
  });
});
