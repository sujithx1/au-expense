// Bun runs TypeScript directly and loads .env automatically
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { migrate, query } from './db.ts';
import { authRouter } from './auth.ts';
import { ridesRouter } from './rides.ts';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

// Accept requests from any origin (Access-Control-Allow-Origin: *).
// Safe here because login uses a Bearer token, not cookies, so other sites can't act as a logged-in user.
app.use(cors());
app.use(express.json({ limit: '4mb' })); // screenshots arrive as base64 in JSON
app.set('trust proxy', 1); // Render sits behind a proxy (needed for rate limiting)

app.get('/api/health', async (_req, res) => {
  await query('SELECT 1');
  res.json({ ok: true });
});

app.use('/api/auth', authRouter);
app.use('/api/rides', ridesRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

interface HttpError extends Error {
  type?: string;
  code?: string;
}

// Express 5 passes errors from async routes here
app.use((err: HttpError, _req: Request, res: Response, _next: NextFunction) => {
  if (err.type === 'entity.too.large') return void res.status(413).json({ error: 'Upload is too large' });
  if (err.type === 'entity.parse.failed') return void res.status(400).json({ error: 'Invalid JSON' });
  if (err.code === '22P02') return void res.status(400).json({ error: 'Invalid id' }); // bad integer in URL
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

await migrate();
app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
