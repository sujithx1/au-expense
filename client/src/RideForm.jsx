import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { APPS, RIDES, SLOTS, compressImage, inr, useShot, ymd } from './utils.js';
import Modal from './Modal.jsx';

// Suggestion for a new ride: morning before 3 PM, evening after;
// ride type and app copied from your last ride in that slot.
function suggest(recent) {
  const slot = new Date().getHours() < 15 ? 'Morning' : 'Evening';
  const last = recent.find((r) => r.slot === slot) || recent[0];
  return { date: ymd(new Date()), slot, ride: last?.ride || 'Auto', app: last?.app || 'Rapido', amount: '', note: '' };
}

export default function RideForm({ ride, known, recent, onClose, onSaved, notify }) {
  const [form, setForm] = useState(() =>
    ride ? { date: ride.date, slot: ride.slot, ride: ride.ride, app: ride.app, amount: String(ride.amount), note: ride.note } : suggest(recent)
  );
  const [shot, setShot] = useState(undefined); // undefined = unchanged, null = removed, dataURL = new
  const [busy, setBusy] = useState(false);
  const [processing, setProcessing] = useState(false);
  const existingShot = useShot(ride);
  const amountRef = useRef(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!ride) setTimeout(() => amountRef.current?.focus(), 50);
  }, [ride]);

  // One-tap amounts you paid before for the same slot + ride + app
  const quick = useMemo(
    () => [...new Set(recent.filter((r) => r.slot === form.slot && r.ride === form.ride && r.app === form.app).map((r) => r.amount))].slice(0, 4),
    [recent, form.slot, form.ride, form.app]
  );

  const duplicate =
    form.slot !== 'Other' && known.some((r) => r.id !== ride?.id && r.date === form.date && r.slot === form.slot);

  const preview = shot === undefined ? existingShot : shot;

  async function pickFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    try {
      setShot(await compressImage(file));
    } catch (err) {
      notify(err.message);
    } finally {
      setProcessing(false);
    }
  }

  async function save(e, close) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!form.date) return notify('Pick a date');
    if (!(amount >= 0)) {
      amountRef.current?.focus();
      return notify('Enter the amount');
    }
    const body = { ...form, amount, note: form.note.trim() };
    if (shot !== undefined) body.screenshot = shot;
    setBusy(true);
    try {
      const saved = ride
        ? await api(`/rides/${ride.id}`, { method: 'PUT', body })
        : await api('/rides', { method: 'POST', body });
      close();
      onSaved(saved, ride ? 'Updated' : 'Saved');
    } catch (err) {
      notify(err.message);
      setBusy(false);
    }
  }

  async function remove(close) {
    if (!confirm('Delete this ride and its screenshot?')) return;
    setBusy(true);
    try {
      await api(`/rides/${ride.id}`, { method: 'DELETE' });
      close();
      onSaved(null, 'Deleted');
    } catch (err) {
      notify(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal className="sheet" onClose={onClose}>
      {(close) => (
        <form onSubmit={(e) => save(e, close)} noValidate>
          <div className="sheet-head">
            <h2>{ride ? 'Edit ride' : 'Add ride'}</h2>
            <button type="button" className="icon-btn" onClick={close} aria-label="Close">✕</button>
          </div>

          <div className="sheet-body">
            <label className="field"><span>Date</span>
              <input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} required />
            </label>

            <Chips label="When" name="slot" options={SLOTS} value={form.slot} onChange={(v) => set('slot', v)} />
            <Chips label="Ride" name="ride" options={RIDES} value={form.ride} onChange={(v) => set('ride', v)} />
            <Chips label="App" name="app" options={APPS} value={form.app} onChange={(v) => set('app', v)} />

            <label className="field"><span>Amount paid</span>
              <div className="amount">
                <i>₹</i>
                <input ref={amountRef} type="number" inputMode="decimal" step="0.01" min="0" placeholder="0"
                  value={form.amount} onChange={(e) => set('amount', e.target.value)} />
              </div>
            </label>
            {quick.length > 0 && (
              <div className="quick">
                <span>Recent:</span>
                {quick.map((a) => <button type="button" key={a} onClick={() => set('amount', String(a))}>{inr(a)}</button>)}
              </div>
            )}

            <div className="field"><span>Payment screenshot</span>
              <label className="shot-drop">
                <input type="file" accept="image/*" hidden onChange={pickFile} />
                {preview
                  ? <img src={preview} alt="Screenshot preview" />
                  : <span>{processing ? 'Processing…' : ride?.hasShot && shot === undefined ? 'Loading…' : 'Tap to attach screenshot'}</span>}
              </label>
              {preview && <button type="button" className="link danger" onClick={() => setShot(null)}>Remove screenshot</button>}
            </div>

            <label className="field"><span>Note <em>(optional)</em></span>
              <input value={form.note} onChange={(e) => set('note', e.target.value)} maxLength={200} placeholder="e.g. Home → Office" />
            </label>

            {duplicate && <p className="warn">You already logged a {form.slot.toLowerCase()} ride on this date.</p>}
          </div>

          <div className="sheet-foot">
            {ride && <button type="button" className="btn danger" disabled={busy} onClick={() => remove(close)}>Delete</button>}
            <button type="submit" className="btn primary" disabled={busy || processing}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function Chips({ label, name, options, value, onChange }) {
  return (
    <div className="field"><span>{label}</span>
      <div className="chips">
        {options.map((o) => (
          <label key={o}>
            <input type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} />
            <span>{o}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
