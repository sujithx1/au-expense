import type { Context } from 'hono';

// Shared Hono types: requireAuth puts the logged-in user's id on the context
export type AppEnv = {
  Variables: {
    userId: number;
  };
};

// Client IP for rate limiting. Render's proxy sets X-Forwarded-For;
// locally, Bun passes its server as the env so we can ask it directly.
export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  const server = c.env as { requestIP?: (req: Request) => { address: string } | null } | undefined;
  return server?.requestIP?.(c.req.raw)?.address ?? 'unknown';
}

// Reads a JSON body, or {} if it is missing or invalid
export async function readJson(c: Context): Promise<Record<string, unknown>> {
  try {
    const body = await c.req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
