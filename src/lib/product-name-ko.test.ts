import { describe, expect, it } from 'vitest';
import { CATALOG } from './catalog.generated';
import { koProductName, missingWords } from './product-name-ko';

describe('koProductName', () => {
  it('단어는 발음으로, 등급·숫자는 영문 그대로', () => {
    expect(koProductName('Atom Hoody')).toBe('아톰 후디');
    expect(koProductName('Beta AR Jacket')).toBe('베타 AR 재킷');
    expect(koProductName('Align™ High-Rise Pant 25')).toBe('얼라인 하이라이즈 팬츠 25');
    expect(koProductName('Alpha SV Jacket (아울렛)')).toBe('알파 SV 재킷 (아울렛)');
  });

  it('컵 사이즈 A 를 관사 a 로 읽지 않는다', () => {
    expect(koProductName('Align™ Tank Top Light Support, A B Cup')).toBe('얼라인 탱크 탑 라이트 서포트, A B 컵');
    expect(koProductName('Like a Cloud Longline Bra')).toBe('라이크 어 클라우드 롱라인 브라');
  });

  it('카탈로그의 모든 상품명이 사전으로 덮인다 — 새 상품에 모르는 단어가 있으면 여기서 걸린다', () => {
    const missing = [...new Set(CATALOG.flatMap((p) => missingWords(p.name)))];
    expect(missing).toEqual([]);
  });
});
