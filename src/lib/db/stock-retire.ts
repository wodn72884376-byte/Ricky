/**
 * 수집이 더 이상 갱신하지 못하는 공급처 리스팅을 정리한다 (2026-11-10).
 *
 * 적재는 원래 "이번 회차에 안 담긴 행은 건드리지 않는다"(scripts/load-stock.mjs 머리말).
 * 수집이 실패했을 뿐인데 품절로 적으면 멀쩡한 상품이 판매 중지되기 때문이다.
 * 그 원칙 때문에 **고칠 길이 없는 행**까지 '확인 만료'로 쌓였다 — 실측 388행:
 *
 *   1. 페이지는 이번에 잘 읽었는데 그 색상·사이즈가 페이지에 없다 → 공식몰이 내렸다(단종).
 *      마지막 값('재고 있음')이 그대로 얼어 있었다.
 *   2. 그 주소를 아무도 수집하지 않는다 → 같은 옵션이 다른 주소로 옮겨 갔거나(대체),
 *      상품이 공식몰에서 사라져 수집 대상에서 빠졌다(방치).
 *
 * 둘 다 "수집 실패"가 아니다 — 수집은 성공했고, 답이 "없다"였다. 그래서 1은 단종으로 적고
 * 2는 리스팅을 끈다. 판매를 여는 쪽으로는 아무것도 바꾸지 않는다(규칙 6).
 *
 * **건드리지 않는 것:** 주소는 수집됐는데 옵션과 하나도 맞지 않은 경우(예: 랄프로렌이 사이즈를
 * 빼고 색상만 준 페이지). 그건 우리 수집기가 못 읽은 것이지 공식몰이 내린 게 아니다 —
 * 단종으로 적으면 고객 화면에 없는 품절이 생긴다. 관리자 화면에 '확인 만료'로 남아야 고친다.
 *
 * 단종으로 잘못 적혀도 스스로 낫는다: 다음 회차에 그 옵션이 다시 보이면 적재 upsert 가 덮는다.
 */

export type ActiveListing = {
  id: string;
  variant_id: string;
  product_url: string;
  last_success_at: string | null;
  /** 이 리스팅이 가리키는 옵션의 색상 (product_variants.color) */
  color: string;
  /** 지금 적힌 공식몰 재고. 없으면 '판매 가능'으로 보고 판정한다 */
  availability?: string;
};

export type ObservedListing = {
  variant_id: string;
  product_url: string;
  /** 이번 적재가 쓴 관측 시각 */
  last_checked_at: string;
};

export type CleanupPlan = {
  /** 페이지에서 사라진 색상·사이즈. `at` 은 그 페이지를 읽은 시각 */
  discontinue: { id: string; at: string; why: 'colour' | 'size' | 'gone' }[];
  /** 아무도 수집하지 않는 주소 */
  deactivate: { id: string; why: 'superseded' | 'abandoned' }[];
  /**
   * 페이지는 열리는데 옵션을 하나도 못 읽은 주소의 '판매 가능' 리스팅 (2026-12-16).
   * 단종이 아니라 **미확인(unknown)** 으로 내린다 — 판매만 닫고, 다시 읽히면 적재 upsert 가 되돌린다.
   */
  unconfirm: { id: string; at: string }[];
};

/** 한 페이지를 한 번 읽는 동안 생기는 시각 차이. 색상을 눌러 가며 읽어도 1분 안에 끝난다 */
const SAME_CAPTURE_MS = 15 * 60_000;

