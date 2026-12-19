import { useEffect, useState } from 'react';
import { shotUrl } from './api.js';

export const SLOTS = ['Morning', 'Evening', 'Other'];
export const RIDES = ['Auto', 'Cab', 'Bike'];
export const APPS = ['Rapido', 'Uber', 'Ola', 'Namma Yatri', 'Cash', 'Other'];

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const thisMonth = () => ymd(new Date()).slice(0, 7);
export const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const sum = (list) => list.reduce((s, r) => s + Number(r.amount), 0);
export const fmtDay = (date) =>
  new Date(date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
};
export const shiftMonth = (month, delta) => {
  const [y, m] = month.split('-').map(Number);
  return ymd(new Date(y, m - 1 + delta, 1)).slice(0, 7);
};

// Shrink a screenshot before upload (long side 1600px, JPEG) so it stays ~100-250 KB
export function compressImage(file, max = 1600, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      const ctx = c.getContext('2d');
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

export function toCSV(list) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Date', 'When', 'Ride', 'App', 'Amount', 'Note', 'Screenshot']];
  [...list]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .forEach((r) => rows.push([r.date, r.slot, r.ride, r.app, r.amount, r.note, r.hasShot ? 'Yes' : 'No']));
  rows.push(['Total', '', '', '', sum(list), '', '']);
  return '\ufeff' + rows.map((row) => row.map(q).join(',')).join('\r\n');
}

export function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// true on laptop-size screens (table view), false on phones (cards)
export function useIsDesktop() {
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
export function useShot(ride) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!ride?.hasShot) return setUrl(null);
    let alive = true;
    shotUrl(ride).then((u) => alive && setUrl(u), () => alive && setUrl(null));
    return () => { alive = false; };
  }, [ride?.id, ride?.updatedAt, ride?.hasShot]);
  return url;
}

// Becomes true if `busy` stays true for a few seconds (free servers can take ~1 min to wake up)
export function useSlow(busy, ms = 4000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return setSlow(false);
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [busy, ms]);
  return slow;
}
