'use strict';

const SLOTS = ['Morning', 'Evening', 'Other'];
const RIDES = ['Auto', 'Cab', 'Bike'];
const APPS = ['Rapido', 'Uber', 'Ola', 'Namma Yatri', 'Cash', 'Other'];

const $ = (s) => document.querySelector(s);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDay = (date) => new Date(date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const ICON_IMG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-9 9"/></svg>';
const ICON_ADD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2" stroke-dasharray="3 3"/><path d="M12 9v6M9 12h6"/></svg>';

/* ---------- Storage (IndexedDB: rides + screenshots kept separately) ---------- */
const db = (() => {
  let p;
  const open = () => (p ||= new Promise((res, rej) => {
    const r = indexedDB.open('ride-expenses', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('rides', { keyPath: 'id' });
      r.result.createObjectStore('shots');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async (store, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req && req.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  };
  return {
    allRides: () => run('rides', 'readonly', (s) => s.getAll()),
    putRide: (r) => run('rides', 'readwrite', (s) => s.put(r)),
    delRide: (id) => run('rides', 'readwrite', (s) => s.delete(id)),
    getShot: (id) => run('shots', 'readonly', (s) => s.get(id)),
    putShot: (id, data) => run('shots', 'readwrite', (s) => s.put(data, id)),
    delShot: (id) => run('shots', 'readwrite', (s) => s.delete(id)),
  };
})();

/* ---------- State ---------- */
let rides = [];
const state = { month: ymd(new Date()).slice(0, 7), filter: 'all' };
const byRecent = () => [...rides].sort((a, b) => b.createdAt - a.createdAt);
const monthRides = () => rides.filter((r) => r.date.startsWith(state.month));

/* ---------- Render ---------- */
function render() {
  const [y, m] = state.month.split('-').map(Number);
  $('#monthLabel').textContent = new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

  const all = monthRides();
  const list = all
    .filter((r) => state.filter === 'all' || (state.filter === 'noproof' ? !r.hasShot : r.slot === state.filter))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const total = list.reduce((s, r) => s + Number(r.amount), 0);

  $('#total').textContent = inr(total);
  $('#count').textContent = list.length;
  $('#missing').textContent = all.filter((r) => !r.hasShot).length;
  $('#empty').hidden = list.length > 0;
  $('#tableWrap').hidden = list.length === 0;
  if (list.length === 0) {
    $('#empty').querySelector('b').textContent = all.length ? 'Nothing matches this filter.' : 'No rides this month.';
  }

  // Mobile: cards grouped by day
  const groups = new Map();
  for (const r of list) {
    if (!groups.has(r.date)) groups.set(r.date, []);
    groups.get(r.date).push(r);
  }
  $('#cards').innerHTML = [...groups].map(([date, items]) => `
    <section class="day">
      <header><span>${fmtDay(date)}</span><span>${inr(items.reduce((s, r) => s + Number(r.amount), 0))}</span></header>
      ${items.map(cardHTML).join('')}
    </section>`).join('');

  // Laptop: table
  $('#tbody').innerHTML = list.map(rowHTML).join('');
  $('#tfootTotal').textContent = inr(total);
  loadThumbs();
}

const tag = (r) => `<span class="tag ${r.slot.toLowerCase()}">${esc(r.slot)}</span>`;

function cardHTML(r) {
  return `<div class="ride">
    <button class="ride-main" data-edit="${r.id}">
      ${tag(r)}
      <span class="what"><b>${esc(r.ride)} · ${esc(r.app)}</b>${r.note ? `<small>${esc(r.note)}</small>` : ''}</span>
      <span class="amt">${inr(r.amount)}</span>
    </button>
    ${r.hasShot
      ? `<button class="proof" data-shot="${r.id}" aria-label="View screenshot">${ICON_IMG}</button>`
      : `<button class="proof none" data-edit="${r.id}" aria-label="Add screenshot">${ICON_ADD}</button>`}
  </div>`;
}

function rowHTML(r) {
  return `<tr>
    <td>${fmtDay(r.date)}</td>
    <td>${tag(r)}</td>
    <td>${esc(r.ride)}</td>
    <td>${esc(r.app)}</td>
    <td class="note" title="${esc(r.note)}">${esc(r.note) || '—'}</td>
    <td class="num">${inr(r.amount)}</td>
    <td>${r.hasShot
      ? `<button class="thumb" data-shot="${r.id}" data-thumb="${r.id}" aria-label="View screenshot"></button>`
      : `<button class="link danger" data-edit="${r.id}">Add</button>`}</td>
    <td><button class="link muted" data-edit="${r.id}">Edit</button></td>
  </tr>`;
}

// Table thumbnails load lazily, only on laptop-size screens
async function loadThumbs() {
  if (!matchMedia('(min-width: 768px)').matches) return;
  for (const el of document.querySelectorAll('[data-thumb]')) {
    const data = await db.getShot(el.dataset.thumb);
    if (data && el.isConnected) el.innerHTML = `<img src="${data}" alt="">`;
  }
}

/* ---------- Form ---------- */
let editing = null;
let shotChange; // undefined = unchanged, null = removed, string = new image
const form = $('#form');
const F = form.elements;

function buildChips(el, name, values) {
  el.innerHTML = values.map((v) => `<label><input type="radio" name="${name}" value="${esc(v)}"><span>${esc(v)}</span></label>`).join('');
}
buildChips($('#slotChips'), 'slot', SLOTS);
buildChips($('#rideChips'), 'ride', RIDES);
buildChips($('#appChips'), 'app', APPS);

function openForm(r) {
  editing = r || null;
  shotChange = undefined;
  form.reset();
  $('#formTitle').textContent = r ? 'Edit ride' : 'Add ride';
  $('#delBtn').hidden = !r;

  if (r) {
    F.date.value = r.date;
    F.slot.value = r.slot;
    F.ride.value = r.ride;
    F.app.value = r.app;
    F.amount.value = r.amount;
    F.note.value = r.note || '';
    showShot(null);
    if (r.hasShot) db.getShot(r.id).then((d) => editing === r && shotChange === undefined && showShot(d || null));
  } else {
    // Suggestion: morning before 3 PM, evening after; ride & app from your last similar entry
    const now = new Date();
    const slot = now.getHours() < 15 ? 'Morning' : 'Evening';
    const last = byRecent().find((x) => x.slot === slot) || byRecent()[0];
    F.date.value = ymd(now);
    F.slot.value = slot;
    F.ride.value = last?.ride || 'Auto';
    F.app.value = last?.app || 'Rapido';
    showShot(null);
  }
  updateHints();
  $('#formDlg').showModal();
  if (!r) setTimeout(() => F.amount.focus(), 50);
}

function updateHints() {
  // Recent amounts for the same ride + app, one tap to fill
  const amts = [...new Set(byRecent()
    .filter((r) => r.ride === F.ride.value && r.app === F.app.value && r.slot === F.slot.value)
    .map((r) => Number(r.amount)))].slice(0, 4);
  $('#quickAmts').innerHTML = amts.length
    ? '<span>Recent:</span>' + amts.map((a) => `<button type="button" data-amt="${a}">${inr(a)}</button>`).join('')
    : '';

  // Warn about a likely duplicate (same date + same morning/evening slot)
  const dup = F.slot.value !== 'Other' && rides.some((r) => r.id !== editing?.id && r.date === F.date.value && r.slot === F.slot.value);
  $('#dupWarn').hidden = !dup;
  if (dup) $('#dupWarn').textContent = `You already logged a ${F.slot.value.toLowerCase()} ride on this date.`;
}

function showShot(data) {
  const img = $('#shotPreview');
  if (data) {
    img.src = data;
    img.hidden = false;
    $('#shotHint').hidden = true;
    $('#shotRemove').hidden = false;
  } else {
    img.removeAttribute('src');
    img.hidden = true;
    $('#shotHint').hidden = false;
    $('#shotHint').textContent = 'Tap to attach screenshot';
    $('#shotRemove').hidden = true;
  }
}

// Shrink screenshots so storage stays small (long side 1600px, JPEG)
function compress(file, max = 1600, quality = 0.72) {
  return new Promise((res, rej) => {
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
      res(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('bad image')); };
    img.src = url;
  });
}

form.addEventListener('change', (e) => {
  if (['slot', 'ride', 'app', 'date'].includes(e.target.name)) updateHints();
});

$('#quickAmts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-amt]');
  if (b) F.amount.value = b.dataset.amt;
});

$('#shotInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  $('#shotHint').textContent = 'Processing…';
  try {
    shotChange = await compress(file);
    showShot(shotChange);
  } catch {
    showShot(null);
    toast('Could not read that image');
  }
});

$('#shotRemove').addEventListener('click', () => { shotChange = null; showShot(null); });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const amount = parseFloat(F.amount.value);
  if (!F.date.value) return F.date.focus();
  if (!(amount >= 0)) { F.amount.focus(); return toast('Enter the amount'); }

  const r = {
    ...(editing || { id: newId(), createdAt: Date.now() }),
    date: F.date.value,
    slot: F.slot.value || 'Other',
    ride: F.ride.value || 'Auto',
    app: F.app.value || 'Other',
    amount,
    note: F.note.value.trim(),
    hasShot: shotChange === undefined ? !!editing?.hasShot : !!shotChange,
    updatedAt: Date.now(),
  };

  $('#saveBtn').disabled = true;
  try {
    if (shotChange) await db.putShot(r.id, shotChange);
    else if (shotChange === null) await db.delShot(r.id);
    await db.putRide(r);
  } catch (err) {
    $('#saveBtn').disabled = false;
    return toast('Could not save — storage may be full');
  }
  $('#saveBtn').disabled = false;

  rides = rides.filter((x) => x.id !== r.id).concat(r);
  state.month = r.date.slice(0, 7);
  $('#formDlg').close();
  render();
  toast(editing ? 'Updated' : 'Saved');
});

