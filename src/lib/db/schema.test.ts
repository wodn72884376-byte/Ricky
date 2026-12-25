import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createTestDb } from './test-db';

let db: PGlite;

beforeAll(async () => { db = await createTestDb(); }, 60_000);
afterAll(async () => { await db?.close(); });

/**
 * 회원 한 명. `auth.users` 에 넣으면 `handle_new_user()` 트리거가 `customers` 를 만든다 —
 * 여기서 customers 를 직접 넣지 않는 이유는, 그 경로가 실제 가입 경로가 아니기 때문이다.
 */
async function seedCustomer(email: string | null = 'member@example.com') {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, '{"name":"김재우"}') returning id`,
    [email],
  );
  return rows[0]!.id;
}

/** 테스트용 최소 주문 한 건에 필요한 부속을 만든다. */
async function seedVariant() {
  const { rows } = await db.query<{ id: string }>(`
    with b as (select id from brands where slug = 'arcteryx'),
    p as (
      insert into products (brand_id, name, slug, category, origin_country, status,
                            material, care, manufacturer, as_contact, smartstore_url)
      select b.id, '베타 LT 자켓', 'beta-lt-' || gen_random_uuid(), 'outerwear', 'CA', 'active',
             '겉감 나일론 100%', '드라이클리닝 금지', 'Arc''teryx Equipment', 'RICKY 고객센터',
             'https://smartstore.naver.com/ricky/products/1' from b
      returning id
    )
    insert into product_variants (product_id, sku, size, color, cost_cad_cents, price_krw, stock_type)
    select p.id, 'SKU-' || gen_random_uuid(), 'M', 'Black', 45000, 742000, 'preheld' from p
    returning id
  `);
  return rows[0]!.id;
}

async function insertOrder(overrides: Record<string, unknown> = {}) {
  const base = {
    customer_id: await seedCustomer(),
    receiver_name: '김재우',
    receiver_phone: '010-1234-5678',
    postcode: '06236',
    address1: '서울시 강남구',
    pccc: 'P123456789012',
    subtotal_krw: 742_000,
    shipping_krw: 18_000,
    total_krw: 760_000,
    contact_email: 'member@example.com',
    ...overrides,
  };
  const cols = Object.keys(base);
  const vals = cols.map((_, i) => `$${i + 1}`);
  const { rows } = await db.query<{ order_no: string }>(
    `insert into orders (${cols.join(',')}) values (${vals.join(',')}) returning order_no`,
    Object.values(base),
  );
  return rows[0]!.order_no;
}

describe('주문번호 생성 (docs/IA.md §5-2)', () => {
  it('R + YYMMDD + 6자 Crockford Base32 형식이다', async () => {
    const orderNo = await insertOrder();
    expect(orderNo).toMatch(/^R\d{6}-[0-9A-HJKMNP-TV-Z]{6}$/);
  });

  it('혼동하기 쉬운 문자(I·L·O·U)를 쓰지 않는다', async () => {
    const { rows } = await db.query<{ n: string }>(
      `select generate_order_no() as n from generate_series(1, 300)`,
    );
    const suffixes = rows.map((r) => r.n.split('-')[1]!).join('');
    for (const ch of ['I', 'L', 'O', 'U']) {
      expect(suffixes).not.toContain(ch);
    }
  });

  it('순차적이지 않다 — 연속 생성분이 서로 인접하지 않는다', async () => {
    const { rows } = await db.query<{ n: string }>(
      `select generate_order_no() as n from generate_series(1, 200)`,
    );
    const unique = new Set(rows.map((r) => r.n));
    // 32^6 공간에서 200개를 뽑으면 충돌 확률은 사실상 0이다
    expect(unique.size).toBe(200);
  });

  it('중복되면 재시도한다 — unique 제약에 걸려 INSERT가 실패하지 않는다', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) seen.add(await insertOrder());
    expect(seen.size).toBe(25);
  });
});

describe('회원 전용 주문 (20260829000008_members_only.sql)', () => {
  it('customer_id 없이는 주문이 성립하지 않는다', async () => {
    await expect(insertOrder({ customer_id: null })).rejects.toThrow();
  });

  it('contact_email 없이는 주문이 성립하지 않는다 — 연락 수단은 주문마다 확정된다', async () => {
    await expect(insertOrder({ contact_email: null })).rejects.toThrow();
  });

  it('형식이 아닌 이메일을 거부한다', async () => {
    await expect(insertOrder({ contact_email: 'not-an-email' })).rejects.toThrow();
  });

  it('주문 기록이 있는 회원은 지워지지 않는다 — 거래 기록 보존', async () => {
    const customerId = await seedCustomer('keep@example.com');
    await insertOrder({ customer_id: customerId });
    await expect(db.query(`delete from customers where id = $1`, [customerId])).rejects.toThrow(
      /orders_customer_id_fkey/,
    );
  });
});

describe('소셜 가입 트리거 (20260829000008_members_only.sql A)', () => {
  it('가입하면 customers 행이 자동으로 생긴다', async () => {
    const id = await seedCustomer('new@example.com');
    const { rows } = await db.query<{ email: string; name: string }>(
      `select email, name from customers where id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({ email: 'new@example.com', name: '김재우' });
  });

  it('이메일을 주지 않는 계정(네이버)도 회원이 된다', async () => {
    const id = await seedCustomer(null);
    const { rows } = await db.query<{ email: string | null }>(
      `select email from customers where id = $1`,
      [id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBeNull();
  });
});

