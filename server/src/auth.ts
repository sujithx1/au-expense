import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { sign, verify } from 'hono/jwt';
import { query } from './db.ts';
import { readJson, type AppEnv } from './env.ts';
import { rateLimit } from './rateLimit.ts';

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
}
type PublicUser = Pick<UserRow, 'id' | 'name' | 'email'>;

const SECRET = process.env.JWT_SECRET ?? '';
if (SECRET.length < 16) {
  console.error('JWT_SECRET must be set to a long random string (16+ characters).');
  process.exit(1);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_DAYS = 30;

const signToken = (user: PublicUser) =>
  sign({ sub: String(user.id), exp: Math.floor(Date.now() / 1000) + TOKEN_DAYS * 24 * 60 * 60 }, SECRET, 'HS256');
const publicUser = (u: PublicUser): PublicUser => ({ id: u.id, name: u.name, email: u.email });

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

auth.post('/register', async (c) => {
  const body = await readJson(c);
  const name = String(body.name ?? '').trim().slice(0, 60);
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');

  if (!EMAIL_RE.test(email)) return c.json({ error: 'Enter a valid email' }, 400);
  if (password.length < 6) return c.json({ error: 'Password must be at least 6 characters' }, 400);

  const exists = await query('SELECT 1 FROM users WHERE email = $1', [email]);
  if (exists.rowCount) return c.json({ error: 'An account with this email already exists' }, 409);

  // Bun's built-in hashing (argon2id); no bcrypt package needed
  const hash = await Bun.password.hash(password);
  const { rows } = await query<PublicUser>(
    'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
    [name, email, hash]
  );
  const user = rows[0]!;
  return c.json({ token: await signToken(user), user: publicUser(user) }, 201);
});

auth.post('/login', async (c) => {
  const body = await readJson(c);
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const { rows } = await query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user || !(await Bun.password.verify(password, user.password_hash))) {
    return c.json({ error: 'Wrong email or password' }, 401);
  }
  return c.json({ token: await signToken(user), user: publicUser(user) });
});

auth.get('/me', requireAuth, async (c) => {
  const { rows } = await query<PublicUser>('SELECT id, name, email FROM users WHERE id = $1', [c.get('userId')]);
  if (!rows[0]) return c.json({ error: 'Account not found' }, 401);
  return c.json({ user: rows[0] });
});
