import { describe, expect, it } from 'vitest';
import {
  batchBookmarkletSource,
  batchCodeFp,
  bookmarkletCodeFp,
  bookmarkletSource,
} from '../stock/bookmarklet.ts';
import { extensionCodeFp } from '../extension/fingerprint.ts';
import { staleCodeWarnings, type CaptureKind } from '../stock/import.ts';

/*
 * 실측(2026-10-06~09): 랄프로렌 사이즈를 고친 확장을 만들었지만 크롬은 ⟳ 를 안 눌러
 * 사흘 동안 옛 확장으로 9번 수집했다. 상품 목록 지문(targetsFp)은 그대로라 아무 경고도
 * 없었다 — 지문이 **목록**만 봤고 **코드**는 안 봤기 때문이다.
 */
describe('코드 지문', () => {
  it('목록수집: 상품 목록이 바뀌어도 코드 지문은 같다 — 목록은 따로 본다', () => {
    const a = batchBookmarkletSource({ 'www.ralphlauren.ca': ['625239'] });
    const b = batchBookmarkletSource({ 'www.canadagoose.com': ['2052M', '4159MB'] });
    const fp = batchCodeFp();
    expect(a).toContain(`codeFp:"${fp}"`);
    expect(b).toContain(`codeFp:"${fp}"`);
  });

  it('단건: 만든 코드에 지금 지문이 박혀 있다', () => {
    expect(bookmarkletSource()).toContain(`codeFp:"${bookmarkletCodeFp()}"`);
  });

  it('세 종류의 지문은 서로 다르다 — 섞어서 대조하지 않게', () => {
    expect(new Set([batchCodeFp(), bookmarkletCodeFp(), extensionCodeFp()]).size).toBe(3);
  });
});

describe('staleCodeWarnings', () => {
  const expected: Record<CaptureKind, string> = { extension: 'E1', batch: 'B1', single: 'S1' };
  const seen = (entries: Array<[CaptureKind, string | null]>) =>
    new Map(entries.map(([k, fp]) => [k, { at: '2026-10-09T00:00:00Z', fp }]));

  it('가장 새 확장 캡처가 옛 코드면 알린다', () => {
    const w = staleCodeWarnings(seen([['extension', 'E0']]), expected);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('chrome://extensions');
  });

  it('지문이 아예 없으면 지문 기능보다 오래된 코드다', () => {
    expect(staleCodeWarnings(seen([['batch', null]]), expected)[0]).toContain('npm run bookmarklet');
  });

  it('지금 코드면 조용하다', () => {
    expect(staleCodeWarnings(seen([['extension', 'E1'], ['batch', 'B1']]), expected)).toEqual([]);
  });
});

describe('북마클릿 주소 안전', () => {
  it('브라우저가 해독할 %XX 가 없다 — 북마크로 실행할 때만 조용히 깨진다', () => {
    /*
     * javascript: 주소는 실행 전에 %XX 가 해독된다. 코드에 `%20`·`%2F` 같은 게 있으면
     * 개발자 도구에서는 멀쩡한데 북마크로 누를 때만 다른 코드가 돈다.
     * 혼용률 정규식(`\d{1,3}\s?%`)처럼 % 를 쓰는 규칙이 늘어서 막아 둔다.
     */
    for (const src of [bookmarkletSource(), batchBookmarkletSource({ 'www.ralphlauren.ca': ['625239'] })]) {
      expect(src.match(/%[0-9A-Fa-f]{2}/g)).toBeNull();
    }
  });
});
