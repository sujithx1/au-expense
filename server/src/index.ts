// Hono API running on Bun. Bun runs TypeScript directly and loads .env automatically.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { migrate, query } from './db.ts';
import { auth } from './auth.ts';
import { rides } from './rides.ts';
import { moveDbScreenshotsToCloudinary } from './cloudinary.ts';
import type { AppEnv } from './env.ts';

const app = new Hono<AppEnv>().basePath('/api');

// Accept requests from any origin (Access-Control-Allow-Origin: *).
// Safe here because login uses a Bearer token, not cookies, so other sites can't act as a logged-in user.
app.use('*', cors());

// Screenshots go straight from the browser to Cloudinary, so request bodies stay small
app.use('*', bodyLimit({ maxSize: 100 * 1024, onError: (c) => c.json({ error: 'Upload is too large' }, 413) }));

app.get('/health', async (c) => {
  await query('SELECT 1');
  return c.json({ ok: true });
});

app.route('/auth', auth);
app.route('/rides', rides);

app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'Something went wrong' }, 500);
});

await migrate();
// Older versions kept screenshots in the database; move any that are left (runs in the background)
moveDbScreenshotsToCloudinary().catch((err) => console.error('Screenshot move failed:', err));

const port = Number(process.env.PORT) || 4000;
console.log(`API running on http://localhost:${port}`);

// Bun serves the default export
export default { port, fetch: app.fetch };