export function planListingCleanup(input: {
  active: ActiveListing[];
  observed: ObservedListing[];
  /** 이번 적재 창(기본 24h)에 수집기가 읽은 주소 전부 — 옵션과 맞았든 아니든 */
  collectedUrls: ReadonlySet<string>;
  now: Date;
  /** 이 기간 넘게 성공이 없고 수집 대상도 아니면 방치로 본다 */
  abandonDays?: number;
  /**
   * 공식몰이 404 를 돌려준 주소 → 그 시각 (2026-12-14).
   * 알로처럼 색상마다 주소가 따로인 사이트는 색상을 내리면 그 주소만 404 가 된다.
   * 차단(429)과 달리 '없다'는 확정 응답이라 단종으로 적는다. 그 뒤에 같은 주소가 다시 읽히면
   * 404 는 낡은 답이므로 무시하고, 적재 upsert 가 옵션을 되살린다.
   */
  gone?: ReadonlyMap<string, string>;
  /**
   * 페이지는 열렸는데 옵션 정보가 하나도 없던 주소 → 그 시각 (2026-12-16).
   * 수집기가 **같은 사이트의 다른 페이지는 이번 회차에 읽어 냈을 때만** 싣는다 — 사이트 전체
   * 마크업이 바뀐 경우를 여기로 흘려보내지 않기 위해서다. 그래도 단종이라 단정할 근거는 없으므로
   * 미확인으로만 내린다. 실측: 코치 4개 가방이 며칠째 이 상태인데 마지막 '재고 있음'으로 남아 있었다.
   */
  unreadable?: ReadonlyMap<string, string>;
}): CleanupPlan {
  const abandonMs = (input.abandonDays ?? 7) * 86_400_000;

  // 주소마다 가장 최근에 읽은 시각과, 그 회차에 보인 옵션
  const latestAt = new Map<string, number>();
  for (const o of input.observed) {
    const t = Date.parse(o.last_checked_at);
    if (Number.isFinite(t) && t > (latestAt.get(o.product_url) ?? -Infinity)) latestAt.set(o.product_url, t);
  }
  const seenInLatest = new Set<string>();
  /** 옵션 → 이번 적재가 다른 주소에서 그 옵션을 본 가장 최근 시각 */
  const observedVariants = new Map<string, number>();
  for (const o of input.observed) {
    const t = Date.parse(o.last_checked_at);
    if (!(t <= (observedVariants.get(o.variant_id) ?? -Infinity))) observedVariants.set(o.variant_id, t);
    const top = latestAt.get(o.product_url)!;
    if (Date.parse(o.last_checked_at) >= top - SAME_CAPTURE_MS) seenInLatest.add(`${o.product_url}|${o.variant_id}`);
  }
  // 최근 회차에 보인 색상 — 사이즈만 빠졌는지, 색상이 통째로 빠졌는지 가른다(보고용)
  const coloursSeen = new Map<string, Set<string>>();
  const colourOf = new Map(input.active.map((l) => [l.variant_id, l.color]));
  for (const key of seenInLatest) {
    const [url, variantId] = splitKey(key);
    const c = colourOf.get(variantId);
    if (c === undefined) continue;
    (coloursSeen.get(url) ?? coloursSeen.set(url, new Set()).get(url)!).add(c);
  }

  const plan: CleanupPlan = { discontinue: [], deactivate: [], unconfirm: [] };
  const now = input.now.getTime();

  for (const l of input.active) {
    const top = latestAt.get(l.product_url);
    const success = l.last_success_at ? Date.parse(l.last_success_at) : NaN;

    const goneIso = input.gone?.get(l.product_url);
    const goneAt = goneIso ? Date.parse(goneIso) : NaN;
    // 404 가 그 주소의 마지막 소식이면 단종. 그보다 뒤에 읽혔거나 성공했으면 404 는 지난 일이다
    if (Number.isFinite(goneAt) && !(top !== undefined && top >= goneAt) && !(Number.isFinite(success) && success > goneAt)) {
      plan.discontinue.push({ id: l.id, at: new Date(goneAt).toISOString(), why: 'gone' });
      continue;
    }

    const unreadIso = input.unreadable?.get(l.product_url);
    const unreadAt = unreadIso ? Date.parse(unreadIso) : NaN;
    // 404 와 같은 규칙 — 그보다 뒤에 읽혔거나 성공했으면 지난 일이다
    if (
      Number.isFinite(unreadAt) &&
      !(top !== undefined && top >= unreadAt) &&
      !(Number.isFinite(success) && success > unreadAt)
    ) {
      if (l.availability === undefined || l.availability === 'in_stock' || l.availability === 'low_stock') {
        plan.unconfirm.push({ id: l.id, at: new Date(unreadAt).toISOString() });
      }
      continue;
    }

    if (top !== undefined) {
      // 이 주소는 이번에 읽혔다
      if (seenInLatest.has(`${l.product_url}|${l.variant_id}`)) continue;
      // 같은 회차에 따로 적힌 행(같은 페이지의 다른 관측)이면 건드리지 않는다
      if (Number.isFinite(success) && success >= top - SAME_CAPTURE_MS) continue;
      plan.discontinue.push({
        id: l.id,
        at: new Date(top).toISOString(),
        why: coloursSeen.get(l.product_url)?.has(l.color) ? 'size' : 'colour',
      });
      continue;
    }

    // 수집은 됐는데 옵션과 하나도 안 맞은 주소 — 수집기가 못 읽은 것. 남겨서 보이게 한다
    if (input.collectedUrls.has(l.product_url)) continue;

    /*
     * 다른 주소에서 그 옵션을 봤다 → 옮겨 갔다. 단 **이 주소가 그 뒤에 성공했으면 아니다** (2026-12-20).
     * 수집하는 컴퓨터가 둘이면 이 적재가 모르는 주소를 다른 컴퓨터가 더 최근에 읽는다.
     * 실측: PC 의 며칠 묵은 파일로 노트북이 방금 읽은 리스팅 70행을 끌 뻔했다.
     */
    const elsewhereAt = observedVariants.get(l.variant_id);
    if (elsewhereAt !== undefined && Number.isFinite(success) && success > elsewhereAt) continue;
    if (elsewhereAt !== undefined) {
      plan.deactivate.push({ id: l.id, why: 'superseded' });
    } else if (Number.isFinite(success) && now - success > abandonMs) {
      plan.deactivate.push({ id: l.id, why: 'abandoned' });
    }
    // 한 번도 성공 못 한 행(never)은 그대로 둔다 — 등록 직후일 수 있다
  }

  return plan;
}

function splitKey(key: string): [string, string] {
  const i = key.lastIndexOf('|');
  return [key.slice(0, i), key.slice(i + 1)];
}
