// 寄养单、盆栽、通知、结算、账号、会话的读写，以及出园、续寄、转待处置、记通知这几个事务。
// 改动单子的事务都先 SELECT … FOR UPDATE 锁住原单再判断（计划 RISK-8）。

import { validateOrderInput } from '../orders.mjs';
import { isCalendarDate } from '../domain/dates.mjs';
import { parseDecimal } from '../domain/decimal.mjs';
import { orderStatus } from '../domain/status.mjs';
import { settle } from '../domain/billing.mjs';
import { transferConditions } from '../domain/transfer.mjs';
import { validateNotice, validateCheckOut, validateRenewal } from '../domain/rules.mjs';

const UNIQUE_VIOLATION = '23505';

export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ---------- 登记（与现有 createOrder 相同的规则与消息；计划 D-7、T-8） ----------

export class OrderInputError extends Error {}

function checkPersistedInput(input) {
  try {
    validateOrderInput(input);
  } catch (err) {
    throw new OrderInputError(err.message);
  }
  for (const field of ['orderedOn', 'checkIn', 'pickupDate']) {
    if (!isCalendarDate(input[field])) throw new OrderInputError(`${field} 不是 YYYY-MM-DD 格式`);
  }
  for (const field of ['id', 'nursery']) {
    if (typeof input[field] !== 'string') throw new OrderInputError(`缺少 ${field}`);
  }
  for (const pot of input.pots) {
    if (!parseDecimal(pot.diameterCm) || !parseDecimal(pot.dailyPrice)) throw new OrderInputError('每盆要有大于 0 的盆径和日单价');
  }
}

async function insertOrder(client, order) {
  await client.query(
    `INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, renewed_from) VALUES ($1, $2, $3, $4, $5, $6)`,
    [order.id, order.nursery, order.orderedOn, order.checkIn, order.pickupDate, order.renewedFrom ?? null],
  );
  let seq = 0;
  for (const pot of order.pots) {
    seq += 1;
    await client.query('INSERT INTO order_pots (order_id, seq, diameter_cm, daily_price) VALUES ($1, $2, $3, $4)', [
      order.id, seq, String(pot.diameterCm), String(pot.dailyPrice),
    ]);
  }
}

/** 登记新寄养单。不合要求时抛 OrderInputError，消息为现有登记的原消息。 */
export async function createOrder(pool, input) {
  checkPersistedInput(input);
  const pots = input.pots.map((pot) => {
    const d = parseDecimal(pot.diameterCm);
    const p = parseDecimal(pot.dailyPrice);
    return { diameterCm: decText(d), dailyPrice: decText(p) };
  });
  try {
    await withTransaction(pool, (client) => insertOrder(client, { ...input, pots }));
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw new OrderInputError(`寄养单 ${input.id} 已存在`);
    throw err;
  }
  return { id: input.id };
}

function decText({ units, scale }) {
  const s = units.toString().padStart(scale + 1, '0');
  return scale ? `${s.slice(0, -scale)}.${s.slice(-scale)}` : s;
}

// ---------- 读取 ----------

const ORDER_COLUMNS = `o.id, o.nursery, o.ordered_on, o.check_in, o.pickup_date, o.check_out, o.renewed_from,
  o.transferred_on, o.transferred_by_name,
  (SELECT r.id FROM orders r WHERE r.renewed_from = o.id) AS renewed_to`;

function toOrder(row) {
  return {
    id: row.id,
    nursery: row.nursery,
    orderedOn: row.ordered_on,
    checkIn: row.check_in,
    pickupDate: row.pickup_date,
    checkOut: row.check_out,
    renewedFrom: row.renewed_from,
    renewedTo: row.renewed_to ?? null,
    transferredOn: row.transferred_on,
    transferredByName: row.transferred_by_name,
  };
}

async function loadOrder(q, id, lock = false) {
  const { rows } = await q.query(`SELECT ${ORDER_COLUMNS} FROM orders o WHERE o.id = $1${lock ? ' FOR UPDATE OF o' : ''}`, [id]);
  if (!rows.length) return null;
  const order = toOrder(rows[0]);
  const pots = await q.query('SELECT seq, diameter_cm, daily_price FROM order_pots WHERE order_id = $1 ORDER BY seq', [id]);
  order.pots = pots.rows.map((p) => ({ seq: p.seq, diameterCm: p.diameter_cm, dailyPrice: p.daily_price }));
  const notices = await q.query(
    'SELECT notice_date, recorded_by_name FROM pickup_notices WHERE order_id = $1 ORDER BY notice_date',
    [id],
  );
  order.notices = notices.rows.map((n) => ({ date: n.notice_date, recordedByName: n.recorded_by_name }));
  return order;
}

export function getOrder(pool, id) {
  return loadOrder(pool, id);
}

export async function orderExists(q, id) {
  const { rowCount } = await q.query('SELECT 1 FROM orders WHERE id = $1', [id]);
  return rowCount > 0;
}

export async function listNurseries(pool) {
  const { rows } = await pool.query('SELECT DISTINCT nursery FROM orders ORDER BY nursery');
  return rows.map((r) => r.nursery);
}

