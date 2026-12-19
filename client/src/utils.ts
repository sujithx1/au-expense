import { useEffect, useState } from 'react';
import { shotUrl } from './api';
import type { Ride } from './types';

export { APPS, RIDES, SLOTS } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const thisMonth = () => ymd(new Date()).slice(0, 7);
export const inr = (n: number | string) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const sum = (list: Pick<Ride, 'amount'>[]) => list.reduce((s, r) => s + Number(r.amount), 0);
export const fmtDay = (date: string) =>
  new Date(date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

const parseMonth = (month: string) => month.split('-').map(Number) as [number, number];
export const fmtMonth = (month: string) => {
  const [y, m] = parseMonth(month);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
};
export const shiftMonth = (month: string, delta: number) => {
  const [y, m] = parseMonth(month);
  return ymd(new Date(y, m - 1 + delta, 1)).slice(0, 7);
};

// Shrink a screenshot before upload (long side 1600px, JPEG) so it stays ~100-250 KB
export function compressImage(file: File, max = 1600, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      const ctx = c.getContext('2d');
      if (!ctx) return reject(new Error('Could not process that image'));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image'));
    };
    img.src = url;
  });
}

export function toCSV(list: Ride[]): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows: unknown[][] = [['Date', 'When', 'Ride', 'App', 'Amount', 'Note', 'Screenshot']];
  [...list]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .forEach((r) => rows.push([r.date, r.slot, r.ride, r.app, r.amount, r.note, r.hasShot ? 'Yes' : 'No']));
  rows.push(['Total', '', '', '', sum(list), '', '']);
  return '\ufeff' + rows.map((row) => row.map(q).join(',')).join('\r\n');
}

export function download(name: string, content: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// true on laptop-size screens (table view), false on phones (cards)
export function useIsDesktop(): boolean {
  const mq = '(min-width: 768px)';
  const [desktop, setDesktop] = useState(() => matchMedia(mq).matches);
  useEffect(() => {
    const m = matchMedia(mq);
    const on = () => setDesktop(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return desktop;
}

// Loads a ride's screenshot as an object URL (null while loading / if none)
export function useShot(ride: Ride | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!ride?.hasShot) {
      setUrl(null);
      return;
    }
    let alive = true;
    shotUrl(ride).then(
      (u) => alive && setUrl(u),
      () => alive && setUrl(null)
    );
    return () => {
      alive = false;
    };
  }, [ride?.id, ride?.updatedAt, ride?.hasShot]);
  return url;
}

// Becomes true if `busy` stays true for a few seconds (free servers can take ~1 min to wake up)
export function useSlow(busy: boolean, ms = 4000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [busy, ms]);
  return slow;
}
