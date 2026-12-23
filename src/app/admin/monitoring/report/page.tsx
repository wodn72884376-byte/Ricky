import Link from 'next/link';
import { AdminHeader, LoadError, NoDatabase } from '@/components/admin/admin-ui';
import { StatCard } from '@/components/admin/stat-card';
import { EmptyState } from '@/components/ui/states';
import { requireAdminPage } from '@/lib/admin/guard';
import { pipelineStalled } from '@/lib/admin/ops';
import { loadOpsSettings } from '@/lib/admin/settings';
import { formatElapsed, formatAbDateTime } from '@/lib/date';
import type { StockReportSummary } from '@/lib/db/stock-report';
import { hasSupabaseEnv } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils/cn';

export const dynamic = 'force-dynamic';
export const metadata = { title: '재고 리포트' };

/**
 * 스크래퍼 재고 리포트 — 수집 PC 의 `재고-<tag>.html` 을 그대로 띄운다.
 *
 * 적재 단계(`db:stock-load --commit`)가 `stock_reports` 에 올린 것을 읽는다.
 * 렌더러를 두 벌 두지 않으려고 html 을 그대로 쓰고, 머리의 숫자만 여기서 그린다.
 *
 * iframe 은 `srcDoc` + sandbox 이고 `allow-same-origin` 을 주지 않는다 — 리포트 안의
 * 필터 스크립트는 돌되 관리자 세션 쿠키·DOM 에는 닿지 못한다. 공식몰 링크가 새 탭으로
 * 열리도록 popups 만 더 연다.
 *
 * **원가(CAD)가 들어 있다 — 관리자 전용이다** (CLAUDE.md 규칙 1).
 */

const TAG = /^\d{14}$/;

type ReportListRow = { tag: string; generated_at: string; summary: StockReportSummary };

export default async function AdminStockReportPage({ searchParams }: PageProps<'/admin/monitoring/report'>) {
  const sp = await searchParams;
  const wanted = typeof sp.tag === 'string' && TAG.test(sp.tag) ? sp.tag : null;

  const header = (
    <AdminHeader
      title="재고 리포트"
      lead="공식몰에서 받아 온 색상·사이즈별 재고와 가격. 수집 회차마다 새로 올라옵니다."
      actions={
        <Link href="/admin/monitoring" className="text-util font-bold text-ink underline underline-offset-4">
          공급처 모니터링으로
        </Link>
      }
    />
  );
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="재고 리포트" /></>;
  await requireAdminPage('/admin/monitoring/report');

  const supabase = await createClient();
  const [settings, { data: list, error }] = await Promise.all([
    loadOpsSettings(supabase),
    supabase.from('stock_reports').select('tag, generated_at, summary').order('generated_at', { ascending: false }).limit(30),
  ]);

  if (error) return <>{header}<LoadError what="재고 리포트" /></>;

  const reports = (list ?? []) as unknown as ReportListRow[];
  if (reports.length === 0) {
    return (
      <>
        {header}
        <div className="mt-8 border border-outline">
          <EmptyState
            className="items-center px-6 py-16 text-center"
            message="아직 올라온 리포트가 없습니다. 수집이 한 번 끝나고 적재가 되면 여기에 나옵니다."
          />
        </div>
      </>
    );
  }

  const current = reports.find((r) => r.tag === wanted) ?? reports[0]!;
  const isLatest = current.tag === reports[0]!.tag;
  const { data: doc } = await supabase.from('stock_reports').select('html').eq('tag', current.tag).maybeSingle();

  const s = current.summary;
  const stalled = pipelineStalled(reports[0]!.generated_at, { hours: settings.freshnessHours });

  return (
    <>
      {header}

      {(s.alerts?.length ?? 0) > 0 && (
        <ul role="alert" className="mt-8 border border-sale p-4 text-body text-sale">
          {s.alerts.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}

      <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={isLatest ? '최근 수집' : '이 회차 수집'}
          value={formatElapsed(current.generated_at)}
          note={`${formatAbDateTime(current.generated_at)}${current.summary.collector ? ` · ${current.summary.collector}` : ''}`}
          alert={isLatest && stalled}
        />
        <StatCard
          label="받은 상품"
          value={String(s.products)}
          unit="개"
          note={s.failed > 0 || s.missing > 0 ? `수집 실패 ${s.failed} · 주소 없음 ${s.missing}` : '실패 없음'}
          alert={s.failed > 0}
        />
        <StatCard
          label="색상·사이즈 칸"
          value={s.cells.toLocaleString('ko-KR')}
          unit="칸"
          note={`재고 ${s.inStock} · 임박 ${s.lowStock} · 품절 ${s.outOfStock}${s.unknown ? ` · 미확인 ${s.unknown}` : ''}`}
        />
        <StatCard label="직전 회차 대비 변화" value={String(s.events)} unit="건" />
      </div>

      {reports.length > 1 && (
        <nav aria-label="지난 회차" className="mt-8 flex flex-wrap gap-2">
          {reports.map((r, i) => (
            <Link
              key={r.tag}
              href={i === 0 ? '/admin/monitoring/report' : `/admin/monitoring/report?tag=${r.tag}`}
              aria-current={r.tag === current.tag ? 'page' : undefined}
              className={cn(
                'rounded-ghost border px-3 py-1.5 text-meta',
                r.tag === current.tag ? 'border-ink bg-ink text-paper' : 'border-outline text-ink hover:border-ink',
              )}
            >
              {formatAbDateTime(r.generated_at)}
              {/* 두 컴퓨터가 번갈아 올린다 — 어느 쪽 회차인지 (2026-12-21) */}
              {r.summary.collector && <span className="ml-1.5 font-bold">{r.summary.collector}</span>}
            </Link>
          ))}
        </nav>
      )}

      {doc?.html ? (
        <iframe
          title={`재고 리포트 ${formatAbDateTime(current.generated_at)}`}
          srcDoc={doc.html}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          className="mt-6 h-[85dvh] w-full border border-outline bg-paper"
        />
      ) : (
        <LoadError what="리포트 본문" />
      )}
    </>
  );
}
