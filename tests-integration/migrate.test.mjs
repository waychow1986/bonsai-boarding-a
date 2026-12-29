// 迁移（计划 8.2、8.3、RISK-3）：先按上线前的 schema.sql 建表并插入旧单，再执行新的 migrate 两次。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import * as repo from '../src/db/repo.mjs';

// 上线前（0.4.0）的 schema.sql 原文
const OLD_SCHEMA = `
-- 寄养单、盆栽、取回通知、结算、账号与会话（编码计划第 3 节）。可重复执行，只建不删。

CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY,
  nursery text NOT NULL,
  ordered_on date NOT NULL,
  check_in date NOT NULL,
  pickup_date date NOT NULL CHECK (pickup_date >= check_in),
  check_out date NULL,
  renewed_from text NULL UNIQUE REFERENCES orders(id),
  transferred_on date NULL,
  transferred_by_login text NULL,
  transferred_by_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_nursery_idx ON orders (nursery);

CREATE TABLE IF NOT EXISTS order_pots (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seq integer NOT NULL,
  diameter_cm numeric NOT NULL CHECK (diameter_cm > 0),
  daily_price numeric NOT NULL CHECK (daily_price > 0),
  PRIMARY KEY (order_id, seq)
);

CREATE TABLE IF NOT EXISTS pickup_notices (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  notice_date date NOT NULL,
  recorded_by_login text NOT NULL,
  recorded_by_name text NOT NULL,
  recorded_at timestamptz NOT NULL,
  PRIMARY KEY (order_id, notice_date)
);

CREATE TABLE IF NOT EXISTS settlements (
  order_id text PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('checkout', 'renewal')),
  check_out date NOT NULL,
  care_days integer NOT NULL,
  minimum_fill_days integer NOT NULL,
  surcharge_days integer NOT NULL,
  pots_sum numeric NOT NULL,
  total numeric(12,1) NOT NULL,
  detail jsonb NOT NULL,
  settled_at timestamptz NOT NULL,
  settled_by_login text NOT NULL,
  settled_by_name text NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  login text PRIMARY KEY,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('front', 'supervisor')),
  password_hash text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  login text NOT NULL REFERENCES accounts(login) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL
);
`;

const FK_SQL = `SELECT conrelid::regclass::text AS t, conname, confupdtype, confdeltype, oid FROM pg_constraint
  WHERE contype = 'f' AND confrelid = 'orders'::regclass ORDER BY 1, 2`;

test('从上线前结构迁移：旧单为 legacy、数据不变、外键改为 ON UPDATE CASCADE；重复执行不再重建外键', async () => {
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = createPool({ max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool({ schema });
  try {
    await pool.query(OLD_SCHEMA);
    await pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date) VALUES ('20260942', 'HQ', '2026-09-01', '2026-09-03', '2027-06-30')`);
    await pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, check_out) VALUES ('20260001', 'QS', '2026-01-01', '2026-01-02', '2026-01-10', '2026-01-10')`);
    await pool.query(`INSERT INTO order_pots VALUES ('20260942', 1, 40, 6.35), ('20260001', 1, 25, 3)`);
    await pool.query(`INSERT INTO pickup_notices VALUES ('20260942', '2027-07-01', 'old', '旧前台', now())`);
    await pool.query(`INSERT INTO settlements VALUES ('20260001', 'checkout', '2026-01-10', 8, 0, 0, 24, 24.0, '{"total":"24.0"}', now(), 'old', '旧前台')`);
    const snapshot = async () => {
      const out = {};
      for (const [t, cols] of [['orders', 'id, nursery, ordered_on, check_in, pickup_date, check_out, renewed_from, transferred_on'],
        ['order_pots', '*'], ['pickup_notices', 'order_id, notice_date, recorded_by_name'], ['settlements', 'order_id, total::text, detail']]) {
        out[t] = (await pool.query(`SELECT ${cols} FROM ${t} ORDER BY 1`)).rows;
      }
      return out;
    };
    const before = await snapshot();

    await migrate(pool);
    const first = (await pool.query(FK_SQL)).rows;
    assert.deepEqual(first.filter((r) => ['orders', 'order_pots', 'pickup_notices', 'settlements'].includes(r.t)).map((r) => [r.t, r.confupdtype, r.confdeltype]),
      [['order_pots', 'c', 'c'], ['orders', 'c', 'a'], ['pickup_notices', 'c', 'c'], ['settlements', 'c', 'c']]);
    await migrate(pool);
    const second = (await pool.query(FK_SQL)).rows;
    assert.deepEqual(second.map((r) => r.oid), first.map((r) => r.oid), '第二次执行不重建外键');

    assert.deepEqual(await snapshot(), before);
    const after = await repo.getOrder(pool, '20260942');
    assert.equal(after.idSource, 'legacy');
    assert.deepEqual([after.voidedOn, after.pauseRecords, after.pauses, after.moves], [null, [], [], []]);
    assert.equal((await repo.getOrder(pool, '20260001')).idSource, 'legacy');
    assert.deepEqual(await repo.getSettlement(pool, '20260001'), { total: '24.0' });
    // 旧单转苗圃（改主键时级联）照常
    const moved = await repo.moveOrder(pool, '20260942', 'QS', { today: '2027-07-05', now: new Date(), actor: { login: 't', name: '测' } });
    assert.equal(moved.order.id, '20260942');
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});
