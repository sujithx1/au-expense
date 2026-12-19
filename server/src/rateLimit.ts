import { createMiddleware } from 'hono/factory';
import { clientIp } from './env.ts';

// Small in-memory rate limiter (fine for a single server instance)
export function rateLimit({ windowMs, limit }: { windowMs: number; limit: number }) {
  const hits = new Map<string, { count: number; reset: number }>();

  // Forget expired entries now and then so the map doesn't grow forever
  setInterval(() => {
    const now = Date.now();
    for (const [ip, h] of hits) if (h.reset <= now) hits.delete(ip);
  }, windowMs).unref();

  return createMiddleware(async (c, next) => {
    const now = Date.now();
    const ip = clientIp(c);
    let h = hits.get(ip);
    if (!h || h.reset <= now) {
      h = { count: 0, reset: now + windowMs };
      hits.set(ip, h);
    }
    h.count++;

    c.header('RateLimit-Limit', String(limit));
    c.header('RateLimit-Remaining', String(Math.max(0, limit - h.count)));
    c.header('RateLimit-Reset', String(Math.ceil((h.reset - now) / 1000)));
    if (h.count > limit) return c.json({ error: 'Too many attempts, try again later' }, 429);
    await next();
  });
}
