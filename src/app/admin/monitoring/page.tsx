import Link from 'next/link';
import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyState, InvertedChip } from '@/components/ui/states';
import { requireAdminPage } from '@/lib/admin/guard';
import { AVAILABILITY_KO, FRESHNESS_KO, one } from '@/lib/admin/labels';
import { groupManualUrls, listingFreshness, pipelineStalled, summarizeByBrand, type Freshness } from '@/lib/admin/ops';
import { loadOpsSettings } from '@/lib/admin/settings';
import { formatElapsed } from '@/lib/date';
import { ALERT_KIND_KO, edmontonTime, groupByEdmontonDay, kindOfKey } from '@/lib/db/health-alerts';
import { hasSupabaseEnv } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils/cn';

/** stock_checks.status 표기 */
const CHECK_STATUS_KO: Record<string, string> = {
  ok: '정상',
  blocked: '접속 차단',
  parse_error: '읽기 실패',
  not_found: '페이지 없음',
  network_error: '연결 실패',
};

export const dynamic = 'force-dynamic';
export const metadata = { title: '공급처 모니터링' };

/**
 * 공급처(캐나다 공식몰) 재고 수집 현황.
 *
 * 이 화면이 지키는 것은 규칙 6이다 — 재고 확인이 임계(기본 6h)보다 오래됐거나 연속으로
 * 실패하면 그 상품은 결제가 막혀야 한다. 그래서 **문제가 있는 것만** 표로 올린다.
 * 정상 리스팅 수백 개를 늘어놓으면 문제 하나가 묻힌다.
 *
 * 경보 표현은 §14 그대로: 실패는 `#e8005d` 텍스트 + 마지막 성공 시각을 `#5d5d5d` 로 병기.
 */

type ListingRow = {
  id: string;
  product_url: string;
  availability: string;
  last_checked_at: string | null;
  last_success_at: string | null;
  fail_count: number;
  tier: string;
  brands: { name: string } | { name: string }[] | null;
  product_variants: { sku: string; products: { name: string; status: string } | { name: string; status: string }[] | null } | { sku: string; products: { name: string; status: string } | { name: string; status: string }[] | null }[] | null;
};

const PROBLEM_ORDER: Freshness[] = ['failing', 'never', 'stale'];

type HealthAlertRow = { id: string; key: string; kind: string; title: string; body: string; notified: boolean; raised_at: string };

/** 「감시 알림」에 보여 줄 기간 */
const ALERT_DAYS = 30;

