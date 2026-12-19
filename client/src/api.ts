import type { CloudinaryUpload } from './types';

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

interface UploadSignature {
  cloudName: string;
  apiKey: string;
  folder: string;
  type: string;
  timestamp: number;
  signature: string;
}

// Uploads a screenshot (data URL) straight from the browser to Cloudinary.
// The API signs the upload first, so only logged-in users can upload, and only into their own private folder.
export async function uploadScreenshot(dataUrl: string): Promise<CloudinaryUpload> {
  const sig = await api<UploadSignature>('/rides/upload-signature', { method: 'POST' });
  const form = new FormData();
  form.append('file', dataUrl);
  form.append('api_key', sig.apiKey);
  form.append('timestamp', String(sig.timestamp));
  form.append('signature', sig.signature);
  form.append('folder', sig.folder);
  form.append('type', sig.type);

  let res: Response;
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, { method: 'POST', body: form });
  } catch {
    throw new Error('Could not upload the screenshot. Check your internet and try again.');
  }
  const data = (await res.json().catch(() => ({}))) as {
    public_id?: string;
    version?: number;
    signature?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data.public_id || data.version === undefined || !data.signature) {
    throw new Error(`Screenshot upload failed${data.error?.message ? `: ${data.error.message}` : ''}`);
  }
  return { publicId: data.public_id, version: data.version, signature: data.signature };
}
