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

-- ---------- 参展暂停、正式寄养单号、作废与转苗圃（002 编码计划第 3 节）。只加不删，可重复执行。 ----------

ALTER TABLE orders ADD COLUMN IF NOT EXISTS id_source text NOT NULL DEFAULT 'legacy';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS voided_on date NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS voided_by_login text NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS voided_by_name text NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS void_reason text NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'orders'::regclass AND conname = 'orders_id_source_check') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_id_source_check CHECK (id_source IN ('legacy', 'system'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'orders'::regclass AND conname = 'orders_void_reason_check') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_void_reason_check CHECK (void_reason IS NULL OR char_length(void_reason) BETWEEN 1 AND 200);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'orders'::regclass AND conname = 'orders_void_complete') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_void_complete CHECK ((voided_on IS NULL) = (void_reason IS NULL));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS order_pauses (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
  seq integer NOT NULL,
  starts_on date NOT NULL,
  returns_on date NOT NULL CHECK (returns_on >= starts_on AND returns_on - starts_on <= 13),
  registered_on date NOT NULL,
  registered_at timestamptz NOT NULL,
  registered_by_login text NOT NULL,
  registered_by_name text NOT NULL,
  modified_on date NULL,
  modified_by_login text NULL,
  modified_by_name text NULL,
  revoked_on date NULL,
  revoked_by_login text NULL,
  revoked_by_name text NULL,
  PRIMARY KEY (order_id, seq)
);

CREATE TABLE IF NOT EXISTS order_moves (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
  seq integer NOT NULL,
  moved_on date NOT NULL,
  moved_at timestamptz NOT NULL,
  moved_by_login text NOT NULL,
  moved_by_name text NOT NULL,
  from_nursery text NOT NULL,
  to_nursery text NOT NULL CHECK (from_nursery <> to_nursery),
  former_id text NULL UNIQUE,
  new_id text NULL CHECK ((former_id IS NULL) = (new_id IS NULL)),
  PRIMARY KEY (order_id, seq)
);

CREATE TABLE IF NOT EXISTS order_serials (
  nursery text NOT NULL,
  year integer NOT NULL CHECK (year BETWEEN 1 AND 9999),
  last_serial integer NOT NULL CHECK (last_serial BETWEEN 0 AND 9999),
  PRIMARY KEY (nursery, year)
);

-- 转苗圃换号时直接改 orders.id：四个指向 orders(id) 的外键改为 ON UPDATE CASCADE（按表与列找，不依赖约束名；已改过的不再动）。
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname, c.conrelid::regclass AS tbl, a.attname AS col, c.confdeltype
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'orders'::regclass AND c.confupdtype <> 'c'
      AND c.conrelid IN ('order_pots'::regclass, 'pickup_notices'::regclass, 'settlements'::regclass, 'orders'::regclass)
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES orders(id) ON UPDATE CASCADE%s',
      r.tbl, r.conname, r.col, CASE WHEN r.confdeltype = 'c' THEN ' ON DELETE CASCADE' ELSE '' END);
  END LOOP;
END $$;

