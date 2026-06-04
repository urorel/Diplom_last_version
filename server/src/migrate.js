const { query } = require('./db')

async function migrate() {
  // Users
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)

  // Ensure role column exists for older installs
  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name='users' AND column_name='role'
      ) THEN
        ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
      END IF;
    END $$;
  `)

  // Password reset tokens
  await query(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)
  await query(`
    CREATE INDEX IF NOT EXISTS idx_password_reset_token_hash ON password_reset_tokens(token_hash);
  `)

  // Feedback
  await query(`
    CREATE TABLE IF NOT EXISTS feedback (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      topic TEXT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)

  // Conversions history
  await query(`
    CREATE TABLE IF NOT EXISTS conversions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
      source_db TEXT NOT NULL,
      target_db TEXT NOT NULL,
      input_name TEXT NULL,
      input_format TEXT NULL,
      input_text TEXT NOT NULL,
      output_sql TEXT NOT NULL,
      report JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)

  // Paid services catalog
  await query(`
    CREATE TABLE IF NOT EXISTS services (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'RUB',
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS ux_services_title ON services(title);`)

  // Orders / requests for paid services
  await query(`
    CREATE TABLE IF NOT EXISTS service_orders (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      service_id UUID NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'pending',
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'RUB',
      paid_at TIMESTAMPTZ NULL,
      reviewed_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ NULL,
      review_note TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)

  await query(`CREATE INDEX IF NOT EXISTS idx_service_orders_user ON service_orders(user_id);`)
  await query(`CREATE INDEX IF NOT EXISTS idx_service_orders_status ON service_orders(status);`)

  // Payments (proof/refs) submitted by users, verified by admin
  await query(`
    CREATE TABLE IF NOT EXISTS order_payments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      method TEXT NOT NULL DEFAULT 'manual',
      reference TEXT NOT NULL,
      comment TEXT NULL,
      status TEXT NOT NULL DEFAULT 'submitted',
      verified_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
      verified_at TIMESTAMPTZ NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)
  await query(`CREATE INDEX IF NOT EXISTS idx_order_payments_order ON order_payments(order_id);`)
  await query(`CREATE INDEX IF NOT EXISTS idx_order_payments_status ON order_payments(status);`)

  // Seed a few default services (idempotent by title)
  await query(`
    INSERT INTO services (title, description, price_cents, currency, is_active)
    VALUES
      ('Проверка схемы и рекомендаций', 'Экспертная проверка схемы: индексы, типы, ограничения, рекомендации по миграции.', 9900, 'RUB', true),
      ('Конвертация + отчёт совместимости', 'Конвертация схемы под целевую СУБД + детальный отчёт по несовместимостям.', 14900, 'RUB', true),
      ('Пакетная конвертация (до 10 файлов)', 'Пакетная обработка нескольких схем с объединённым отчётом.', 29900, 'RUB', true)
    ON CONFLICT (title) DO NOTHING;
  `)
}

module.exports = { migrate }

