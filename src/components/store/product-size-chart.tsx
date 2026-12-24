import { formatCell, type SizeChart } from "@/lib/size-charts";

/**
 * 상품 상세의 사이즈표.
 *
 * 값은 `lib/size-charts.ts` 에 있고 **공식 출처로 확인한 것만** 들어 있다. 출처와 확인 날짜를
 * 표 아래에 밝힌다 — 사이즈표는 반품 사유가 되는 정보라 어디서 온 숫자인지 보여야 한다.
 *
 * 다른 상세 섹션과 같은 2단(좌 제목 · 우 본문). 표는 좁은 화면에서 가로로 스크롤한다 —
 * 열을 숨기지 않는다 (DESIGN.md §8).
 *
 * 표가 여럿일 수 있다 — 폴로는 신체 치수 표와 M 사이즈 실측을 함께 보인다.
 */
export function ProductSizeChart({ charts }: { charts: SizeChart[] }) {
  return (
    <section
      id="size-guide"
      className="mt-20 grid scroll-mt-32 gap-8 border-t border-outline pt-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-16"
    >
      <h2 className="text-editorial font-medium text-ink">사이즈</h2>
      <div className="min-w-0 space-y-12">
        {charts.map((chart) => (
          <ChartBlock key={chart.title} chart={chart} />
        ))}
      </div>
    </section>
  );
}

/** 가장 좁은 휴대폰(360px)의 본문 폭. 표 최소 폭이 이보다 넓으면 가로로 밀어야 끝 열이 보인다 */
const NARROW_CONTENT = 328;

function ChartBlock({ chart }: { chart: SizeChart }) {
  const minWidth = 72 + chart.columns.length * 76;
  return (
    <div>
      <p className="text-label font-semibold text-ink">{chart.title}</p>
      {/*
          휴대폰에서 끝 열이 화면 밖에 있는데 밀 수 있다는 표시가 없었다(2026-12-23 점검).
          페이드 그라데이션 대신 캡션 한 줄로 알린다 — 장식 그라데이션은 쓰지 않는다(DESIGN.md §2).
          표가 다 들어가는 태블릿부터는 숨긴다.
        */}
      {minWidth > NARROW_CONTENT && (
        <p className="mt-1 text-meta text-muted-text md:hidden">표를 옆으로 밀면 나머지 치수를 볼 수 있습니다.</p>
      )}

      {/*
          폭은 읽기 폭(640px)까지만 — 화면 끝까지 늘리면 숫자 사이가 멀어 행을 따라 읽기 어렵다.
          최소 폭은 열 수로 정해 넘칠 때만 가로로 스크롤한다.
        */}
      <div className="mt-4 max-w-[var(--measure-prose)] overflow-x-auto">
        <table
          className="w-full border-collapse whitespace-nowrap text-label"
          style={{ minWidth }}
        >
          <thead>
            <tr className="border-y border-outline">
              <th
                scope="col"
                className="py-3 pr-4 text-left font-semibold text-ink"
              >
                {chart.rowHeader ?? '사이즈'}
              </th>
              {chart.columns.map((c) => (
                <th
                  key={c}
                  scope="col"
                  className="px-3 py-3 text-right font-semibold text-ink"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chart.rows.map((r) => (
              <tr key={r.size} className="border-b border-outline">
                <th
                  scope="row"
                  className="py-3 pr-4 text-left font-semibold text-ink"
                >
                  {r.size}
                </th>
                {r.cells.map((c, i) => (
                  <td
                    key={chart.columns[i]}
                    data-numeric
                    className="px-3 py-3 text-right tabular-nums text-ink"
                  >
                    {formatCell(c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="mt-4 space-y-1 text-meta text-muted-text">
        {chart.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>

      <p className="mt-4 text-meta text-muted-text">
        출처:{" "}
        <a
          href={chart.source.url}
          target="_blank"
          // 새 탭 외부 링크 — 열린 쪽이 window.opener 로 이 탭을 조작하지 못하게
          rel="noopener noreferrer"
          className="underline underline-offset-4"
        >
          {chart.source.label}
        </a>{" "}
        ({chart.source.checked} 확인)
      </p>
    </div>
  );
}