describe('개인통관고유부호 제약 (PROJECT.md §3)', () => {
  it('P + 12자리가 아니면 거부한다', async () => {
    await expect(insertOrder({ pccc: 'P12345' })).rejects.toThrow();
    await expect(insertOrder({ pccc: '1234567890123' })).rejects.toThrow();
  });
});

describe('후기 (docs/IA.md §5-5)', () => {
  it('구매 항목 없이는 작성할 수 없다', async () => {
    await expect(
      db.query(`insert into reviews (order_item_id, rating, body) values (gen_random_uuid(), 5, '좋아요')`),
    ).rejects.toThrow();
  });

  it('한 주문 항목에 후기는 하나뿐이다', async () => {
    const variantId = await seedVariant();
    const orderNo = await insertOrder({ contact_email: 'reviewer@example.com' });
    const { rows } = await db.query<{ id: string }>(
      `insert into order_items (order_id, variant_id, qty, unit_price_krw, product_name_snapshot)
       select o.id, $1, 1, 742000, '베타 LT 자켓' from orders o where o.order_no = $2
       returning id`,
      [variantId, orderNo],
    );
    const itemId = rows[0]!.id;
    await db.query(`insert into reviews (order_item_id, rating, body) values ($1, 5, '정품 확인했어요')`, [itemId]);
    await expect(
      db.query(`insert into reviews (order_item_id, rating, body) values ($1, 4, '두 번째')`, [itemId]),
    ).rejects.toThrow();
  });
});

describe('재입고 알림 (docs/IA.md §5-4 · 회원 전용)', () => {
  const insertAlert = (variantId: string, customerId: string) =>
    db.query(`insert into restock_alerts (variant_id, customer_id) values ($1, $2)`, [
      variantId,
      customerId,
    ]);

  it('같은 옵션에 같은 회원이 중복 신청되지 않는다', async () => {
    const variantId = await seedVariant();
    const customerId = await seedCustomer('alert@example.com');
    await insertAlert(variantId, customerId);
    await expect(insertAlert(variantId, customerId)).rejects.toThrow();
  });

  it('비회원은 신청할 수 없다 — 알림을 보낼 주체가 정해지지 않는다', async () => {
    const variantId = await seedVariant();
    await expect(
      db.query(`insert into restock_alerts (variant_id, contact_email) values ($1, 'a@example.com')`, [
        variantId,
      ]),
    ).rejects.toThrow();
  });

  // 이메일이 없는 회원(네이버)도 신청할 수 있어야 한다. 신원은 계정이지 이메일이 아니다.
  it('이메일 없는 회원도 신청할 수 있다', async () => {
    const variantId = await seedVariant();
    const customerId = await seedCustomer(null);
    await expect(insertAlert(variantId, customerId)).resolves.toBeTruthy();
  });
});

