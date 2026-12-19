import pg from 'pg';

// Keep DATE columns as plain 'YYYY-MM-DD' strings (no timezone shifts)
pg.types.setTypeParser(1082, (v: string) => v);
// NUMERIC -> JS number
pg.types.setTypeParser(1700, (v: string) => parseFloat(v));

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
});

export const query = <T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params?: unknown[]) =>
  pool.query<T>(text, params);

// Creates the tables on startup if they don't exist yet
export async function migrate(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id            SERIAL PRIMARY KEY,
      name          TEXT NOT NULL DEFAULT '',
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS rides (
      id          SERIAL PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date        DATE NOT NULL,
      slot        TEXT NOT NULL,
      ride        TEXT NOT NULL,
      app         TEXT NOT NULL,
      amount      NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
      note        TEXT NOT NULL DEFAULT '',
      screenshot  BYTEA, -- old versions stored images here; now moved to Cloudinary on startup
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- Cloudinary public_id of the payment screenshot
    ALTER TABLE rides ADD COLUMN IF NOT EXISTS screenshot_id TEXT;

    CREATE INDEX IF NOT EXISTS rides_user_date ON rides (user_id, date);
  `);
}
