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

// Creates the tables on startup if they don't exist yet, and upgrades older databases
export async function migrate(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            SERIAL PRIMARY KEY,
        username      TEXT,
        password_hash TEXT NOT NULL,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT;
    `);

    // Older versions logged in with email: give those accounts a username
    // from the part before "@" (sujith@gmail.com → sujith), adding a number if taken.
    const hasEmail = await client.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'email'`
    );
    if (hasEmail.rowCount) {
      const { rows } = await client.query<{ id: number; email: string }>(
        'SELECT id, email FROM users WHERE username IS NULL ORDER BY id'
      );
      for (const u of rows) {
        let base = u.email.split('@')[0]!.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 26);
        if (base.length < 3) base = `user${u.id}`;
        let name = base;
        for (let n = 2; ; n++) {
          const taken = await client.query('SELECT 1 FROM users WHERE username = $1', [name]);
          if (!taken.rowCount) break;
          name = `${base}${n}`;
        }
        await client.query('UPDATE users SET username = $1 WHERE id = $2', [name, u.id]);
        console.log(`Account ${u.email} can now log in as "${name}"`);
      }
    }

    await client.query(`
      ALTER TABLE users ALTER COLUMN username SET NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users (username);
      ALTER TABLE users DROP COLUMN IF EXISTS email;
      ALTER TABLE users DROP COLUMN IF EXISTS name;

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
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
