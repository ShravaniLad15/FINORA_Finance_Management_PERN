CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE transaction_type_enum AS ENUM ('INCOME', 'EXPENSE');
CREATE TYPE recurring_interval_enum AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY');
CREATE TYPE report_frequency_enum AS ENUM ('MONTHLY');
CREATE TYPE report_status_enum AS ENUM ('SENT', 'PENDING', 'FAILED', 'NO_ACTIVITY');
CREATE TYPE payment_method_enum AS ENUM (
  'CARD',
  'BANK_TRANSFER',
  'MOBILE_PAYMENT',
  'AUTO_DEBIT',
  'CASH',
  'OTHER'
);
CREATE TYPE transaction_status_enum AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  profile_picture TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE report_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  frequency report_frequency_enum NOT NULL DEFAULT 'MONTHLY',
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  next_report_date TIMESTAMPTZ,
  last_sent_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type transaction_type_enum NOT NULL,
  title TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  category TEXT NOT NULL,
  receipt_url TEXT,
  recurring_interval recurring_interval_enum,
  next_recurring_date TIMESTAMPTZ,
  last_processed TIMESTAMPTZ,
  is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status transaction_status_enum NOT NULL DEFAULT 'COMPLETED',
  payment_method payment_method_enum NOT NULL DEFAULT 'CASH',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT transactions_amount_positive CHECK (amount > 0)
);

CREATE TABLE reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  sent_date TIMESTAMPTZ NOT NULL,
  status report_status_enum NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_transactions_user_id_transaction_date
  ON transactions (user_id, date);

CREATE INDEX idx_transactions_user_id_transaction_type
  ON transactions (user_id, type);