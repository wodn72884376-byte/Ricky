import { describe, expect, it } from 'vitest';

import { urlsOf } from '../details/urls.ts';
import type { IntakeResult } from '../details/intake.ts';

const CG = 'https://www.canadagoose.com/ca/en/pr/shelburne-parka-tonal-disc-3802WT.html';

function result(over: Partial<IntakeResult> = {}): IntakeResult {
  return {
    url: CG,
    dir: '캐나다구스/여성/Shelburne Parka/Tonal Disc',
    productName: 'Shelburne Parka Tonal Disc',
    productCode: '3802WT',
    colours: [{ label: 'Taupe Grey', cad: 1595, files: ['3802WT_9394_fsph.jpg'] }],
    skipped: [],
    ...over,
  };
}

/*
 * 실측 사고: 캐나다구스·TUMI 6건이 카탈로그에 officialUrl = 없음 으로 들어갔다.
 * 폴더·이미지·가격은 다 받아 놓고 **어디서 받아 왔는지만** 아무 데도 안 적었다.
 * 그러면 재고 수집이 열 페이지를 몰라, 상품은 화면에 있는데 재고만 안 붙는다.
 */
describe('받아 온 페이지 주소 남기기', () => {
  it('색상 폴더마다 그 상품의 주소를 적는다', () => {
    expect(urlsOf([result()])).toEqual({
      '캐나다구스/여성/Shelburne Parka/Tonal Disc/Taupe Grey': { url: CG },
    });
  });

  it('이미지를 못 받은 색상은 적지 않는다 — 임포터가 어차피 건너뛰는 폴더다', () => {
    const r = result({ colours: [{ label: 'Taupe Grey', cad: 1595, files: [] }] });
    expect(urlsOf([r])).toEqual({});
  });

  it('실패한 건은 적지 않는다', () => {
    expect(urlsOf([result({ error: '성별을 읽지 못했다' })])).toEqual({});
  });

  it('키는 언제나 슬래시다 — 파일이 저장소에 들어간다', () => {
    const key = Object.keys(urlsOf([result()]))[0]!;
    expect(key).not.toContain('\\');
  });
});
