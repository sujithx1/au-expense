import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { download, fmtDay, fmtMonth, inr, shiftMonth, sum, thisMonth, toCSV, useIsDesktop, useSlow } from './utils';
import type { Ride, Slot, User } from './types';
import RideForm from './RideForm';
import Modal from './Modal';
import Account from './Account';

type Filter = 'all' | 'Morning' | 'Evening' | 'noproof';
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['Morning', 'Morning'],
  ['Evening', 'Evening'],
  ['noproof', 'No screenshot'],
];

interface RideActions {
  onEdit: (ride: Ride) => void;
  onView: (ride: Ride) => void;
}

interface DashboardProps {
  user: User;
  onUserChange: (user: User) => void;
  onLogout: () => void;
}

export default function Dashboard({ user, onUserChange, onLogout }: DashboardProps) {
  const [month, setMonth] = useState(thisMonth);
  const [filter, setFilter] = useState<Filter>('all');
  const [rides, setRides] = useState<Ride[]>([]);
  const [recent, setRecent] = useState<Ride[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Ride | null | undefined>(undefined); // undefined = closed, null = new ride
  const [viewing, setViewing] = useState<Ride | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isDesktop = useIsDesktop();
  const slow = useSlow(loading);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2200);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, rec] = await Promise.all([api<Ride[]>(`/rides?month=${month}`), api<Ride[]>('/rides?recent=60')]);
      setRides(list);
      setRecent(rec);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(
    () => rides.filter((r) => filter === 'all' || (filter === 'noproof' ? !r.hasShot : r.slot === filter)),
    [rides, filter]
  );
  const days = useMemo(() => {
    const m = new Map<string, Ride[]>();
    for (const r of shown) m.set(r.date, [...(m.get(r.date) ?? []), r]);
    return [...m];
  }, [shown]);

  function afterSave(ride: Ride | null, msg: string) {
    setEditing(undefined);
    notify(msg);
    if (ride && ride.date.slice(0, 7) !== month) setMonth(ride.date.slice(0, 7));
    else load();
  }

  function exportCsv() {
    if (!rides.length) return notify('No rides this month');
    download(`ride-expenses-${month}.csv`, toCSV(rides), 'text/csv');
  }

  const [exporting, setExporting] = useState(false);
  async function exportXlsx() {
    if (!rides.length) return notify('No rides this month');
    setExporting(true);
    try {
      const { exportExcel } = await import('./excel'); // loaded only when needed
      await exportExcel(rides, month, user.username, download);
    } catch {
      notify('Could not create the Excel file');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <header className="top">
        <div className="brand"><i />Ride Expenses</div>
        <div className="month-nav">
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
          <span>{fmtMonth(month)}</span>
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">›</button>
        </div>
      </header>

      <main>
        <section className="summary">
          <div className="big"><span className="label">Total</span><strong>{inr(sum(shown))}</strong></div>
          <div><span className="label">Rides</span><strong>{shown.length}</strong></div>
          <div><span className="label">No screenshot</span><strong>{rides.filter((r) => !r.hasShot).length}</strong></div>
        </section>

        <section className="toolbar">
          <div className="seg">
            {FILTERS.map(([key, label]) => (
              <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
            ))}
          </div>
          <div className="actions">
            <button className="btn" onClick={exportXlsx} disabled={exporting}>{exporting ? 'Exporting…' : 'Excel'}</button>
            <button className="btn" onClick={exportCsv}>CSV</button>
            <button className="btn account-btn" onClick={() => setAccountOpen(true)} title="Account">{user.username}</button>
          </div>
        </section>

        {error ? (
          <div className="empty">
            <p><b>{error}</b></p>
            <button className="btn" onClick={load}>Try again</button>
          </div>
        ) : loading && !rides.length ? (
          <div className="empty">
            <div className="spinner" />
            {slow && <p>Waking up the server… this can take up to a minute.</p>}
          </div>
        ) : !shown.length ? (
          <div className="empty">
            <p><b>{rides.length ? 'Nothing matches this filter.' : 'No rides this month.'}</b></p>
            <p>Tap <b>Add ride</b> after each auto or cab and attach the payment screenshot.</p>
          </div>
        ) : isDesktop ? (
          <RideTable rides={shown} onEdit={setEditing} onView={setViewing} />
        ) : (
          <div className="cards">
            {days.map(([date, items]) => (
              <section className="day" key={date}>
                <header><span>{fmtDay(date)}</span><span>{inr(sum(items))}</span></header>
                {items.map((r) => <RideCard key={r.id} ride={r} onEdit={setEditing} onView={setViewing} />)}
              </section>
            ))}
          </div>
        )}
      </main>

      <button className="fab" onClick={() => setEditing(null)}>+ Add ride</button>

      {editing !== undefined && (
        <RideForm
          ride={editing}
          known={[...rides, ...recent]}
          recent={recent}
          onClose={() => setEditing(undefined)}
          onSaved={afterSave}
          notify={notify}
        />
      )}
      {viewing && <Viewer ride={viewing} onClose={() => setViewing(null)} />}
      {accountOpen && (
        <Account user={user} onClose={() => setAccountOpen(false)} onUserChange={onUserChange} onLogout={onLogout} />
      )}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

const Tag = ({ slot }: { slot: Slot }) => <span className={`tag ${slot.toLowerCase()}`}>{slot}</span>;

function RideCard({ ride, onEdit, onView }: { ride: Ride } & RideActions) {
  return (
    <div className="ride">
      <button className="ride-main" onClick={() => onEdit(ride)}>
        <Tag slot={ride.slot} />
        <span className="what">
          <b>{ride.ride} · {ride.app}</b>
          {ride.note && <small>{ride.note}</small>}
        </span>
        <span className="amt">{inr(ride.amount)}</span>
      </button>
      {ride.hasShot ? (
        <button className="proof" onClick={() => onView(ride)} aria-label="View screenshot"><IconImage /></button>
      ) : (
        <button className="proof none" onClick={() => onEdit(ride)} aria-label="Add screenshot"><IconAdd /></button>
      )}
    </div>
  );
}

function RideTable({ rides, onEdit, onView }: { rides: Ride[] } & RideActions) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Date</th><th>When</th><th>Ride</th><th>App</th><th>Note</th><th className="num">Amount</th><th>Screenshot</th><th /></tr>
        </thead>
        <tbody>
          {rides.map((r) => (
            <tr key={r.id}>
              <td>{fmtDay(r.date)}</td>
              <td><Tag slot={r.slot} /></td>
              <td>{r.ride}</td>
              <td>{r.app}</td>
              <td className="note" title={r.note}>{r.note || '—'}</td>
              <td className="num">{inr(r.amount)}</td>
              <td>
                {r.hasShot
                  ? <Thumb ride={r} onClick={() => onView(r)} />
                  : <button className="link danger" onClick={() => onEdit(r)}>Add</button>}
              </td>
              <td><button className="link muted" onClick={() => onEdit(r)}>Edit</button></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={5}>Total</td><td className="num">{inr(sum(rides))}</td><td colSpan={2} /></tr>
        </tfoot>
      </table>
    </div>
  );
}

function Thumb({ ride, onClick }: { ride: Ride; onClick: () => void }) {
  return (
    <button className="thumb" onClick={onClick} aria-label="View screenshot">
      {ride.thumbUrl && <img src={ride.thumbUrl} alt="" loading="lazy" />}
    </button>
  );
}

function Viewer({ ride, onClose }: { ride: Ride; onClose: () => void }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <Modal className="viewer" onClose={onClose}>
      {(close) => (
        <>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close">✕</button>
          {!loaded && <div className="spinner light" />}
          {ride.screenshotUrl && (
            <img src={ride.screenshotUrl} alt="Payment screenshot" onLoad={() => setLoaded(true)} hidden={!loaded} />
          )}
        </>
      )}
    </Modal>
  );
}

const IconImage = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m21 16-5-5-9 9" />
  </svg>
);
const IconAdd = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <rect x="3" y="4" width="18" height="16" rx="2" strokeDasharray="3 3" /><path d="M12 9v6M9 12h6" />
  </svg>
);