$('#delBtn').addEventListener('click', async () => {
  if (!editing || !confirm('Delete this ride and its screenshot?')) return;
  await db.delRide(editing.id);
  await db.delShot(editing.id);
  rides = rides.filter((x) => x.id !== editing.id);
  $('#formDlg').close();
  render();
  toast('Deleted');
});

/* ---------- Viewer ---------- */
async function viewShot(id) {
  const data = await db.getShot(id);
  if (!data) return toast('Screenshot not found');
  $('#viewImg').src = data;
  $('#viewDlg').showModal();
}

/* ---------- Export / backup ---------- */
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function toCSV(list) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Date', 'When', 'Ride', 'App', 'Amount', 'Note', 'Screenshot']];
  [...list].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .forEach((r) => rows.push([r.date, r.slot, r.ride, r.app, r.amount, r.note, r.hasShot ? 'Yes' : 'No']));
  rows.push(['Total', '', '', '', list.reduce((s, r) => s + Number(r.amount), 0), '', '']);
  return '\ufeff' + rows.map((row) => row.map(q).join(',')).join('\r\n');
}

$('#exportCsv').addEventListener('click', () => {
  const list = monthRides();
  if (!list.length) return toast('No rides this month');
  download(`ride-expenses-${state.month}.csv`, toCSV(list), 'text/csv');
});

