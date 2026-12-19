import type { Ride } from './types';

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');

let token: string | null = localStorage.getItem('token');
let onUnauthorized: () => void = () => {};

export const getToken = () => token;
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};
export function setToken(t: string | null) {
  token = t;
  if (t) localStorage.setItem('token', t);
  else localStorage.removeItem('token');
}

const authHeader = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
}

// Small fetch wrapper: JSON in, JSON out, throws Error(message) on failure
export async function api<T>(path: string, { method = 'GET', body }: RequestOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...authHeader() },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the server. Check your internet and try again.');
  }
  if (res.status === 204) return null as T;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data as T;
}

// Screenshots need the auth header, so fetch them as blobs and hand back object URLs
const shotCache = new Map<string, Promise<string>>();
export function shotUrl(ride: Pick<Ride, 'id' | 'updatedAt'>): Promise<string> {
  const key = `${ride.id}:${ride.updatedAt}`;
  let p = shotCache.get(key);
  if (!p) {
    p = fetch(`${BASE}/api/rides/${ride.id}/screenshot?v=${encodeURIComponent(ride.updatedAt)}`, { headers: authHeader() })
      .then((r) => {
        if (!r.ok) throw new Error('Screenshot not found');
        return r.blob();
      })
      .then((b) => URL.createObjectURL(b));
    p.catch(() => shotCache.delete(key));
    shotCache.set(key, p);
  }
  return p;
}

export function clearShots() {
  shotCache.forEach((p) => p.then(URL.revokeObjectURL, () => {}));
  shotCache.clear();
}
