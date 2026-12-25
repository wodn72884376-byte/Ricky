import { describe, expect, it } from 'vitest';
import { quoteShipping } from '@/lib/shipping';
import { UpdateSchema, missingForPublish } from './schema';

/** 판매 중인 상품 대부분이 이 모양이다 — 무게·치수·스마트스토어 주소가 비어 있다 */
const form = {
  brandSlug: 'alo', name: '와이드 레그 팬츠', nameEn: '', slug: 'wide-leg-pant', category: 'bottom', gender: 'women',
  stockType: 'on_demand', description: '', krRetailKrw: '', featuredRank: '', weightG: '', shippingKrw: '30000',
  lengthMm: '', widthMm: '', heightMm: '', originCountry: '', hsCode: '', material: '모달 68%', care: '찬물 세탁',
  manufacturer: 'Alo Yoga', asContact: '고객센터', smartstoreUrl: '', officialUrl: '', sizes: 'XS, S', colors: 'Black',
  unitCostCad: '', publish: 'active',
};

describe('상품 수정 입력', () => {
  it('무게와 스마트스토어 주소가 비어도 판매 중으로 저장된다', () => {
    const r = UpdateSchema.safeParse(form);
    expect(r.success).toBe(true);
    expect(missingForPublish(r.data!)).toEqual({});
  });

  it('무게를 적으면 0보다 큰 정수여야 한다', () => {
    expect(UpdateSchema.safeParse({ ...form, weightG: '650' }).data?.weightG).toBe(650);
    expect(UpdateSchema.safeParse({ ...form, weightG: '0' }).success).toBe(false);
    expect(UpdateSchema.safeParse({ ...form, weightG: '-5' }).success).toBe(false);
  });

  it('무게가 없어도 배송비 미리보기가 숫자로 나온다', () => {
    expect(Number.isFinite(quoteShipping(0).shippingKrw)).toBe(true);
  });
});