$('#exportAllCsv').addEventListener('click', () => {
  if (!rides.length) return toast('Nothing to export');
  download('ride-expenses-all.csv', toCSV(rides), 'text/csv');
});

$('#backupBtn').addEventListener('click', async () => {
  const shots = {};
  for (const r of rides) if (r.hasShot) shots[r.id] = await db.getShot(r.id);
  const data = { app: 'ride-expenses', version: 1, exportedAt: new Date().toISOString(), rides, shots };
  download(`ride-expenses-backup-${ymd(new Date())}.json`, JSON.stringify(data), 'application/json');
});

$('#restoreInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'ride-expenses' || !Array.isArray(data.rides)) throw new Error('not a backup');
    if (!confirm(`Restore ${data.rides.length} rides? Rides already here with the same ID will be overwritten.`)) return;
    for (const r of data.rides) {
      await db.putRide(r);
      if (data.shots?.[r.id]) await db.putShot(r.id, data.shots[r.id]);
    }
    rides = await db.allRides();
    $('#moreDlg').close();
    render();
    toast(`Restored ${data.rides.length} rides`);
  } catch {
    toast('That file is not a valid backup');
  }
});

/* ---------- Misc UI ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2000);
}

function shiftMonth(delta) {
  const [y, m] = state.month.split('-').map(Number);
  state.month = ymd(new Date(y, m - 1 + delta, 1)).slice(0, 7);
  render();
}

$('#prevMonth').addEventListener('click', () => shiftMonth(-1));
$('#nextMonth').addEventListener('click', () => shiftMonth(1));
$('#addBtn').addEventListener('click', () => openForm());
$('#moreBtn').addEventListener('click', () => $('#moreDlg').showModal());

$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-filter]');
  if (!b) return;
  state.filter = b.dataset.filter;
  document.querySelectorAll('#filters button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  render();
});

document.addEventListener('click', (e) => {
  const edit = e.target.closest('[data-edit]');
  const shot = e.target.closest('[data-shot]');
  const close = e.target.closest('[data-close]');
  if (shot) viewShot(shot.dataset.shot);
  else if (edit) openForm(rides.find((r) => r.id === edit.dataset.edit));
  else if (close) close.closest('dialog').close();
});

// Click outside a dialog closes it
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

matchMedia('(min-width: 768px)').addEventListener('change', loadThumbs);

/* ---------- Start ---------- */
(async () => {
  try {
    rides = await db.allRides();
  } catch {
    toast('Storage is not available in this browser');
  }
  render();
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