describe('성별 · BEST 큐레이션 (내비게이션 축)', () => {
  it('gender 기본값은 unisex다 — 등록 시 한쪽을 억지로 고르게 하지 않는다', async () => {
    await seedVariant();
    const { rows } = await db.query<{ gender: string }>(
      `select gender from products order by created_at desc limit 1`,
    );
    expect(rows[0]!.gender).toBe('unisex');
  });

  it('허용되지 않은 카테고리를 거부한다 — 내비게이션이 이 값으로 라우팅된다', async () => {
    await expect(
      db.query(`insert into products (brand_id, name, slug, category, status)
                select id, 'x', 'x-' || gen_random_uuid(), '아우터', 'draft' from brands limit 1`),
    ).rejects.toThrow(/products_category_valid/);
  });

  it('featured_rank는 양수여야 한다', async () => {
    await expect(
      db.query(`insert into products (brand_id, name, slug, category, featured_rank, status)
                select id, 'x', 'x-' || gen_random_uuid(), 'top', 0, 'draft' from brands limit 1`),
    ).rejects.toThrow();
  });
});

describe('스토어 노출 뷰 — 원가가 새지 않는다 (PROJECT.md §3.1)', () => {
  it('store_variants에 원가·마진 컬럼이 없다', async () => {
    const { rows } = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'store_variants'`,
    );
    const cols = rows.map((r) => r.column_name);
    expect(cols).toContain('price_krw');
    // 내비게이션이 쓰는 축도 뷰에 있어야 한다
    for (const needed of ['gender', 'category', 'featured_rank']) {
      expect(cols).toContain(needed);
    }
    for (const leaked of ['cost_cad_cents', 'fx_cad_krw', 'margin_rate']) {
      expect(cols).not.toContain(leaked);
    }
  });
});

/**
 * 20260830000011 — 컬럼 단위 grant.
 *
 * RLS는 행 단위라 `orders_self_read` 같은 정책은 통과한 행의 **모든** 컬럼을 내보낸다.
 * 뷰를 만들어 둔 것만으로는 기반 테이블이 막히지 않는다 — 실제로 익명 요청이
 * `product_variants.cost_cad_cents` 를 읽을 수 있었다.
 *
 * PGlite에는 Supabase의 기본 grant(`grant all ... to anon, authenticated`)가 없으므로
 * "회수됐다"는 검사는 여기서 자동으로 통과한다. 의미가 있는 것은 **명시적으로 준 쪽**이다 —
 * 아래 허용 컬럼 검사는 이 마이그레이션이 있어야만 통과한다.
 */
describe('컬럼 단위 grant — 원가·환율이 고객 롤에 없다 (CLAUDE.md 규칙 1)', () => {
  /** 마이그레이션 20260830000011의 denylist + 이후 grant 하지 않은 칸 */
  const SECRET: Record<string, string[]> = {
    orders: [
      'fx_cad_krw',
      // 20261221000031 — Stripe 정산(환율·수수료)과 분쟁은 관리자 전용
      'stripe_balance_txn_id',
      'settled_gross_cad_cents',
      'stripe_fee_cad_cents',
      'settled_net_cad_cents',
      'stripe_fx_rate',
      'refunded_cad_cents',
      'dispute_status',
      'dispute_opened_at',
      'stripe_livemode',
      'dispute_loss_cad_cents',
      'dispute_fee_cad_cents',
    ],
    order_items: ['cost_snapshot_cad_cents'],
    shipments: ['shipping_cost_cad_cents'],
  };

  async function columnsOf(table: string) {
    const { rows } = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = $1`,
      [table],
    );
    return rows.map((r) => r.column_name);
  }

  async function granted(table: string, column: string) {
    const { rows } = await db.query<{ ok: boolean }>(
      `select has_column_privilege('authenticated', $1, $2, 'select') as ok`,
      [`public.${table}`, column],
    );
    return rows[0]!.ok;
  }

  for (const [table, secrets] of Object.entries(SECRET)) {
    it(`${table} — 원가·환율 컬럼은 authenticated에 없다`, async () => {
      for (const column of secrets) {
        expect(await granted(table, column)).toBe(false);
      }
    });

    /*
      컬럼을 추가하는 마이그레이션이 grant를 빠뜨리면 여기서 깨진다.
      빠뜨린 컬럼은 런타임에 `permission denied` 로 나타나는데, 우리 조회는
      전부 try/catch 안에 있어서 "주문을 볼 수 없어요"로 조용히 둔갑한다.
    */
    it(`${table} — 나머지 컬럼은 전부 grant 되어 있다`, async () => {
      const missing: string[] = [];
      for (const column of await columnsOf(table)) {
        if (secrets.includes(column)) continue;
        if (!(await granted(table, column))) missing.push(column);
      }
      expect(missing).toEqual([]);
    });
  }

  it('product_variants 공개 읽기 정책이 없다 — 스토어는 store_variants 뷰로만 읽는다', async () => {
    const { rows } = await db.query<{ policyname: string }>(
      `select policyname from pg_policies
        where schemaname = 'public' and tablename = 'product_variants'`,
    );
    const names = rows.map((r) => r.policyname);
    expect(names).not.toContain('variants_public_read');
    // 관리자 경로는 남아 있어야 한다 — 상품 등록·수정이 원가를 쓴다
    expect(names).toContain('product_variants_admin_all');
  });
});

