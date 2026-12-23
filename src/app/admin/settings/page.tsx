import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { flattenSetting } from '@/lib/admin/ops';
import { requireAdminPage } from '@/lib/admin/guard';
import { formatKoDate } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { FxForm } from './fx-form';
import { SettingForm } from './setting-form';
import { SETTING_LABELS } from './state';

export const dynamic = 'force-dynamic';
export const metadata = { title: '설정' };

/**
 * 운영 설정 (docs/IA.md `/admin/settings`).
 *
 * `settings` 테이블의 키 하나 = 섹션 하나. 폼 칸은 저장된 JSON 에서 만든다 — 시드에 값이
 * 늘어나면 코드 수정 없이 칸이 생긴다. 이름은 `SETTING_LABELS` 가 붙인다.
 *
 * 환율은 덮어쓰지 않고 쌓는다(규칙 7). 원가용과 관세 안내용을 따로 기록한다.
 */

const KEY_ORDER = ['pricing', 'stock_sell_window', 'stock_freshness', 'monitor'];

/**
 * 계산이 읽지 않는 키. 세율·면세 한도는 `src/lib/customs`, 배송비는 `src/lib/shipping` 의 상수가 정한다 —
 * 여기서 바꿔도 아무 일이 없으므로 칸을 보여주지 않는다 (2026-12-23). 값은 DB 에 그대로 있다.
 */
const UNUSED_KEYS = ['customs', 'shipping'];

/** KST 오늘 (`YYYY-MM-DD`). 서버는 UTC 로 돈다 */
function kstToday(): string {
  return new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
}

export default async function AdminSettingsPage() {
  const header = <AdminHeader title="설정" lead="바꾸면 다음 계산부터 바로 적용됩니다. 이미 받은 주문의 스냅샷은 그대로입니다." />;
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="설정" /></>;
  await requireAdminPage('/admin/settings');

  const supabase = await createClient();
  const [{ data: rows, error }, { data: fx }] = await Promise.all([
    supabase.from('settings').select('key, value, updated_at'),
    supabase.from('fx_rates').select('id, pair, source, rate, effective_date').order('effective_date', { ascending: false }).limit(20),
  ]);

  const sorted = (rows ?? []).filter((r) => !UNUSED_KEYS.includes(r.key)).sort((a, b) => {
    const ia = KEY_ORDER.indexOf(a.key);
    const ib = KEY_ORDER.indexOf(b.key);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.key.localeCompare(b.key);
  });

  return (
    <>
      {header}
      {error && <LoadError what="설정" />}

      {sorted.map((row) => {
        const meta = SETTING_LABELS[row.key];
        return (
          <section key={row.key} className="mt-12 border-t border-outline pt-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-editorial font-bold text-ink">{meta?.title ?? row.key}</h2>
              <p className="text-meta text-muted-text">마지막 변경 {formatKoDate(row.updated_at)}</p>
            </div>
            {meta?.lead && <p className="mt-1 text-body text-muted-text">{meta.lead}</p>}
            <SettingForm settingKey={row.key} fields={flattenSetting(row.value)} labels={meta?.fields ?? {}} />
          </section>
        );
      })}

      <section id="fx" className="mt-12 border-t border-outline pt-8">
        <h2 className="text-editorial font-bold text-ink">환율</h2>
        <p className="mt-1 text-body text-muted-text">
          USD/KRW 관세청 고시환율은 고객에게 보여주는 예상 세액에 쓰입니다. 매주 바뀌므로 적용일과 함께 적어
          주십시오. CAD/KRW 시장환율은 새 주문에 저장돼 순이익 계산에 쓰입니다. 판매가는 960원 고정이라 여기
          기록으로 바뀌지 않습니다.
        </p>
        <FxForm today={kstToday()} />

        {(fx ?? []).length === 0 ? (
          <p className="mt-6 text-body text-muted-text">기록된 환율이 없습니다.</p>
        ) : (
          <AdminTable head={<><Th>적용일</Th><Th>통화쌍</Th><Th>출처</Th><Th numeric>환율</Th></>}>
            {(fx ?? []).map((r) => (
              <tr key={r.id} className="border-b border-outline">
                <Td>{formatKoDate(r.effective_date)}</Td>
                <Td>{r.pair}</Td>
                <Td>{r.source === 'customs_notice' ? '관세청 고시' : r.source === 'market' ? '시장환율' : r.source}</Td>
                <Td numeric>{Number(r.rate).toLocaleString('ko-KR', { maximumFractionDigits: 6 })}</Td>
              </tr>
            ))}
          </AdminTable>
        )}
      </section>
    </>
  );
}