-- ---------- 客户姓名与电话（004 编码计划第 3 节）。只加不删，可重复执行；已有单子两列为空（没有客户资料）。 ----------

ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name text NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone text NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'orders'::regclass AND conname = 'orders_customer_pair') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_customer_pair CHECK ((customer_name IS NULL) = (customer_phone IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'orders'::regclass AND conname = 'orders_customer_phone_format') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_customer_phone_format CHECK (customer_phone ~ '^[0-9]{11}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'orders'::regclass AND conname = 'orders_customer_name_length') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_customer_name_length CHECK (char_length(customer_name) BETWEEN 1 AND 50);
  END IF;
END $$;

-- ---------- 财务角色、主管所属苗圃、一起结账（005 编码计划第 3 节）。只加不删，可重复执行。 ----------

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS nursery text NULL;

DO $$
DECLARE r record;
BEGIN
  -- 角色约束放宽为三种：按定义找出只认 front/supervisor 的那条（不依赖约束名），删掉后以固定名重加。
  -- 本次新加的三条按约束名排除（accounts_nursery_supervisor 的定义也含 role、不含 finance）。
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'accounts'::regclass AND contype = 'c'
      AND conname NOT IN ('accounts_role_allowed', 'accounts_nursery_supervisor', 'accounts_nursery_format')
      AND pg_get_constraintdef(oid) LIKE '%role%' AND pg_get_constraintdef(oid) NOT LIKE '%finance%'
  LOOP
    EXECUTE format('ALTER TABLE accounts DROP CONSTRAINT %I', r.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_role_allowed') THEN
    ALTER TABLE accounts ADD CONSTRAINT accounts_role_allowed CHECK (role IN ('front', 'supervisor', 'finance'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_nursery_supervisor') THEN
    ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_supervisor CHECK (nursery IS NULL OR role = 'supervisor');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_nursery_format') THEN
    ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_format CHECK (nursery ~ '^[0-9A-Z]{2,16}$');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS checkout_groups (
  id text PRIMARY KEY,
  nursery text NOT NULL,
  check_out date NOT NULL,
  seq integer NOT NULL CHECK (seq >= 1),
  created_at timestamptz NOT NULL,
  created_by_login text NOT NULL,
  created_by_name text NOT NULL,
  UNIQUE (nursery, check_out, seq)
);

ALTER TABLE settlements ADD COLUMN IF NOT EXISTS group_id text NULL REFERENCES checkout_groups(id);
CREATE INDEX IF NOT EXISTS settlements_group_idx ON settlements (group_id) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS settlements_check_out_idx ON settlements (check_out);

-- 006：结算所用的口径版本（计划 006 第 3 节、D-1）。上线前的行为空，不回填；读取时按出园日用上一版代码的规则认定。
ALTER TABLE settlements ADD COLUMN IF NOT EXISTS rules_version smallint NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'settlements'::regclass AND conname = 'settlements_rules_version_known') THEN
    ALTER TABLE settlements ADD CONSTRAINT settlements_rules_version_known CHECK (rules_version IS NULL OR rules_version IN (1, 2, 3));
  END IF;
END $$;

-- ---------- 007：凭条生成记录；前台也可登记所属苗圃（007 编码计划第 3 节）。可重复执行。 ----------

CREATE TABLE IF NOT EXISTS receipt_records (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
  seq integer NOT NULL CHECK (seq >= 1),
  generated_at timestamptz NOT NULL,
  generated_by_login text NOT NULL,
  generated_by_name text NOT NULL,
  PRIMARY KEY (order_id, seq)
);

DO $$
BEGIN
  -- 所属苗圃从“只有主管”放宽为“前台或主管”。沿用原约束名：回退到旧代码时，旧代码按约束名判断已存在、不再重加，
  -- 不会因为已有前台账号登记了所属苗圃而启动失败（编码计划第 10 节）。约束名中的 supervisor 是历史名字，含义为“前台或主管”。已是新定义时跳过。
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_nursery_supervisor'
             AND pg_get_constraintdef(oid) NOT LIKE '%front%') THEN
    ALTER TABLE accounts DROP CONSTRAINT accounts_nursery_supervisor;
    ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_supervisor CHECK (nursery IS NULL OR role IN ('front', 'supervisor'));
  END IF;
END $$;

-- ---------- 008：凭条重打（008 编码计划第 3 节）。可重复执行。 ----------
-- kind 缺省 'generate'：加列时已有的行都是生成；回退到旧代码后旧代码插入的行也自动是生成。
-- 重打记录另记这次是第几次（reprint_no）与它沿用的交接时点（handover_at）；累计重打次数单独存在 receipt_counters，不因删记录而变。

ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'generate';
ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS reprint_no integer NULL;
ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS handover_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'receipt_records'::regclass AND conname = 'receipt_records_kind_shape') THEN
    ALTER TABLE receipt_records ADD CONSTRAINT receipt_records_kind_shape CHECK (
      (kind = 'generate' AND reprint_no IS NULL AND handover_at IS NULL)
      OR (kind = 'reprint' AND reprint_no >= 1 AND handover_at IS NOT NULL));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS receipt_counters (
  order_id text PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
  reprint_count integer NOT NULL CHECK (reprint_count >= 1)
);

-- ---------- 009：重打凭条逐次留底（009 编码计划第 3 节）。可重复执行。 ----------
-- order_id_at：记下这条记录时这张单的单号。不加外键，也不随转苗圃级联改号；009 之前的行为空。
-- copy_html：重打留底，即这次重打的下载文件全文（含内嵌样式），写入后不再修改；生成记录与 009 之前的重打为空。
ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS order_id_at text NULL;
ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS copy_html text NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'receipt_records'::regclass AND conname = 'receipt_records_copy_shape') THEN
    ALTER TABLE receipt_records ADD CONSTRAINT receipt_records_copy_shape CHECK (
      copy_html IS NULL OR (kind = 'reprint' AND order_id_at IS NOT NULL AND length(copy_html) > 0));
  END IF;
END $$;

-- 本功能上线的时刻：迁移第一次执行时写入一行，以后不再改（页面上的“{上线日}”）。
CREATE TABLE IF NOT EXISTS receipt_copy_launch (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  launched_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO receipt_copy_launch DEFAULT VALUES ON CONFLICT (id) DO NOTHING;