export default async function AdminMonitoringPage({ searchParams }: PageProps<'/admin/monitoring'>) {
  const sp = await searchParams;
  const activeOnly = sp.scope === 'active';
  const header = <AdminHeader title="공급처 모니터링" lead="공식몰 재고 수집 현황입니다. 결제는 막지 않으며, 오래 확인되지 않거나 실패한 항목만 보여드립니다." />;
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="수집 현황" /></>;
  await requireAdminPage('/admin/monitoring');

  const supabase = await createClient();
  const settings = await loadOpsSettings(supabase);
  const opts = { hours: settings.freshnessHours, maxFail: settings.maxFail };

  const [{ data, error }, { count: reviewCount }, { data: lastCheck }, { data: alertData, error: alertError }] = await Promise.all([
    // 1,000행 상한을 넘는다 — 나눠 받는다 (lib/supabase/fetch-all.ts)
    fetchAll((from, to) =>
      supabase
        .from('supplier_listings')
        .select('id, product_url, availability, last_checked_at, last_success_at, fail_count, tier, brands(name), product_variants(sku, products(name, status))')
        .eq('active', true)
        .order('id')
        .range(from, to),
    ),
    supabase.from('listing_events').select('*', { count: 'exact', head: true }).eq('needs_review', true).is('resolved_at', null),
    supabase.from('stock_checks').select('checked_at, status').order('checked_at', { ascending: false }).limit(1),
    // 재고 감시(scripts/stock-health.mjs)가 남긴 경보 — 마이그레이션 20261216000028 전이면 표가 없다
    supabase
      .from('stock_health_alerts')
      .select('id, key, kind, title, body, notified, raised_at')
      .gte('raised_at', new Date(Date.now() - ALERT_DAYS * 86_400_000).toISOString())
      .order('raised_at', { ascending: false })
      .limit(500),
  ]);
  const alertDays = groupByEdmontonDay((alertData ?? []) as HealthAlertRow[]);

  const rows = (data ?? []) as unknown as ListingRow[];
  const flat = rows.map((r) => {
    const variant = one(r.product_variants);
    const prod = one(variant?.products);
    return {
      ...r,
      brand: one(r.brands)?.name ?? '브랜드 없음',
      sku: variant?.sku ?? '',
      product: prod?.name ?? '',
      productStatus: prod?.status ?? 'draft',
      freshness: listingFreshness(r, opts),
    };
  });

  const summary = summarizeByBrand(flat, opts);
  const manualUrls = groupManualUrls(flat, { activeOnly });
  const activeManualCount = groupManualUrls(flat, { activeOnly: true }).length;
  const allManualCount = activeOnly ? groupManualUrls(flat).length : manualUrls.length;
  const problems = flat
    .filter((r) => r.freshness !== 'fresh')
    .sort((a, b) => PROBLEM_ORDER.indexOf(a.freshness) - PROBLEM_ORDER.indexOf(b.freshness) || b.fail_count - a.fail_count)
    .slice(0, 200);
  const freshCount = flat.filter((r) => r.freshness === 'fresh').length;
  const latest = lastCheck?.[0];
  // 리스팅이 아니라 수집 자체가 멈췄는지 — 원인이 하나일 때 하나로 보이게
  const stalled = pipelineStalled(latest?.checked_at, { hours: settings.freshnessHours });

  return (
    <>
      {header}
      {error && <LoadError what="수집 현황" />}

      {!error && rows.length === 0 ? (
        <div className="mt-8 border border-outline">
          <EmptyState
            className="items-center px-6 py-16 text-center"
            message="모니터링 중인 공식몰 상품이 없습니다. 스크래핑 도구로 리스팅을 등록하면 여기에 쌓입니다."
          />
        </div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="모니터링 대상" value={flat.length.toLocaleString('ko-KR')} unit="개" />
            <StatCard
              label={`${settings.freshnessHours}시간 안에 확인됨`}
              value={flat.length ? `${Math.round((freshCount / flat.length) * 100)}` : '0'}
              unit="%"
              note={`${freshCount.toLocaleString('ko-KR')}개`}
              alert={flat.length > 0 && freshCount < flat.length}
            />
            <StatCard
              label="확인 대기 변동"
              value={String(reviewCount ?? 0)}
              unit="건"
              alert={(reviewCount ?? 0) > 0}
              href="/admin/monitoring/events?review=1"
            />
            <StatCard
              label="마지막 수집"
              value={latest ? formatElapsed(latest.checked_at) : '없음'}
              note={
                stalled
                  ? `${settings.freshnessHours}시간 넘게 적재가 없습니다. 스크래핑 터미널에서 npm run stock:all 을 확인해 주십시오`
                  : latest
                    ? `결과 ${CHECK_STATUS_KO[latest.status] ?? latest.status}`
                    : undefined
              }
              alert={stalled}
            />
          </div>

          <section className="mt-12">
            <h2 className="text-editorial font-bold text-ink">감시 알림</h2>
            <p className="mt-1 text-meta text-muted-text">
              재고 감시가 15분마다 점검해 새로 알린 이상입니다. 날짜와 시각은 MST(캘거리) 기준이며 최근 {ALERT_DAYS}일만 보여드립니다.
            </p>
            {alertError ? (
              <p className="mt-6 text-body text-muted-text">감시 알림 기록을 읽지 못했습니다. 마이그레이션 20261216000028 이 적용됐는지 확인해 주십시오.</p>
            ) : alertDays.length === 0 ? (
              <p className="mt-6 text-body text-ink">최근 {ALERT_DAYS}일 동안 감시 알림이 없습니다.</p>
            ) : (
              <div className="mt-6 flex flex-col gap-8">
                {alertDays.map((d) => (
                  <div key={d.day}>
                    <h3 className="flex items-center gap-3 border-b border-outline pb-2 text-body font-bold text-ink">
                      {d.day}
                      <span className="text-meta font-normal text-muted-text">{d.rows.length}건</span>
                    </h3>
                    <ul>
                      {d.rows.map((a) => {
                        const kind = ALERT_KIND_KO[kindOfKey(a.kind)] ?? a.kind;
                        return (
                          <li key={a.id} className={cn('flex flex-wrap gap-x-4 gap-y-1 border-b border-outline py-3', !a.notified && 'opacity-40')}>
                            <span className="w-12 shrink-0 text-meta text-muted-text tabular-nums">{edmontonTime(a.raised_at)}</span>
                            <span className="w-24 shrink-0 text-meta text-muted-text">{kind}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-meta font-bold text-sale">{a.title}</span>
                              {a.body && <span className="mt-0.5 block break-all text-meta text-muted-text">{a.body}</span>}
                              {!a.notified && <span className="mt-0.5 block text-meta text-muted-text">감시를 처음 켤 때 기억만 하고 알리지 않은 경보입니다.</span>}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="mt-12">
            <h2 className="text-editorial font-bold text-ink">브랜드별</h2>
            <AdminTable head={<><Th>브랜드</Th><Th numeric>대상</Th><Th numeric>확인됨</Th><Th numeric>확인 만료</Th><Th numeric>확인 전</Th><Th numeric>연속 실패</Th><Th>마지막 성공</Th></>}>
              {summary.map((s) => (
                <tr key={s.brand} className="border-b border-outline">
                  <Td className="font-bold">{s.brand}</Td>
                  <Td numeric>{s.total}</Td>
                  <Td numeric>{s.fresh}</Td>
                  <Td numeric className={cn(s.stale > 0 && 'font-bold text-sale')}>{s.stale}</Td>
                  <Td numeric className="text-muted-text">{s.never}</Td>
                  <Td numeric className={cn(s.failing > 0 && 'font-bold text-sale')}>{s.failing}</Td>
                  <Td className="text-muted-text">{s.lastSuccessAt ? formatElapsed(s.lastSuccessAt) : '없음'}</Td>
                </tr>
              ))}
            </AdminTable>
          </section>

          <section className="mt-12">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 className="text-editorial font-bold text-ink">직접 열기 목록 (패시브 수집용)</h2>
                <InvertedChip>{manualUrls.length}</InvertedChip>
              </div>
              <div className="flex items-center gap-4 text-meta">
                <Link
                  href="/admin/monitoring"
                  className={cn('inline-flex min-h-11 items-center', !activeOnly ? 'font-bold text-ink underline underline-offset-4' : 'text-muted-text')}
                >
                  전체 ({allManualCount})
                </Link>
                <Link
                  href="/admin/monitoring?scope=active"
                  className={cn('inline-flex min-h-11 items-center', activeOnly ? 'font-bold text-ink underline underline-offset-4' : 'text-muted-text')}
                >
                  판매 중만 ({activeManualCount})
                </Link>
              </div>
            </div>
            <p className="mt-1 text-meta text-muted-text">
              같은 상품 URL을 하나로 묶었습니다. 판매 중 상품이 먼저 오며, 링크를 열면 확장이 자동으로 재고를 수집합니다.
            </p>
            {manualUrls.length === 0 ? (
              <p className="mt-6 text-body text-ink">
                {activeOnly ? '판매 중인 상품 중 직접 열기가 필요한 항목이 없습니다.' : '직접 열기가 필요한 상품이 없습니다.'}
              </p>
            ) : (
              <AdminTable head={<><Th>판매</Th><Th>상태</Th><Th>브랜드</Th><Th>상품</Th><Th numeric>옵션 수</Th><Th>마지막 확인</Th><Th>공식몰</Th></>}>
                {manualUrls.map((m) => (
                  <tr key={m.productUrl} className="border-b border-outline">
                    <Td className={cn('whitespace-nowrap', m.productStatus === 'active' ? 'font-bold text-ink' : 'text-muted-text')}>
                      {m.productStatus === 'active' ? '판매 중' : '비공개'}
                    </Td>
                    <Td className={cn('whitespace-nowrap font-bold', m.worstFreshness === 'never' ? 'text-muted-text' : 'text-sale')}>
                      {FRESHNESS_KO[m.worstFreshness]}
                    </Td>
                    <Td className="whitespace-nowrap">{m.brand}</Td>
                    <Td>
                      <a href={m.productUrl} target="_blank" rel="noopener noreferrer" className="text-ink underline underline-offset-4">
                        {m.product || m.productUrl}
                      </a>
                    </Td>
                    <Td numeric>{m.variantCount}</Td>
                    <Td className="whitespace-nowrap text-muted-text">{m.lastSuccessAt ? formatElapsed(m.lastSuccessAt) : '없음'}</Td>
                    <Td>
                      <a href={m.productUrl} target="_blank" rel="noopener noreferrer" className="-m-3 inline-block p-3 text-meta font-bold text-ink underline underline-offset-4">
                        열기
                      </a>
                    </Td>
                  </tr>
                ))}
              </AdminTable>
            )}
          </section>

          <section className="mt-12">
            <div className="flex items-center gap-3">
              <h2 className="text-editorial font-bold text-ink">손봐야 할 리스팅</h2>
              <InvertedChip>{problems.length}</InvertedChip>
            </div>
            <p className="mt-1 text-meta text-muted-text">
              연속 {settings.maxFail}회 이상 실패 → 한 번도 성공 못 함 → {settings.freshnessHours}시간 넘게 확인 안 됨 순. 최대 200개.
            </p>
            {problems.length === 0 ? (
              <p className="mt-6 text-body text-ink">모든 리스팅이 {settings.freshnessHours}시간 안에 확인됐습니다.</p>
            ) : (
              <AdminTable head={<><Th>상태</Th><Th>브랜드</Th><Th>상품 · SKU</Th><Th>공식몰 재고</Th><Th numeric>연속 실패</Th><Th>마지막 성공</Th><Th>공식몰</Th></>}>
                {problems.map((r) => (
                  <tr key={r.id} className="border-b border-outline">
                    <Td className={cn('whitespace-nowrap font-bold', r.freshness === 'never' ? 'text-muted-text' : 'text-sale')}>
                      {FRESHNESS_KO[r.freshness]}
                    </Td>
                    <Td className="whitespace-nowrap">{r.brand}</Td>
                    <Td>
                      <div>{r.product}</div>
                      <div className="text-meta text-muted-text">{r.sku}</div>
                    </Td>
                    <Td className="whitespace-nowrap text-muted-text">{AVAILABILITY_KO[r.availability] ?? r.availability}</Td>
                    <Td numeric>{r.fail_count}</Td>
                    <Td className="whitespace-nowrap text-muted-text">{r.last_success_at ? formatElapsed(r.last_success_at) : '없음'}</Td>
                    <Td>
                      <a href={r.product_url} target="_blank" rel="noopener noreferrer" className="-m-3 inline-block p-3 text-meta text-ink underline underline-offset-4">
                        열기
                      </a>
                    </Td>
                  </tr>
                ))}
              </AdminTable>
            )}
          </section>

          <p className="mt-10 flex flex-wrap gap-6">
            <Link href="/admin/monitoring/report" className="text-util font-bold text-ink underline underline-offset-4">
              재고 리포트 보기
            </Link>
            <Link href="/admin/monitoring/events" className="text-util font-bold text-ink underline underline-offset-4">
              변동 이벤트 전체 보기
            </Link>
          </p>
        </>
      )}
    </>
  );
}
