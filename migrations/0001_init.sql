-- Site data: contact messages, checkout orders, entitlements, batch usage, batches, site events.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  mode TEXT NOT NULL,
  project_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  billing_period TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'pending',
  user_id TEXT,
  user_email TEXT,
  customer_email TEXT,
  checkout_session_id TEXT,
  provider_subscription_id TEXT,
  provider_customer_id TEXT,
  offer_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_orders_session ON shipsite_orders(checkout_session_id);
CREATE INDEX IF NOT EXISTS idx_shipsite_orders_email ON shipsite_orders(customer_email);

CREATE TABLE IF NOT EXISTS shipsite_entitlements (
  subject TEXT PRIMARY KEY,
  user_id TEXT,
  email TEXT,
  tier_id TEXT NOT NULL,
  billing_period TEXT,
  status TEXT NOT NULL,
  order_id TEXT,
  provider_subscription_id TEXT,
  current_period_end TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_pay_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_batch_usage (
  subject TEXT NOT NULL,
  month TEXT NOT NULL,
  invoices INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  exports INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (subject, month)
);

CREATE TABLE IF NOT EXISTS shipsite_batches (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  invoice_count INTEGER NOT NULL,
  fingerprints TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_batches_subject ON shipsite_batches(subject, batch_id);

CREATE TABLE IF NOT EXISTS shipsite_exports (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  manifest TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_site_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  created_at TEXT NOT NULL
);
