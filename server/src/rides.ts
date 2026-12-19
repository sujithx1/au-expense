import { Hono } from 'hono';
import { query } from './db.ts';
import { requireAuth } from './auth.ts';
import { readJson, type AppEnv } from './env.ts';

export const SLOTS = ['Morning', 'Evening', 'Other'] as const;
export const RIDES = ['Auto', 'Cab', 'Bike'] as const;
export const APPS = ['Rapido', 'Uber', 'Ola', 'Namma Yatri', 'Cash', 'Other'] as const;

type Slot = (typeof SLOTS)[number];
type RideType = (typeof RIDES)[number];
type AppName = (typeof APPS)[number];

interface RideInput {
  date: string;
  slot: Slot;
  ride: RideType;
  app: AppName;
  amount: number;
  note: string;
}

export interface Ride extends RideInput {
  id: number;
  hasShot: boolean;
  createdAt: string;
  updatedAt: string;
}

type ShotChange = { keep: true } | { data: Buffer | null } | { error: string };

const MAX_SHOT_BYTES = 2 * 1024 * 1024; // 2 MB after compression is plenty
const COLS = `id, date, slot, ride, app, amount, note,
  (screenshot IS NOT NULL) AS "hasShot", created_at AS "createdAt", updated_at AS "updatedAt"`;

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const parseId = (v: string) => (/^\d+$/.test(v) ? Number(v) : null);

// Validates the request body
function parseRide(body: Record<string, unknown>): { ride: RideInput } | { error: string } {
  const date = String(body.date ?? '');
  const amount = Number(body.amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return { error: 'Invalid date' };
  if (!isOneOf(SLOTS, body.slot)) return { error: 'Invalid time of day' };
  if (!isOneOf(RIDES, body.ride)) return { error: 'Invalid ride type' };
  if (!isOneOf(APPS, body.app)) return { error: 'Invalid app' };
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return { error: 'Invalid amount' };
  return {
    ride: {
      date,
      slot: body.slot,
      ride: body.ride,
      app: body.app,
      amount: Math.round(amount * 100) / 100,
      note: String(body.note ?? '').trim().slice(0, 200),
    },
  };
}

// screenshot: undefined = keep, null = remove, "data:image/...;base64,..." = new image
function parseShot(value: unknown): ShotChange {
  if (value === undefined) return { keep: true };
  if (value === null) return { data: null };
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(value));
  if (!m) return { error: 'Screenshot must be an image' };
  const data = Buffer.from(m[2]!, 'base64');
  if (data.length > MAX_SHOT_BYTES) return { error: 'Screenshot is too large' };
  return { data };
}

export const rides = new Hono<AppEnv>();
rides.use('*', requireAuth);

// GET /api/rides?month=2026-12  (or ?recent=50 for the latest entries, used for suggestions)
rides.get('/', async (c) => {
  const userId = c.get('userId');
  const recent = c.req.query('recent');
  if (recent) {
    const limit = Math.min(Number(recent) || 50, 200);
    const { rows } = await query<Ride>(
      `SELECT ${COLS} FROM rides WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit]
    );
    return c.json(rows);
  }
  const month = c.req.query('month') ?? '';
  if (!/^\d{4}-\d{2}$/.test(month)) return c.json({ error: 'month must look like 2026-12' }, 400);
  const { rows } = await query<Ride>(
    `SELECT ${COLS} FROM rides
     WHERE user_id = $1 AND date >= $2::date AND date < ($2::date + INTERVAL '1 month')
     ORDER BY date DESC, created_at DESC`,
    [userId, `${month}-01`]
  );
  return c.json(rows);
});

rides.post('/', async (c) => {
  const body = await readJson(c);
  const parsed = parseRide(body);
  const shot = parseShot(body.screenshot ?? null);
  if ('error' in parsed) return c.json({ error: parsed.error }, 400);
  if ('error' in shot) return c.json({ error: shot.error }, 400);
  const { ride } = parsed;
  const { rows } = await query<Ride>(
    `INSERT INTO rides (user_id, date, slot, ride, app, amount, note, screenshot)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLS}`,
    [c.get('userId'), ride.date, ride.slot, ride.ride, ride.app, ride.amount, ride.note, 'data' in shot ? shot.data : null]
  );
  return c.json(rows[0], 201);
});

rides.put('/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (id === null) return c.json({ error: 'Invalid id' }, 400);
  const body = await readJson(c);
  const parsed = parseRide(body);
  const shot = parseShot(body.screenshot);
  if ('error' in parsed) return c.json({ error: parsed.error }, 400);
  if ('error' in shot) return c.json({ error: shot.error }, 400);
  const { ride } = parsed;
  const params: unknown[] = [ride.date, ride.slot, ride.ride, ride.app, ride.amount, ride.note, id, c.get('userId')];
  let shotSql = '';
  if ('data' in shot) {
    params.push(shot.data);
    shotSql = `, screenshot = $${params.length}`;
  }
  const { rows } = await query<Ride>(
    `UPDATE rides SET date = $1, slot = $2, ride = $3, app = $4, amount = $5, note = $6, updated_at = now()${shotSql}
     WHERE id = $7 AND user_id = $8 RETURNING ${COLS}`,
    params
  );
  if (!rows[0]) return c.json({ error: 'Ride not found' }, 404);
  return c.json(rows[0]);
});

rides.delete('/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (id === null) return c.json({ error: 'Invalid id' }, 400);
  const { rowCount } = await query('DELETE FROM rides WHERE id = $1 AND user_id = $2', [id, c.get('userId')]);
  if (!rowCount) return c.json({ error: 'Ride not found' }, 404);
  return c.body(null, 204);
});

rides.get('/:id/screenshot', async (c) => {
  const id = parseId(c.req.param('id'));
  if (id === null) return c.json({ error: 'Invalid id' }, 400);
  const { rows } = await query<{ screenshot: Buffer | null }>(
    'SELECT screenshot FROM rides WHERE id = $1 AND user_id = $2',
    [id, c.get('userId')]
  );
  const data = rows[0]?.screenshot;
  if (!data) return c.json({ error: 'No screenshot' }, 404);
  const type = data[0] === 0x89 ? 'image/png' : data[0] === 0x52 ? 'image/webp' : 'image/jpeg';
  return c.body(new Uint8Array(data), 200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' });
});
