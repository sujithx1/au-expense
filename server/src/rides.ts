import { Hono } from 'hono';
import { query } from './db.ts';
import { requireAuth } from './auth.ts';
import { readJson, type AppEnv } from './env.ts';
import { deleteScreenshot, isGenuineUpload, screenshotUrl, signUpload, thumbUrl } from './cloudinary.ts';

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

interface RideRow extends RideInput {
  id: number;
  screenshotId: string | null;
  createdAt: string;
  updatedAt: string;
}

// What the API returns: signed Cloudinary links instead of the stored id
export interface Ride extends RideInput {
  id: number;
  hasShot: boolean;
  screenshotUrl: string | null;
  thumbUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CloudinaryUpload {
  publicId: string;
  version: number;
  signature: string;
}

// screenshot in the body: omitted = keep, null = remove, Cloudinary upload result = new image
type ShotChange = { keep: true } | { set: string | null } | { error: string };

const COLS = `id, date, slot, ride, app, amount, note, screenshot_id AS "screenshotId",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const parseId = (v: string) => (/^\d+$/.test(v) ? Number(v) : null);

const toRide = ({ screenshotId, ...r }: RideRow): Ride => ({
  ...r,
  hasShot: !!screenshotId,
  screenshotUrl: screenshotId ? screenshotUrl(screenshotId) : null,
  thumbUrl: screenshotId ? thumbUrl(screenshotId) : null,
});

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

function parseShot(value: unknown, userId: number): ShotChange {
  if (value === undefined) return { keep: true };
  if (value === null) return { set: null };
  const v = value as Partial<CloudinaryUpload>;
  const upload = { publicId: String(v.publicId ?? ''), version: Number(v.version), signature: String(v.signature ?? '') };
  if (!upload.publicId || !Number.isInteger(upload.version) || !isGenuineUpload(userId, upload)) {
    return { error: 'Screenshot upload could not be verified, please attach it again' };
  }
  return { set: upload.publicId };
}

export const rides = new Hono<AppEnv>();
rides.use('*', requireAuth);

// POST /api/rides/upload-signature → lets the browser upload one screenshot straight to Cloudinary
rides.post('/upload-signature', (c) => c.json(signUpload(c.get('userId'))));

// GET /api/rides?month=2026-12  (or ?recent=50 for the latest entries, used for suggestions)
rides.get('/', async (c) => {
  const userId = c.get('userId');
  const recent = c.req.query('recent');
  if (recent) {
    const limit = Math.min(Number(recent) || 50, 200);
    const { rows } = await query<RideRow>(
      `SELECT ${COLS} FROM rides WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit]
    );
    return c.json(rows.map(toRide));
  }
  const month = c.req.query('month') ?? '';
  if (!/^\d{4}-\d{2}$/.test(month)) return c.json({ error: 'month must look like 2026-12' }, 400);
  const { rows } = await query<RideRow>(
    `SELECT ${COLS} FROM rides
     WHERE user_id = $1 AND date >= $2::date AND date < ($2::date + INTERVAL '1 month')
     ORDER BY date DESC, created_at DESC`,
    [userId, `${month}-01`]
  );
  return c.json(rows.map(toRide));
});

rides.post('/', async (c) => {
  const userId = c.get('userId');
  const body = await readJson(c);
  const parsed = parseRide(body);
  const shot = parseShot(body.screenshot ?? null, userId);
  if ('error' in parsed) return c.json({ error: parsed.error }, 400);
  if ('error' in shot) return c.json({ error: shot.error }, 400);
  const { ride } = parsed;
  const { rows } = await query<RideRow>(
    `INSERT INTO rides (user_id, date, slot, ride, app, amount, note, screenshot_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLS}`,
    [userId, ride.date, ride.slot, ride.ride, ride.app, ride.amount, ride.note, 'set' in shot ? shot.set : null]
  );
  return c.json(toRide(rows[0]!), 201);
});

rides.put('/:id', async (c) => {
  const userId = c.get('userId');
  const id = parseId(c.req.param('id'));
  if (id === null) return c.json({ error: 'Invalid id' }, 400);
  const body = await readJson(c);
  const parsed = parseRide(body);
  const shot = parseShot(body.screenshot, userId);
  if ('error' in parsed) return c.json({ error: parsed.error }, 400);
  if ('error' in shot) return c.json({ error: shot.error }, 400);

  const before = await query<{ screenshotId: string | null }>(
    'SELECT screenshot_id AS "screenshotId" FROM rides WHERE id = $1 AND user_id = $2',
    [id, userId]
  );
  if (!before.rows[0]) return c.json({ error: 'Ride not found' }, 404);

  const { ride } = parsed;
  const params: unknown[] = [ride.date, ride.slot, ride.ride, ride.app, ride.amount, ride.note, id, userId];
  let shotSql = '';
  if ('set' in shot) {
    params.push(shot.set);
    shotSql = `, screenshot_id = $${params.length}`;
  }
  const { rows } = await query<RideRow>(
    `UPDATE rides SET date = $1, slot = $2, ride = $3, app = $4, amount = $5, note = $6, updated_at = now()${shotSql}
     WHERE id = $7 AND user_id = $8 RETURNING ${COLS}`,
    params
  );
  if (!rows[0]) return c.json({ error: 'Ride not found' }, 404);

  // Replaced or removed → delete the old image from Cloudinary
  const oldShot = before.rows[0].screenshotId;
  if ('set' in shot && oldShot && oldShot !== shot.set) await deleteScreenshot(oldShot);
  return c.json(toRide(rows[0]));
});

rides.delete('/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (id === null) return c.json({ error: 'Invalid id' }, 400);
  const { rows } = await query<{ screenshotId: string | null }>(
    'DELETE FROM rides WHERE id = $1 AND user_id = $2 RETURNING screenshot_id AS "screenshotId"',
    [id, c.get('userId')]
  );
  if (!rows[0]) return c.json({ error: 'Ride not found' }, 404);
  await deleteScreenshot(rows[0].screenshotId);
  return c.body(null, 204);
});