/**
 * 20260830000012 — 게시 게이트.
 *
 * `products_public_read` 정책은 `status = 'active'` 를 걸지만, 스토어가 실제로 읽는
 * `store_variants` 는 `security_invoker = off` 라 그 RLS를 우회한다. 뷰의 where 절이
 * 게이트를 직접 들고 있지 않으면 미게시 상품이 그대로 매대에 오른다.
 */
describe('store_variants — 미게시 상품은 뷰에 없다', () => {
  it('draft는 뷰에 안 나오고, active로 바꾸면 나온다', async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into products (brand_id, name, slug, category, origin_country, status,
                             material, care, manufacturer, as_contact, smartstore_url)
       select id, '게시 게이트 테스트', 'view-gate-' || gen_random_uuid(), 'outerwear', 'CA', 'draft',
              '겉감 나일론 100%', '드라이클리닝 금지', '테스트 법인', '02-000-0000',
              'https://smartstore.naver.com/ricky/products/1'
         from brands limit 1
       returning id`,
    );
    const productId = rows[0]!.id;

    await db.query(
      `insert into product_variants (product_id, sku, size, color, price_krw, stock_type)
       values ($1, 'VIEW-GATE-M', 'M', 'Black', 100000, 'on_demand')`,
      [productId],
    );

    const inView = async () => {
      const { rows: r } = await db.query<{ n: number }>(
        `select count(*)::int as n from store_variants where product_id = $1`,
        [productId],
      );
      return r[0]!.n;
    };

    // 옵션은 active 인데 상품이 draft다 — 팔 수 없는 것은 뷰에 없어야 한다
    expect(await inView()).toBe(0);

    await db.query(`update products set status = 'active' where id = $1`, [productId]);
    expect(await inView()).toBe(1);

    // 게시를 내리면 다시 사라진다
    await db.query(`update products set status = 'paused' where id = $1`, [productId]);
    expect(await inView()).toBe(0);
  });
});


describe('상품 정보 제공 고시 게이트', () => {
  /** 값은 파라미터로 넘긴다 — `Arc'teryx`의 아포스트로피가 문자열 조립을 깨뜨린다. */
  function insertProduct(status: string, d: Partial<typeof FULL> = {}) {
    return db.query(
      `insert into products (brand_id, name, slug, category, origin_country, status,
                             material, care, manufacturer, as_contact, smartstore_url)
       select id, '테스트 상품', 'gate-' || gen_random_uuid(), 'outerwear', $1, $2, $3, $4, $5, $6, $7
       from brands where slug = 'arcteryx'`,
      [
        d.origin_country === null ? null : 'CA',
        status,
        d.material ?? null,
        d.care ?? null,
        d.manufacturer ?? null,
        d.as_contact ?? null,
        d.smartstore_url === null ? null : FULL.smartstore_url,
      ],
    );
  }

  const FULL = {
    material: '겉감 나일론 100%',
    care: '드라이클리닝 금지',
    manufacturer: "Arc'teryx Equipment",
    as_contact: 'RICKY 고객센터',
    origin_country: 'CA' as string | null,
    smartstore_url: 'https://smartstore.naver.com/ricky/products/1' as string | null,
  };

  it('draft는 고시 항목이 비어 있어도 저장된다 — 등록 도중에 막지 않는다', async () => {
    await expect(insertProduct('draft')).resolves.toBeDefined();
  });

  it('고시 항목이 채워지면 active로 게시할 수 있다', async () => {
    await expect(insertProduct('active', FULL)).resolves.toBeDefined();
  });

  it('소재가 비면 active로 게시할 수 없다', async () => {
    await expect(insertProduct('active', { ...FULL, material: undefined })).rejects.toThrow();
  });

  it('A/S 연락처가 비면 active로 게시할 수 없다', async () => {
    await expect(insertProduct('active', { ...FULL, as_contact: undefined })).rejects.toThrow();
  });

  it('원산지가 없으면 active로 게시할 수 없다 — 브랜드 국적으로 추정하지 않는다', async () => {
    await expect(insertProduct('active', { ...FULL, origin_country: null })).rejects.toThrow();
  });

  /*
   * 스마트스토어 주소는 게시 조건이 아니다 (20260831000015).
   *
   * 예전엔 "살 수 없는 상품을 판매 중으로 두지 않는다" 로 막았는데, 스토어 개설 전이라
   * 주소가 전부 비어 **아무것도 게시할 수 없었다.** 게시가 없으면 store_variants 가 비고
   * 재고 연동이 화면까지 오지 못한다.
   *
   * 살 수 없다는 사실은 화면이 이미 정직하게 말한다 — 구매 경로가 없으면 `바로 구매` 를
   * 그리지 않고 "아직 판매를 준비하고 있어요" 를 보여 준다(product-main.tsx).
   */
  it('스마트스토어 주소가 없어도 게시할 수 있다 — 화면이 판매 준비 중으로 알린다', async () => {
    await expect(insertProduct('active', { ...FULL, smartstore_url: null })).resolves.toBeDefined();
  });

  it('그래도 고시 항목은 그대로 요구한다 — 법이 요구하는 표기다', async () => {
    await expect(
      insertProduct('active', { ...FULL, smartstore_url: null, care: undefined }),
    ).rejects.toThrow();
  });

  it('네이버가 아닌 주소는 아예 저장되지 않는다', async () => {
    await expect(
      db.query(
        `insert into products (brand_id, name, slug, category, status, smartstore_url)
         select id, '테스트 상품', 'bad-' || gen_random_uuid(), 'outerwear', 'draft', $1
         from brands where slug = 'arcteryx'`,
        ['https://example.com/products/1'],
      ),
    ).rejects.toThrow();
  });
});

describe('확장 브랜드', () => {
  it('신규 4개 브랜드는 active=false로 들어간다 — 매입 전이다', async () => {
    const { rows } = await db.query<{ slug: string; active: boolean }>(
      `select slug, active from brands where slug in ('polo','tommy','canada-goose','nobis') order by slug`,
    );
    expect(rows.map((r) => r.slug)).toEqual(['canada-goose', 'nobis', 'polo', 'tommy']);
    expect(rows.every((r) => r.active === false)).toBe(true);
  });

  it('어댑터를 만들기 전이므로 monitor_adapter는 비어 있다', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from brands where slug in ('polo','tommy','canada-goose','nobis') and monitor_adapter is not null`,
    );
    expect(rows[0]!.n).toBe(0);
  });
});

describe('판매 유효 기간 48시간 (20261215000026 게이트 제거 → 20261222000033_stock_sell_window.sql)', () => {
  async function seedOnDemandVariant(availability: string, lastSuccessSql: string) {
    const { rows } = await db.query<{ variant_id: string }>(`
      with b as (select id from brands where slug = 'lululemon'),
      p as (
        insert into products (brand_id, name, slug, category, origin_country, status,
                              material, care, manufacturer, as_contact)
        select b.id, 'Define Jacket', 'lulu-gate-' || gen_random_uuid(), 'outerwear', 'VN', 'active',
               '나일론 81%', '찬물 세탁', 'lululemon', 'RICKY 고객센터' from b
        returning id, brand_id
      ),
      v as (
        insert into product_variants (product_id, sku, size, color, cost_cad_cents, price_krw, stock_type)
        select p.id, 'SKU-' || gen_random_uuid(), '4', 'Black', 12800, 199000, 'on_demand' from p
        returning id
      )
      insert into supplier_listings (variant_id, brand_id, product_url, availability, last_success_at)
      select v.id, p.brand_id, 'https://shop.lululemon.com/en-ca/p/define/' || v.id, $1::availability_state, ${lastSuccessSql}
      from v, p
      returning variant_id
    `, [availability]);
    return rows[0]!.variant_id;
  }

  const purchasable = async (vid: string) =>
    (await db.query<{ purchasable: boolean }>(`select purchasable from store_variants where variant_id = $1`, [vid])).rows[0]?.purchasable;

  it('6시간을 넘겨도 48시간 안의 in_stock 확인값은 판매 가능이다 — 6시간은 경보 기준일 뿐이다', async () => {
    expect(await purchasable(await seedOnDemandVariant('in_stock', `now() - interval '24 hours'`))).toBe(true);
  });

  it('마지막 성공 확인이 48시간을 넘기면 재고 있음이어도 판매 불가다 (2026-12-22)', async () => {
    expect(await purchasable(await seedOnDemandVariant('in_stock', `now() - interval '72 hours'`))).toBe(false);
  });

  it('기간은 settings.stock_sell_window 로 바꾼다 — 마이그레이션 없이', async () => {
    const vid = await seedOnDemandVariant('in_stock', `now() - interval '72 hours'`);
    await db.query(`update settings set value = '{"hours": 96}' where key = 'stock_sell_window'`);
    try {
      expect(await purchasable(vid)).toBe(true);
    } finally {
      await db.query(`update settings set value = '{"hours": 48}' where key = 'stock_sell_window'`);
    }
  });

  it('색상 노출(store_stock_status)도 같은 기간을 쓴다', async () => {
    const vid = await seedOnDemandVariant('in_stock', `now() - interval '72 hours'`);
    const { rows } = await db.query<{ sellable: boolean; checked: boolean }>(
      `select s.sellable, s.checked from store_stock_status s
         join products p on p.slug = s.slug join product_variants v on v.product_id = p.id
        where v.id = $1`,
      [vid],
    );
    expect(rows[0]).toEqual({ sellable: false, checked: true });
  });

  it('한 번도 확인되지 않은(last_success_at null) 옵션은 여전히 판매 불가다', async () => {
    const vid = await seedOnDemandVariant('in_stock', 'null');
    const { rows } = await db.query<{ purchasable: boolean }>(
      `select purchasable from store_variants where variant_id = $1`,
      [vid],
    );
    expect(rows[0]?.purchasable).toBe(false);
  });

  it('공식몰 품절(out_of_stock)은 여전히 판매 불가다', async () => {
    const vid = await seedOnDemandVariant('out_of_stock', 'now()');
    const { rows } = await db.query<{ purchasable: boolean }>(
      `select purchasable from store_variants where variant_id = $1`,
      [vid],
    );
    expect(rows[0]?.purchasable).toBe(false);
  });
});

describe('새 색상 후보 (20261222000034_colour_candidates.sql)', () => {
  async function product() {
    const { rows } = await db.query<{ id: string }>(`
      insert into products (brand_id, name, slug, category, status)
      select id, 'Sweater Jacket', 'polo-cand-' || gen_random_uuid(), 'outerwear', 'draft' from brands where slug = 'polo'
      returning id`);
    return rows[0]!.id;
  }

  it('같은 상품·색상은 한 줄이다 — 적재가 갱신하고 새로 쌓지 않는다', async () => {
    const pid = await product();
    await db.query(`insert into colour_candidates (product_id, colour, url) values ($1, 'Hunter Navy', 'https://www.ralphlauren.ca/x/100103909.html')`, [pid]);
    await expect(
      db.query(`insert into colour_candidates (product_id, colour, url) values ($1, 'Hunter Navy', 'https://www.ralphlauren.ca/x/100103909.html')`, [pid]),
    ).rejects.toThrow(/duplicate key|unique/);
  });

  it('상태는 new · requested · ignored · added 뿐이고 기본은 new 다', async () => {
    const pid = await product();
    const { rows } = await db.query<{ status: string }>(
      `insert into colour_candidates (product_id, colour, url) values ($1, 'Polo Black', 'https://x/1.html') returning status`,
      [pid],
    );
    expect(rows[0]?.status).toBe('new');
    await expect(db.query(`update colour_candidates set status = 'done' where product_id = $1`, [pid])).rejects.toThrow(/check/);
  });

  it('원가가 담긴 표라 RLS 가 켜져 있고 관리자 정책 하나뿐이다', async () => {
    const { rows } = await db.query<{ rls: boolean }>(`select relrowsecurity as rls from pg_class where relname = 'colour_candidates'`);
    expect(rows[0]?.rls).toBe(true);
    const { rows: pol } = await db.query<{ policyname: string }>(`select policyname from pg_policies where tablename = 'colour_candidates'`);
    expect(pol.map((p) => p.policyname)).toEqual(['colour_candidates_admin_all']);
  });
});

describe('주문 단계별 날짜 (20261224000041_order_status_events.sql)', () => {
  const steps = async (no: string) =>
    (await db.query<{ status: string }>(
      `select e.status from order_status_events e join orders o on o.id = e.order_id where o.order_no = $1 order by e.status`, [no],
    )).rows.map((r) => r.status);
  const move = (no: string, status: string) => db.query(`update orders set status = $2 where order_no = $1`, [no, status]);

  it('단계가 바뀔 때마다 한 줄씩 남고, 결제 전과 취소는 적지 않는다', async () => {
    const no = await insertOrder({ contact_email: 'steps@example.com' });
    expect(await steps(no)).toEqual([]);
    await move(no, 'paid');
    await move(no, 'sourcing');
    await move(no, 'sourcing');
    await move(no, 'cancelled');
    expect(await steps(no)).toEqual(['paid', 'sourcing']);
  });

  it('되돌리면 뒤 단계 기록만 지우고, 앞 단계의 첫 시각은 그대로다', async () => {
    const no = await insertOrder({ contact_email: 'steps2@example.com', status: 'paid' });
    await db.query(`update order_status_events set entered_at = '2025-01-01' where order_id = (select id from orders where order_no = $1)`, [no]);
    await move(no, 'shipped');
    await move(no, 'delivered');
    await move(no, 'shipped');
    expect(await steps(no)).toEqual(['paid', 'shipped']);
    await move(no, 'paid');
    const { rows } = await db.query<{ y: number }>(
      `select extract(year from entered_at)::int as y from order_status_events where order_id = (select id from orders where order_no = $1)`, [no],
    );
    expect(rows).toEqual([{ y: 2025 }]);
  });

  it('고객 롤은 읽기만 하고, 본인 주문 정책이 하나 있다', async () => {
    const { rows } = await db.query<{ priv: string }>(
      `select privilege_type as priv from information_schema.role_table_grants
        where table_name = 'order_status_events' and grantee in ('anon', 'authenticated')`,
    );
    expect(rows).toEqual([{ priv: 'SELECT' }]);
    const { rows: pol } = await db.query<{ cmd: string }>(`select cmd from pg_policies where tablename = 'order_status_events'`);
    expect(pol).toEqual([{ cmd: 'SELECT' }]);
  });
});
