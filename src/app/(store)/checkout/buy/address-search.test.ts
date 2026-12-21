import { describe, expect, it } from 'vitest';
import { formatAddress } from './address-search';

const base = { zonecode: '06236', roadAddress: '서울 강남구 테헤란로 152', jibunAddress: '서울 강남구 역삼동 737', bname: '역삼동', buildingName: '', apartment: 'N' as const };

describe('formatAddress (카카오 우편번호 참고항목)', () => {
  it('도로명 주소에 법정동을 괄호로 붙인다', () => {
    expect(formatAddress({ ...base, userSelectedType: 'R' })).toBe('서울 강남구 테헤란로 152 (역삼동)');
  });
  it('공동주택이면 건물명도 붙인다', () => {
    expect(formatAddress({ ...base, userSelectedType: 'R', buildingName: '래미안', apartment: 'Y' })).toBe(
      '서울 강남구 테헤란로 152 (역삼동, 래미안)',
    );
  });
  it('지번을 고르면 지번 주소 그대로', () => {
    expect(formatAddress({ ...base, userSelectedType: 'J' })).toBe('서울 강남구 역삼동 737');
  });
});
