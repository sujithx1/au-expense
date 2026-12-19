const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');

let token = localStorage.getItem('token');
let onUnauthorized = () => {};

export const getToken = () => token;
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
export function setToken(t) {
  token = t;
  if (t) localStorage.setItem('token', t);
  else localStorage.removeItem('token');
}

const authHeader = () => (token ? { Authorization: `Bearer ${token}` } : {});

// Small fetch wrapper: JSON in, JSON out, throws Error(message) on failure
export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...authHeader() },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the server. Check your internet and try again.');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Screenshots need the auth header, so fetch them as blobs and hand back object URLs
const shotCache = new Map();
export function shotUrl(ride) {
  const key = `${ride.id}:${ride.updatedAt}`;
  if (!shotCache.has(key)) {
    const p = fetch(`${BASE}/api/rides/${ride.id}/screenshot?v=${encodeURIComponent(ride.updatedAt)}`, { headers: authHeader() })
      .then((r) => {
        if (!r.ok) throw new Error('Screenshot not found');
        return r.blob();
      })
      .then((b) => URL.createObjectURL(b));
    p.catch(() => shotCache.delete(key));
    shotCache.set(key, p);
  }
  return shotCache.get(key);
}

export function clearShots() {
  shotCache.forEach((p) => p.then(URL.revokeObjectURL, () => {}));
  shotCache.clear();
}
