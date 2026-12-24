'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { ADMIN_BUTTON, ADMIN_BUTTON_INVERTED, AdminTable, Td, Th } from '@/components/admin/admin-ui';
import type { CatalogProduct } from '@/lib/market/match';
import { isMarketCapture, type MarketCapture } from '@/lib/market/naver-capture';
import { analyze, analyzeOffers, type Plan, type PlanProduct } from '@/lib/market/plan';
import { isApifyNaverItems, offersFromApify, type ApifyNaverItem } from '@/lib/market/apify';
import type { SearchGroup } from '@/lib/market/search-links';
import { formatKrw } from '@/lib/money';
import { cn } from '@/lib/utils/cn';
import { applyMarket, type ApplyResult } from './actions';

/** 확장(스크래핑/price-extension/bridge.js)과 주고받는 메시지 이름 */
const MSG = { hello: 'ricky-market:hello', ready: 'ricky-market:ready', request: 'ricky-market:request', capture: 'ricky-market:capture', clear: 'ricky-market:clear' };

const gLabel = (p: CatalogProduct) => (p.slug.endsWith('-women') ? '여성' : p.slug.endsWith('-men') ? '남성' : '');

export function MarketClient({ groups, catalog }: { groups: SearchGroup[]; catalog: PlanProduct[] }) {
  const [bridge, setBridge] = useState<{ count: number } | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || !e.data || typeof e.data !== 'object') return;
      if (e.data.type === MSG.ready) setBridge({ count: Number(e.data.count) || 0 });
      if (e.data.type === MSG.capture && isMarketCapture(e.data.capture)) {
        setResult(null);
        setNote(`확장에서 카드 ${e.data.capture.cards.length.toLocaleString()}개를 불러왔습니다.`);
        setPlan(analyze([e.data.capture], catalog));
      }
    };
    window.addEventListener('message', onMessage);
    window.postMessage({ type: MSG.hello }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, [catalog]);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const captures: MarketCapture[] = [];
    const apify: ApifyNaverItem[] = [];
    for (const f of Array.from(files)) {
      try {
        const json = JSON.parse(await f.text());
        if (isMarketCapture(json)) captures.push(json);
        else if (isApifyNaverItems(json)) apify.push(...json);
      } catch {
        /* 아래에서 알린다 */
      }
    }
    setResult(null);
    // Apify(zen-studio/naver-shopping-scraper)에서 내려받은 결과 JSON. 캡처와 섞여 오면 캡처를 먼저 본다.
    if (!captures.length && apify.length) {
      const offers = offersFromApify(apify);
      setNote(`Apify 결과 ${apify.length.toLocaleString()}개 · 판매처 가격 ${offers.length.toLocaleString()}개를 읽었습니다.`);
      setPlan(analyzeOffers(offers, catalog));
      return;
    }
    if (!captures.length) {
      setNote('시세수집 파일이 아닙니다. 확장에서 「파일로 저장」한 RICKY-시세-….json 이나 Apify 결과 JSON 을 골라 주십시오.');
      return;
    }
    setNote(`파일 ${captures.length}개 · 카드 ${captures.reduce((n, c) => n + c.cards.length, 0).toLocaleString()}개를 읽었습니다.`);
    setPlan(analyze(captures, catalog));
  }

  const toggleRetail = (i: number) =>
    setPlan((p) => p && { ...p, retail: p.retail.map((r, j) => (j === i ? { ...r, checked: !r.checked } : r)) });
  const checkCheapest = () =>
    setPlan((p) => p && { ...p, competitors: p.competitors.map((c) => (c.cheapest && c.totalKrw !== null && c.offer.mall ? { ...c, checked: true } : c)) });
  const toggleComp = (i: number) =>
    setPlan((p) => p && { ...p, competitors: p.competitors.map((c, j) => (j === i ? { ...c, checked: !c.checked } : c)) });

  const picked = useMemo(() => {
    if (!plan) return { retail: [], competitors: [] };
    return {
      retail: plan.retail.filter((r) => r.checked).map((r) => ({ productId: r.product.id, krRetailKrw: r.proposedKrw })),
      competitors: plan.competitors
        .filter((c) => c.checked && c.totalKrw !== null && c.offer.mall)
        .map((c) => ({
          productId: c.product.id,
          mall: c.offer.mall!,
          title: c.offer.title.slice(0, 300),
          url: c.offer.url,
          priceKrw: c.offer.priceKrw,
          shippingKrw: c.offer.shippingKrw ?? 0,
          taxIncluded: c.offer.taxIncluded === true,
          checkedAt: c.offer.capturedAt,
        })),
    };
  }, [plan]);

  const apply = () =>
    start(async () => {
      let r: ApplyResult;
      try {
        r = await applyMarket(picked.retail, picked.competitors);
      } catch {
        // 응답이 끊겨도 서버에서는 일부가 저장됐을 수 있다. 같은 줄을 다시 반영해도 두 번 쌓이지 않는다.
        r = { ok: false, message: '응답을 받지 못했습니다. 일부만 저장됐을 수 있습니다. 「반영」을 한 번 더 눌러 주십시오.' };
      }
      setResult(r);
      if (r.ok) setPlan(null);
    });

  return (
    <>
      {/* 1. 검색 목록 */}
      <section className="mt-10 border-t border-outline pt-8">
        <h2 className="text-editorial font-bold text-ink">1. 네이버 쇼핑에서 검색</h2>
        <p className="mt-1 text-body text-muted-text">
          하나씩 눌러 열린 화면을 끝까지 내린 뒤 닫습니다. 누른 링크는 회색이 됩니다. 상품을 등록·삭제하면 목록도 바뀝니다.
        </p>
        {groups.map((g) => (
          <details key={g.brand} open={g.monthly} className="mt-5 border-b border-outline pb-4">
            <summary className="cursor-pointer text-body font-bold text-ink">
              {g.ko} <span className="font-normal text-muted-text">{g.links.length}개 · {g.monthly ? '매달 — 판매가가 이 시세를 따릅니다' : '수집 안 함'}</span>
            </summary>
            <ol className="mt-3 grid gap-x-8 gap-y-1 text-body md:grid-cols-2 xl:grid-cols-3">
              {g.links.map((l) => (
                <li key={l.query}>
                  <a href={l.url} target="_blank" rel="noreferrer" className="text-ink underline-offset-4 hover:underline visited:text-muted-text">
                    {l.query}
                  </a>
                </li>
              ))}
            </ol>
          </details>
        ))}
      </section>

      {/* 2. 불러오기 */}
      <section className="mt-12 border-t border-outline pt-8">
        <h2 className="text-editorial font-bold text-ink">2. 불러오기</h2>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!bridge}
            onClick={() => window.postMessage({ type: MSG.request }, window.location.origin)}
            className={ADMIN_BUTTON_INVERTED}
          >
            확장에서 불러오기{bridge ? ` · 카드 ${bridge.count.toLocaleString()}개` : ''}
          </button>
          <label className={cn(ADMIN_BUTTON, 'inline-flex cursor-pointer items-center')}>
            파일 고르기
            <input type="file" accept=".json,application/json" multiple className="sr-only" onChange={(e) => onFiles(e.target.files)} />
          </label>
        </div>
        <p className="mt-2 text-meta text-muted-text">
          {bridge
            ? '확장이 연결되어 있습니다.'
            : '확장 「RICKY 시세수집」이 연결되지 않았습니다. 확장을 새로고침(↻)한 뒤 이 화면을 새로고침하거나, 저장한 파일을 고르십시오.'}
        </p>
        <p className="mt-1 text-meta text-muted-text">
          Apify(zen-studio/naver-shopping-scraper) 결과도 받습니다 — 실행 화면의 Export에서 JSON 으로 내려받아 「파일 고르기」로 고르십시오.
        </p>
        {note && <p role="status" className="mt-3 text-body text-ink">{note}</p>}
      </section>

      {result && (
        <section className="mt-8 border-t border-outline pt-6" role="status">
          {result.ok ? (
            <>
              <p className="text-body text-ink">
                정발가 {result.retail}개 · 경쟁가 {result.competitors}건을 반영했습니다. {result.repriced}개 상품의 판매가를 다시 냈고, 옵션 {result.changedVariants}개가 바뀌었습니다.
                {result.manual.length > 0 && ` 판매가를 직접 정한 상품 ${result.manual.length}개는 그대로 뒀습니다.`}
                {result.failed > 0 && ` ${result.failed}개 상품은 판매가를 다시 내지 못했습니다(원가 없음 또는 저장 실패).`}
              </p>
              <button
                type="button"
                className={cn(ADMIN_BUTTON, 'mt-3')}
                onClick={() => {
                  window.postMessage({ type: MSG.clear }, window.location.origin);
                  setResult(null);
                  setNote('확장을 비웠습니다.');
                }}
              >
                확장 비우기
              </button>
            </>
          ) : (
            <p role="alert" className="text-body text-error">{result.message}</p>
          )}
        </section>
      )}

      {/* 3. 검토 · 반영 */}
      {plan && (
        <section className="mt-12 border-t border-outline pt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-editorial font-bold text-ink">3. 확인하고 반영</h2>
              <p className="mt-1 text-body text-muted-text">
                판매처 가격 {plan.offers}건 중 우리 상품에 붙은 것 {plan.matched}건. 체크한 줄만 반영합니다.
              </p>
            </div>
            <button
              type="button"
              onClick={apply}
              disabled={pending || picked.retail.length + picked.competitors.length === 0}
              className={ADMIN_BUTTON_INVERTED}
            >
              {pending ? '반영 중' : `반영 · 정발가 ${picked.retail.length} · 경쟁가 ${picked.competitors.length}`}
            </button>
          </div>

          <h3 className="mt-8 text-body font-bold text-ink">정발가 — 국내 판매처 정가 (품번으로 찾음)</h3>
          {plan.retail.length === 0 ? (
            <p className="mt-2 text-body text-muted-text">한국 품번이 적힌 국내 판매처 카드가 없습니다.</p>
          ) : (
            <AdminTable head={<><Th>반영</Th><Th>상품</Th><Th numeric>지금</Th><Th numeric>수집값</Th><Th>근거</Th></>}>
              {plan.retail.map((r, i) => (
                <tr key={r.product.id} className="border-b border-outline">
                  <Td><input type="checkbox" checked={r.checked} onChange={() => toggleRetail(i)} aria-label={`${r.product.slug} 정발가 반영`} className="size-5" /></Td>
                  <Td>{r.product.name} <span className="text-muted-text">{gLabel(r.product)}</span></Td>
                  <Td numeric>{r.product.krRetailKrw === null ? '—' : formatKrw(r.product.krRetailKrw)}</Td>
                  <Td numeric className={cn(r.proposedKrw !== r.product.krRetailKrw && 'font-bold')}>{formatKrw(r.proposedKrw)}</Td>
                  <Td className="text-muted-text">{r.sellers}곳 중 {r.agree}곳 · {r.malls.join(', ')}</Td>
                </tr>
              ))}
            </AdminTable>
          )}

          <h3 className="mt-10 text-body font-bold text-ink">해외 경쟁가 — 판매가 + 배송비 (관부가세 별도)</h3>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <p className="text-meta text-muted-text">
              판매가 상한에는 상품마다 가장 싼 합계만 쓰입니다(「최저」 표시). 이름으로 찾은 줄은 같은 상품이 맞는지 보고 체크해 주십시오.
            </p>
            {plan.competitors.length > 0 && (
              <button type="button" onClick={checkCheapest} className={ADMIN_BUTTON}>
                최저 줄 모두 체크
              </button>
            )}
          </div>
          {plan.competitors.length === 0 ? (
            <p className="mt-2 text-body text-muted-text">해외 판매처 카드가 없습니다.</p>
          ) : (
            <AdminTable head={<><Th>반영</Th><Th>상품</Th><Th>판매처</Th><Th>판매처 상품명</Th><Th numeric>판매가</Th><Th numeric>배송비</Th><Th numeric>합계</Th><Th>찾은 방법</Th></>}>
              {plan.competitors.map((c, i) => (
                <tr key={`${c.product.id}|${c.offer.mall}|${c.offer.title}|${c.offer.priceKrw}`} className="border-b border-outline">
                  <Td>
                    <input
                      type="checkbox"
                      checked={c.checked}
                      disabled={c.totalKrw === null || !c.offer.mall}
                      onChange={() => toggleComp(i)}
                      aria-label={`${c.product.slug} ${c.offer.mall ?? ''} 경쟁가 반영`}
                      className="size-5 disabled:opacity-40"
                    />
                  </Td>
                  <Td>{c.product.name} <span className="text-muted-text">{gLabel(c.product)}</span></Td>
                  <Td>{c.offer.mall ?? '—'}</Td>
                  <Td className="max-w-[28rem] text-muted-text">
                    {c.offer.url ? <a href={c.offer.url} target="_blank" rel="noreferrer" className="hover:underline">{c.offer.title}</a> : c.offer.title}
                  </Td>
                  <Td numeric>{formatKrw(c.offer.priceKrw)}</Td>
                  <Td numeric>{c.offer.shippingKrw === null ? '모름' : formatKrw(c.offer.shippingKrw)}</Td>
                  <Td numeric className={cn(c.cheapest && 'font-bold')}>
                    {c.totalKrw === null ? '—' : formatKrw(c.totalKrw)}
                    {c.cheapest && <span className="ml-2 rounded-inverted bg-ink px-1.5 py-0.5 text-meta font-bold text-paper">최저</span>}
                  </Td>
                  <Td className={cn(c.how.startsWith('이름') ? 'text-ink' : 'text-muted-text')}>{c.how}</Td>
                </tr>
              ))}
            </AdminTable>
          )}

          {plan.cheaper.length > 0 && (
            <>
              <h3 className="mt-10 text-body font-bold text-ink">국내 판매처가 우리 합계보다 싼 것</h3>
              <p className="mt-1 text-meta text-muted-text">참고용입니다. 국내 재고 할인은 판매가 상한에 넣지 않습니다.</p>
              <AdminTable head={<><Th>상품</Th><Th>판매처</Th><Th numeric>그쪽 합계</Th><Th numeric>우리 합계</Th></>}>
                {plan.cheaper.map((x) => (
                  <tr key={`${x.product.id}|${x.offer.mall}|${x.offer.title}|${x.offer.priceKrw}`} className="border-b border-outline">
                    <Td>{x.product.name} <span className="text-muted-text">{gLabel(x.product)}</span></Td>
                    <Td>{x.offer.mall ?? '—'}</Td>
                    <Td numeric>{formatKrw(x.offer.priceKrw + (x.offer.shippingKrw ?? 0))}</Td>
                    <Td numeric>{formatKrw(x.ours)}</Td>
                  </tr>
                ))}
              </AdminTable>
            </>
          )}
        </section>
      )}
    </>
  );
}
