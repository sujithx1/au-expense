import { Router, type NextFunction, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { query } from './db.ts';

// req.userId is set by requireAuth on protected routes
declare global {
  namespace Express {
    interface Request {
      userId?: number;
    }
  }
}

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
const sign = (user: PublicUser) => jwt.sign({ sub: String(user.id) }, SECRET, { expiresIn: '30d' });
const publicUser = (u: PublicUser): PublicUser => ({ id: u.id, name: u.name, email: u.email });

// Protects routes: expects "Authorization: Bearer <token>"
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const [type, token] = (req.headers.authorization ?? '').split(' ');
  if (type !== 'Bearer' || !token) return void res.status(401).json({ error: 'Please log in' });
  try {
    const payload = jwt.verify(token, SECRET);
    const id = typeof payload === 'object' ? Number(payload.sub) : NaN;
    if (!Number.isInteger(id)) throw new Error('bad token');
    req.userId = id;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
}

export const authRouter = Router();

// Slow down password guessing: 20 attempts per 15 minutes per IP
authRouter.use(
  ['/login', '/register'],
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts, try again later' },
  })
);

authRouter.post('/register', async (req, res) => {
  const name = String(req.body?.name ?? '').trim().slice(0, 60);
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!EMAIL_RE.test(email)) return void res.status(400).json({ error: 'Enter a valid email' });
  if (password.length < 6) return void res.status(400).json({ error: 'Password must be at least 6 characters' });

  const exists = await query('SELECT 1 FROM users WHERE email = $1', [email]);
  if (exists.rowCount) return void res.status(409).json({ error: 'An account with this email already exists' });

  // Bun's built-in hashing (argon2id); no bcrypt package needed
  const hash = await Bun.password.hash(password);
  const { rows } = await query<PublicUser>(
    'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
    [name, email, hash]
  );
  const user = rows[0]!;
  res.status(201).json({ token: sign(user), user: publicUser(user) });
});

authRouter.post('/login', async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const { rows } = await query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user || !(await Bun.password.verify(password, user.password_hash))) {
    return void res.status(401).json({ error: 'Wrong email or password' });
  }
  res.json({ token: sign(user), user: publicUser(user) });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const { rows } = await query<PublicUser>('SELECT id, name, email FROM users WHERE id = $1', [req.userId]);
  if (!rows[0]) return void res.status(401).json({ error: 'Account not found' });
  res.json({ user: rows[0] });
});
