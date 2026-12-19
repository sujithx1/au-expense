// Bun loads .env automatically, so no dotenv package is needed
import express from 'express';
import cors from 'cors';
import { migrate, query } from './db.js';
import { authRouter } from './auth.js';
import { ridesRouter } from './rides.js';

const app = express();
const PORT = process.env.PORT || 4000;

// Only the frontend URL(s) in CLIENT_URL may call the API, e.g. "https://rides.vercel.app,http://localhost:5173"
const allowed = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, ''));
app.use(cors({ origin: (origin, cb) => cb(null, !origin || allowed.includes(origin)) }));
app.use(express.json({ limit: '4mb' })); // screenshots arrive as base64 in JSON
app.set('trust proxy', 1); // Render sits behind a proxy (needed for rate limiting)

app.get('/api/health', async (_req, res) => {
  await query('SELECT 1');
  res.json({ ok: true });
});

app.use('/api/auth', authRouter);
app.use('/api/rides', ridesRouter);

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

// Express 5 passes errors from async routes here
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Upload is too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.code === '22P02') return res.status(400).json({ error: 'Invalid id' }); // bad integer in URL
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

await migrate();
app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
