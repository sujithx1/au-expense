import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { sign, verify } from 'hono/jwt';
import { query } from './db.ts';
import { readJson, type AppEnv } from './env.ts';
import { rateLimit } from './rateLimit.ts';

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
}
type PublicUser = Pick<UserRow, 'id' | 'username'>;

const SECRET = process.env.JWT_SECRET ?? '';
if (SECRET.length < 16) {
  console.error('JWT_SECRET must be set to a long random string (16+ characters).');
  process.exit(1);
}

// Usernames are stored lowercase, so "Sujith" and "sujith" are the same account
export const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;
const normalizeUsername = (v: unknown) => String(v ?? '').trim().toLowerCase();
const TOKEN_DAYS = 30;

const signToken = (user: PublicUser) =>
  sign({ sub: String(user.id), exp: Math.floor(Date.now() / 1000) + TOKEN_DAYS * 24 * 60 * 60 }, SECRET, 'HS256');
const publicUser = (u: PublicUser): PublicUser => ({ id: u.id, username: u.username });

// Protects routes: expects "Authorization: Bearer <token>"
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const [type, token] = (c.req.header('authorization') ?? '').split(' ');
  if (type !== 'Bearer' || !token) return c.json({ error: 'Please log in' }, 401);
  try {
    const payload = await verify(token, SECRET, 'HS256'); // also checks expiry
    const id = Number(payload.sub);
    if (!Number.isInteger(id)) throw new Error('bad token');
    c.set('userId', id);
  } catch {
    return c.json({ error: 'Session expired, please log in again' }, 401);
  }
  await next();
});

export const auth = new Hono<AppEnv>();

// Slow down password guessing: 20 attempts per 15 minutes per IP
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 });
auth.use('/login', limiter);
auth.use('/register', limiter);
auth.use('/username', limiter);
auth.use('/password', limiter);

// Returns the user if `password` is their current password, else null
async function checkCurrentPassword(userId: number, password: string): Promise<UserRow | null> {
  const { rows } = await query<UserRow>('SELECT id, username, password_hash FROM users WHERE id = $1', [userId]);
  const user = rows[0];
  if (!user || !(await Bun.password.verify(password, user.password_hash))) return null;
  return user;
}

auth.post('/register', async (c) => {
  const body = await readJson(c);
  const username = normalizeUsername(body.username);
  const password = String(body.password ?? '');

  if (!USERNAME_RE.test(username)) {
    return c.json({ error: 'Username must be 3–30 characters: letters, numbers, . _ or -' }, 400);
  }
  if (password.length < 6) return c.json({ error: 'Password must be at least 6 characters' }, 400);

  // Bun's built-in hashing (argon2id); no bcrypt package needed
  const hash = await Bun.password.hash(password);
  const { rows } = await query<PublicUser>(
    `INSERT INTO users (username, password_hash) VALUES ($1, $2)
     ON CONFLICT (username) DO NOTHING
     RETURNING id, username`,
    [username, hash]
  );
  const user = rows[0];
  if (!user) return c.json({ error: 'That username is taken' }, 409);
  return c.json({ token: await signToken(user), user: publicUser(user) }, 201);
});

auth.post('/login', async (c) => {
  const body = await readJson(c);
  const username = normalizeUsername(body.username);
  const password = String(body.password ?? '');
  const { rows } = await query<UserRow>('SELECT id, username, password_hash FROM users WHERE username = $1', [username]);
  const user = rows[0];
  if (!user || !(await Bun.password.verify(password, user.password_hash))) {
    return c.json({ error: 'Wrong username or password' }, 401);
  }
  return c.json({ token: await signToken(user), user: publicUser(user) });
});

auth.get('/me', requireAuth, async (c) => {
  const { rows } = await query<PublicUser>('SELECT id, username FROM users WHERE id = $1', [c.get('userId')]);
  if (!rows[0]) return c.json({ error: 'Account not found' }, 401);
  return c.json({ user: rows[0] });
});

// PUT /api/auth/username { username, currentPassword } — change your own username
auth.put('/username', requireAuth, async (c) => {
  const body = await readJson(c);
  const username = normalizeUsername(body.username);
  if (!USERNAME_RE.test(username)) {
    return c.json({ error: 'Username must be 3–30 characters: letters, numbers, . _ or -' }, 400);
  }
  const user = await checkCurrentPassword(c.get('userId'), String(body.currentPassword ?? ''));
  if (!user) return c.json({ error: 'Current password is wrong' }, 403);
  if (user.username === username) return c.json({ user: publicUser(user) });

  const { rows } = await query<PublicUser>(
    `UPDATE users SET username = $1 WHERE id = $2
     AND NOT EXISTS (SELECT 1 FROM users WHERE username = $1)
     RETURNING id, username`,
    [username, user.id]
  );
  if (!rows[0]) return c.json({ error: 'That username is taken' }, 409);
  return c.json({ user: rows[0] });
});

// PUT /api/auth/password { currentPassword, newPassword } — change your own password
auth.put('/password', requireAuth, async (c) => {
  const body = await readJson(c);
  const newPassword = String(body.newPassword ?? '');
  if (newPassword.length < 6) return c.json({ error: 'New password must be at least 6 characters' }, 400);
  const user = await checkCurrentPassword(c.get('userId'), String(body.currentPassword ?? ''));
  if (!user) return c.json({ error: 'Current password is wrong' }, 403);

  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await Bun.password.hash(newPassword), user.id]);
  return c.json({ ok: true });
});
