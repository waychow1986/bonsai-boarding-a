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
