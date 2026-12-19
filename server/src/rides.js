import { Router } from 'express';
import { query } from './db.js';
import { requireAuth } from './auth.js';

export const SLOTS = ['Morning', 'Evening', 'Other'];
export const RIDES = ['Auto', 'Cab', 'Bike'];
export const APPS = ['Rapido', 'Uber', 'Ola', 'Namma Yatri', 'Cash', 'Other'];

const MAX_SHOT_BYTES = 2 * 1024 * 1024; // 2 MB after compression is plenty
const COLS = `id, date, slot, ride, app, amount, note,
  (screenshot IS NOT NULL) AS "hasShot", created_at AS "createdAt", updated_at AS "updatedAt"`;

export const ridesRouter = Router();
ridesRouter.use(requireAuth);

// Validates the body and returns { ride, error }
function parseRide(body) {
  const date = String(body.date || '');
  const amount = Number(body.amount);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return { error: 'Invalid date' };
  if (!SLOTS.includes(body.slot)) return { error: 'Invalid time of day' };
  if (!RIDES.includes(body.ride)) return { error: 'Invalid ride type' };
  if (!APPS.includes(body.app)) return { error: 'Invalid app' };
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return { error: 'Invalid amount' };
  return {
    ride: { date, slot: body.slot, ride: body.ride, app: body.app, amount: Math.round(amount * 100) / 100, note: String(body.note || '').trim().slice(0, 200) },
  };
}

// screenshot: undefined = keep as is, null = remove, "data:image/...;base64,..." = new image
function parseShot(value) {
  if (value === undefined) return { keep: true };
  if (value === null) return { data: null };
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(value));
  if (!m) return { error: 'Screenshot must be an image' };
  const data = Buffer.from(m[2], 'base64');
  if (data.length > MAX_SHOT_BYTES) return { error: 'Screenshot is too large' };
  return { data };
}

// GET /api/rides?month=2026-12  (or ?recent=50 for the latest entries, used for suggestions)
ridesRouter.get('/', async (req, res) => {
  if (req.query.recent) {
    const limit = Math.min(Number(req.query.recent) || 50, 200);
    const { rows } = await query(`SELECT ${COLS} FROM rides WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`, [req.userId, limit]);
    return res.json(rows);
  }
  const month = String(req.query.month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'month must look like 2026-12' });
  const start = `${month}-01`;
  const { rows } = await query(
    `SELECT ${COLS} FROM rides
     WHERE user_id = $1 AND date >= $2::date AND date < ($2::date + INTERVAL '1 month')
     ORDER BY date DESC, created_at DESC`,
    [req.userId, start]
  );
  res.json(rows);
});

ridesRouter.post('/', async (req, res) => {
  const { ride, error } = parseRide(req.body);
  const shot = parseShot(req.body.screenshot ?? null);
  if (error || shot.error) return res.status(400).json({ error: error || shot.error });
  const { rows } = await query(
    `INSERT INTO rides (user_id, date, slot, ride, app, amount, note, screenshot)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLS}`,
    [req.userId, ride.date, ride.slot, ride.ride, ride.app, ride.amount, ride.note, shot.data]
  );
  res.status(201).json(rows[0]);
});

ridesRouter.put('/:id', async (req, res) => {
  const { ride, error } = parseRide(req.body);
  const shot = parseShot(req.body.screenshot);
  if (error || shot.error) return res.status(400).json({ error: error || shot.error });
  const params = [ride.date, ride.slot, ride.ride, ride.app, ride.amount, ride.note, req.params.id, req.userId];
  let shotSql = '';
  if (!shot.keep) {
    params.push(shot.data);
    shotSql = `, screenshot = $${params.length}`;
  }
  const { rows } = await query(
    `UPDATE rides SET date = $1, slot = $2, ride = $3, app = $4, amount = $5, note = $6, updated_at = now()${shotSql}
     WHERE id = $7 AND user_id = $8 RETURNING ${COLS}`,
    params
  );
  if (!rows[0]) return res.status(404).json({ error: 'Ride not found' });
  res.json(rows[0]);
});

ridesRouter.delete('/:id', async (req, res) => {
  const { rowCount } = await query('DELETE FROM rides WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  if (!rowCount) return res.status(404).json({ error: 'Ride not found' });
  res.status(204).end();
});

ridesRouter.get('/:id/screenshot', async (req, res) => {
  const { rows } = await query('SELECT screenshot FROM rides WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  const data = rows[0]?.screenshot;
  if (!data) return res.status(404).json({ error: 'No screenshot' });
  const type = data[0] === 0x89 ? 'image/png' : data[0] === 0x52 ? 'image/webp' : 'image/jpeg';
  res.set({ 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' }).send(data);
});
