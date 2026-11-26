import Link from 'next/link';
import { AdminHeader, AdminTable, LoadError, NoDatabase, Td, Th } from '@/components/admin/admin-ui';
import { BRAND_LABEL, EXTENSION_NEW_PER_BRAND, EXTENSION_NEW_PER_BRAND_OVERRIDE, INTAKE_MODE, INTAKE_STATUS_KO, extensionQueueNotes, type IntakeBrand } from '@/lib/admin/intake';
import { requireAdminPage } from '@/lib/admin/guard';
import { formatElapsed } from '@/lib/date';
import { hasSupabaseEnv } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils/cn';
import { retryIntake } from './actions';
import { IntakeForm } from './intake-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: '공식몰 URL로 등록' };

/**
 * 공식몰 URL 로 상품 등록하기.
 *
 * 여기서는 주소를 대기열(`intake_requests`)에 넣기만 한다. 수집 PC 의 감시 서비스가
 * 5분마다 대기열을 보고 → 상품 폴더·이미지·가격을 받고 → 카탈로그를 다시 만들고 →
 * DB 에 **새 상품만** 임시저장으로 넣는다(`db:seed --new-only`). 그 뒤 재고 수집 대상에도
 * 저절로 들어간다.
 *
 * 판매 중으로 바꾸는 것은 사람이 한다 — 원산지·소재·취급주의는 법정 표시다 (CLAUDE.md 규칙 5).
 */

const MODE_NOTE: Record<string, string> = {
  server: '5분 안에 받아옵니다',
  extension: `확장 수집(3시간마다) 때 브랜드당 ${EXTENSION_NEW_PER_BRAND}건씩(룰루레몬은 ${EXTENSION_NEW_PER_BRAND_OVERRIDE.lululemon}건씩) 받아옵니다. 확장 팝업의 '지금 수집'으로 앞당길 수 있습니다`,
  bookmarklet: '그 페이지에서 북마클릿을 눌러야 받아옵니다',
};

export default async function AdminIntakePage() {
  const header = (
    <AdminHeader
      title="공식몰 URL로 등록"
      lead="주소만 넣으면 이미지·색상·가격을 받아 임시저장 상품으로 만들고 재고 수집에 넣습니다."
      actions={<Link href="/admin/products" className="text-util font-bold text-ink underline underline-offset-4">상품 목록으로</Link>}
    />
  );
  if (!hasSupabaseEnv()) return <>{header}<NoDatabase what="대기열" /></>;
  await requireAdminPage('/admin/products/intake');

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('intake_requests')
    .select('id, url, brand_slug, status, message, product_slug, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(100);
  const rows = data ?? [];

  // 대기 순번은 최근 100건이 아니라 대기 중인 요청 전체로 센다
  const { data: waiting } = await supabase
    .from('intake_requests')
    .select('id, brand_slug, created_at')
    .eq('status', 'waiting');
  const queueNote = extensionQueueNotes(waiting ?? []);

  // 등록된 상품의 수정 화면으로 바로 가게 id 를 찾는다
  const slugs = [...new Set(rows.flatMap((r) => (r.product_slug ? [r.product_slug] : [])))];
  const { data: products } = slugs.length
    ? await supabase.from('products').select('id, slug, name').in('slug', slugs)
    : { data: [] as { id: string; slug: string; name: string }[] };
  const bySlug = new Map((products ?? []).map((p) => [p.slug, p]));

  return (
    <>
      {header}

      <section className="mt-10 border border-outline p-6">
        <h2 className="text-editorial font-bold text-ink">주소 넣기</h2>
        <IntakeForm />
      </section>

      <section className="mt-10">
        <h2 className="text-editorial font-bold text-ink">브랜드별 받는 방법</h2>
        <ul className="mt-3 flex flex-col gap-1 text-body text-ink">
          {(Object.keys(INTAKE_MODE) as IntakeBrand[]).map((b) => (
            <li key={b}>
              <span className="font-bold">{BRAND_LABEL[b]}</span>{' '}
              <span className="text-muted-text">— {INTAKE_MODE[b] === 'unsupported' ? '아직 지원하지 않습니다' : MODE_NOTE[INTAKE_MODE[b]]}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-meta text-muted-text">
          등록된 상품은 임시저장 상태입니다. 상품 화면에서 원산지·소재·취급주의를 채우고 판매 중으로 바꿔 주십시오.
          스토어 화면에 보이려면 코드를 배포해야 합니다.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-editorial font-bold text-ink">최근 요청</h2>
        {error && <LoadError what="대기열" />}
        {!error && rows.length === 0 && <p className="mt-4 text-body text-muted-text">아직 넣은 주소가 없습니다.</p>}
        {rows.length > 0 && (
          <AdminTable head={<><Th>상태</Th><Th>브랜드</Th><Th>주소</Th><Th>내용</Th><Th>마지막 변경</Th></>}>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-outline">
                <Td className={cn('whitespace-nowrap font-bold', r.status === 'failed' ? 'text-sale' : r.status === 'done' ? 'text-ink' : 'text-muted-text')}>
                  {INTAKE_STATUS_KO[r.status] ?? r.status}
                </Td>
                <Td className="whitespace-nowrap">{r.brand_slug ? BRAND_LABEL[r.brand_slug as IntakeBrand] ?? r.brand_slug : '—'}</Td>
                <Td className="max-w-[360px] break-all text-meta">
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-ink underline underline-offset-4">{r.url}</a>
                </Td>
                <Td className="text-meta">
                  {r.product_slug && bySlug.get(r.product_slug) ? (
                    <Link href={`/admin/products/${bySlug.get(r.product_slug)!.id}/edit`} className="text-ink underline underline-offset-4">
                      {bySlug.get(r.product_slug)!.name} — 고시 항목 채우기
                    </Link>
                  ) : r.product_slug ? (
                    <span>{r.product_slug}</span>
                  ) : null}
                  {r.status === 'waiting' && queueNote.has(r.id) ? (
                    <div className="text-muted-text">{queueNote.get(r.id)}</div>
                  ) : (
                    r.message && <div className="text-muted-text">{r.message}</div>
                  )}
                  {r.status === 'failed' && (
                    <form action={retryIntake} className="mt-2">
                      <input type="hidden" name="id" value={r.id} />
                      <button type="submit" className="h-9 rounded-ghost border border-outline px-3 text-meta font-bold text-ink hover:border-ink">
                        다시 시도
                      </button>
                    </form>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-muted-text">{formatElapsed(r.updated_at)}</Td>
              </tr>
            ))}
          </AdminTable>
        )}
      </section>
    </>
  );
}