/** 列表用：按苗圃、单号条件取出寄养单（含盆数、通知数、最近通知日期）。 */
export async function listOrderRows(pool, { nursery = null, id = null } = {}) {
  const { rows } = await pool.query(
    `SELECT o.id, o.nursery, o.check_in, o.pickup_date, o.check_out, o.renewed_from, o.transferred_on, o.transferred_by_name,
       (SELECT count(*)::int FROM order_pots p WHERE p.order_id = o.id) AS pot_count,
       (SELECT count(*)::int FROM pickup_notices n WHERE n.order_id = o.id) AS notice_count,
       (SELECT max(n.notice_date) FROM pickup_notices n WHERE n.order_id = o.id) AS last_notice_date,
       (SELECT coalesce(array_agg(n.notice_date::text ORDER BY n.notice_date), '{}') FROM pickup_notices n WHERE n.order_id = o.id) AS notice_dates
     FROM orders o
     WHERE ($1::text IS NULL OR o.nursery = $1) AND ($2::text IS NULL OR o.id = $2)`,
    [nursery, id],
  );
  return rows.map((r) => ({
    id: r.id,
    nursery: r.nursery,
    checkIn: r.check_in,
    pickupDate: r.pickup_date,
    checkOut: r.check_out,
    renewedFrom: r.renewed_from,
    transferredOn: r.transferred_on,
    transferredByName: r.transferred_by_name,
    potCount: r.pot_count,
    noticeCount: r.notice_count,
    lastNoticeDate: r.last_notice_date,
    noticeDates: r.notice_dates,
  }));
}

export async function getSettlement(pool, id) {
  const { rows } = await pool.query('SELECT detail FROM settlements WHERE order_id = $1', [id]);
  return rows.length ? rows[0].detail : null;
}

export async function getSettlementSummary(pool, id) {
  const { rows } = await pool.query(
    'SELECT care_days, minimum_fill_days, surcharge_days, total::text AS total FROM settlements WHERE order_id = $1',
    [id],
  );
  if (!rows.length) return null;
  const r = rows[0];
  return { careDays: r.care_days, minimumFillDays: r.minimum_fill_days, surchargeDays: r.surcharge_days, total: r.total };
}

// ---------- 改动（事务） ----------
// 返回 { ok: true, … } 或 { error: 'not_found' | 'order_closed' | 'validation_failed' | 'not_in_custody' | 'transfer_conditions_unmet', … }

/** ctx = { today, now, actor: { login, name } } */
export function addNotice(pool, id, date, ctx) {
  return withTransaction(pool, async (client) => {
    const order = await loadOrder(client, id, true);
    if (!order) return { error: 'not_found' };
    if (order.checkOut) return { error: 'order_closed' };
    const fields = validateNotice({ date, checkIn: order.checkIn, today: ctx.today, existingDates: order.notices.map((n) => n.date) });
    if (fields.length) return { error: 'validation_failed', fields };
    await client.query(
      `INSERT INTO pickup_notices (order_id, notice_date, recorded_by_login, recorded_by_name, recorded_at) VALUES ($1, $2, $3, $4, $5)`,
      [id, date, ctx.actor.login, ctx.actor.name, ctx.now],
    );
    return { ok: true, notice: { date, counted: date >= order.pickupDate, recordedByName: ctx.actor.name } };
  });
}

