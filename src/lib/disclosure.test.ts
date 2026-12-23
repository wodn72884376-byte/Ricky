import { describe, expect, it } from 'vitest';
import { missingForPublish } from '@/app/admin/products/schema';
import { productRow } from '@/lib/db/seed-rows';
import { CATALOG } from '@/lib/catalog.generated';
import { ORIGIN_NOTE_BY_BRAND, originNoteFor } from './disclosure';

describe('제조국 나열 표기 (운영자 결정 2026-11-16)', () => {
  it("제조국을 모르는 상품에 브랜드 문구를 쓴다 — 캐나다구스는 상품별로 읽으므로 없다", () => {
    expect(originNoteFor('lululemon', null)).toContain('베트남');
    expect(originNoteFor('polo', null)).toContain('방글라데시');
    expect(originNoteFor('arcteryx', null)).toContain('베트남');
    expect(originNoteFor('coach', null)).toContain('캄보디아');
    expect(originNoteFor('alo', null)).toBe('베트남·중국·캄보디아·태국·인도네시아·포르투갈·터키 (생산 시기별 상이, 실물 라벨 기준)');
    expect(originNoteFor('canada-goose', null)).toBeNull();
  });

  it('라벨·공식 표기로 제조국을 알면 문구를 쓰지 않는다', () => {
    expect(originNoteFor('polo', 'CN')).toBeNull();
  });

  it('나열 문구에 캐나다를 넣지 않는다 — 고객이 관세 면제를 기대한다', () => {
    for (const text of Object.values(ORIGIN_NOTE_BY_BRAND)) expect(text).not.toContain('캐나다');
  });

  it('관세 판정 코드(origin_country)는 비워 둔 채로 시드한다', () => {
    const lulu = CATALOG.find((p) => p.brandSlug === 'lululemon' && !p.originCountry);
    expect(lulu).toBeDefined();
    const row = productRow(lulu!);
    expect(row.origin_country).toBeNull();
    expect(row.origin_note).toBe(ORIGIN_NOTE_BY_BRAND.lululemon);
  });

  it('관리자 게시 검사: 나열 표기 브랜드는 코드 없이 통과, 다른 브랜드는 막힌다', () => {
    const base = { material: 'm', care: 'c', manufacturer: 'x', asContact: 'a', smartstoreUrl: 'https://smartstore.naver.com/x' };
    expect(missingForPublish({ ...base, originCountry: '', brandSlug: 'polo' }).originCountry).toBeUndefined();
    expect(missingForPublish({ ...base, originCountry: '', brandSlug: 'canada-goose' }).originCountry).toBeDefined();
  });
});
