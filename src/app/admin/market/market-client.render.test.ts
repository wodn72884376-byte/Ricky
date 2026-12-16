import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./actions', () => ({ applyMarket: vi.fn() }));
import { MarketClient } from './market-client';

describe('MarketClient', () => {
  it('검색 목록과 불러오기 단추를 그린다 (확장 연결 전)', () => {
    const html = renderToString(
      createElement(MarketClient, {
        groups: [{ brand: 'arcteryx', ko: '아크테릭스', monthly: true, links: [{ query: '아크테릭스 아톰 후디', url: 'https://search.shopping.naver.com/ns/search?query=x', slugs: ['a'] }] }],
        catalog: [],
      }),
    );
    expect(html).toContain('아크테릭스 아톰 후디');
    expect(html).toContain('확장에서 불러오기');
    expect(html).toContain('연결되지 않았습니다');
  });
});