async function saveSettlement(client, order, settlement, ctx) {
  await client.query('UPDATE orders SET check_out = $2 WHERE id = $1', [order.id, settlement.checkOut]);
  await client.query(
    `INSERT INTO settlements (order_id, kind, check_out, care_days, minimum_fill_days, surcharge_days, pots_sum, total, detail,
       settled_at, settled_by_login, settled_by_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [order.id, settlement.kind, settlement.checkOut, settlement.careDays, settlement.minimumFillDays, settlement.surchargeDays,
      settlement.potsSum, settlement.total, JSON.stringify(settlement), ctx.now, ctx.actor.login, ctx.actor.name],
  );
}

export function checkoutOrder(pool, id, checkOut, ctx) {
  return withTransaction(pool, async (client) => {
    const order = await loadOrder(client, id, true);
    if (!order) return { error: 'not_found' };
    if (order.checkOut) return { error: 'order_closed' };
    const fields = validateCheckOut({ checkOut, checkIn: order.checkIn, today: ctx.today });
    if (fields.length) return { error: 'validation_failed', fields };
    const settlement = settle(order, checkOut, 'checkout');
    await saveSettlement(client, order, settlement, ctx);
    return { ok: true, settlement };
  });
}

export async function renewOrder(pool, id, input, ctx) {
  try {
    return await withTransaction(pool, async (client) => {
      const order = await loadOrder(client, id, true);
      if (!order) return { error: 'not_found' };
      if (order.checkOut) return { error: 'order_closed' };
      const newOrderId = typeof input.newOrderId === 'string' ? input.newOrderId : '';
      const exists = newOrderId.trim() !== '' && await orderExists(client, newOrderId);
      const fields = validateRenewal({
        renewOn: input.renewOn, checkIn: order.checkIn, today: ctx.today,
        newOrderId, newOrderIdExists: exists, newPickupDate: input.newPickupDate,
      });
      if (fields.length) return { error: 'validation_failed', fields };
      const settlement = settle(order, input.renewOn, 'renewal');
      await saveSettlement(client, order, settlement, ctx);
      await insertOrder(client, {
        id: newOrderId,
        nursery: order.nursery,
        orderedOn: input.renewOn,
        checkIn: input.renewOn,
        pickupDate: input.newPickupDate,
        renewedFrom: order.id,
        pots: order.pots,
      });
      return { ok: true, settlement, newOrder: { id: newOrderId } };
    });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION && err.constraint === 'orders_pkey') {
      return {
        error: 'validation_failed',
        fields: [{ field: 'newOrderId', code: 'exists', message: `寄养单 ${input.newOrderId} 已存在，请换一个单号。` }],
      };
    }
    throw err;
  }
}

/** 调用方已确认当前账号是主管。 */
export function transferOrder(pool, id, ctx) {
  return withTransaction(pool, async (client) => {
    const order = await loadOrder(client, id, true);
    if (!order) return { error: 'not_found' };
    if (orderStatus(order, ctx.today).code !== 'custody') return { error: 'not_in_custody' };
    const transfer = transferConditions(order, order.notices, ctx.today);
    if (!transfer.allMet) return { error: 'transfer_conditions_unmet', transfer: { allMet: false, items: transfer.items } };
    await client.query(
      'UPDATE orders SET transferred_on = $2, transferred_by_login = $3, transferred_by_name = $4 WHERE id = $1',
      [id, ctx.today, ctx.actor.login, ctx.actor.name],
    );
    const updated = { ...order, transferredOn: ctx.today, transferredByName: ctx.actor.name };
    return {
      ok: true,
      order: { id, status: orderStatus(updated, ctx.today), transferInfo: { on: ctx.today, byName: ctx.actor.name } },
    };
  });
}

// ---------- 账号与会话 ----------

export async function getAccount(pool, login) {
  const { rows } = await pool.query('SELECT login, name, role, password_hash, failed_count, locked_until FROM accounts WHERE login = $1', [login]);
  return rows[0] ?? null;
}

/** 新建或更新账号（姓名、角色、密码）；不改连续输错次数与锁定。返回 true 表示新建。 */
export async function upsertAccount(pool, { login, name, role, passwordHash }) {
  const { rows } = await pool.query(
    `INSERT INTO accounts (login, name, role, password_hash) VALUES ($1, $2, $3, $4)
     ON CONFLICT (login) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, password_hash = EXCLUDED.password_hash
     RETURNING (xmax = 0) AS inserted`,
    [login, name, role, passwordHash],
  );
  return rows[0].inserted;
}

export async function deleteAccount(pool, login) {
  await pool.query('DELETE FROM accounts WHERE login = $1', [login]);
}

/**
 * 记一次密码错误：一条 UPDATE 原子地把连续输错次数加 1，达到 maxFailures 时同一语句里锁定到 lockUntil 并清零次数。
 * 账号仍在锁定中（并发请求里别的请求已锁定）时不计数、不延长锁定。并发下不会丢失计数（ai-review 反馈）。
 */
export async function recordLoginFailure(pool, login, now, maxFailures, lockUntil) {
  await pool.query(
    `UPDATE accounts SET
       failed_count = CASE WHEN failed_count + 1 >= $3 THEN 0 ELSE failed_count + 1 END,
       locked_until = CASE WHEN failed_count + 1 >= $3 THEN $4::timestamptz ELSE NULL END
     WHERE login = $1 AND (locked_until IS NULL OR locked_until <= $2::timestamptz)`,
    [login, now, maxFailures, lockUntil],
  );
}

/** 登录成功时清零次数；账号此刻已被并发的错误尝试锁定时不清除锁定，返回 false。 */
export async function recordLoginSuccess(pool, login, now) {
  const { rowCount } = await pool.query(
    `UPDATE accounts SET failed_count = 0, locked_until = NULL
     WHERE login = $1 AND (locked_until IS NULL OR locked_until <= $2::timestamptz)`,
    [login, now],
  );
  return rowCount > 0;
}

export async function insertSession(pool, tokenHash, login, now) {
  await pool.query('INSERT INTO sessions (token_hash, login, created_at, last_seen_at) VALUES ($1, $2, $3, $3)', [tokenHash, login, now]);
}

export async function getSession(pool, tokenHash) {
  const { rows } = await pool.query(
    `SELECT s.token_hash, s.last_seen_at, a.login, a.name, a.role FROM sessions s JOIN accounts a ON a.login = s.login WHERE s.token_hash = $1`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function touchSession(pool, tokenHash, now) {
  await pool.query('UPDATE sessions SET last_seen_at = $2 WHERE token_hash = $1', [tokenHash, now]);
}

export async function deleteSession(pool, tokenHash) {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

// ---------- 测试苗圃清理（只供测试入口） ----------

export async function deleteNurseryOrders(pool, code) {
  const { rowCount } = await pool.query('DELETE FROM orders WHERE nursery = $1', [code]);
  return rowCount;
}
