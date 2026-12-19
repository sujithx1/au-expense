import { useState, type FormEvent } from 'react';
import { api } from './api';
import type { User } from './types';
import Modal from './Modal';

// Email + verification is planned but not built yet. Flip this on once the backend supports it.
const SHOW_EMAIL = false;

interface AccountProps {
  user: User;
  onClose: () => void;
  onUserChange: (user: User) => void;
  onLogout: () => void;
}

export default function Account({ user, onClose, onUserChange, onLogout }: AccountProps) {
  return (
    <Modal className="sheet" onClose={onClose}>
      {(close) => (
        <>
          <div className="sheet-head">
            <h2>Account</h2>
            <button type="button" className="icon-btn" onClick={close} aria-label="Close">✕</button>
          </div>
          <div className="sheet-body">
            <p className="muted account-who">Logged in as <b>{user.username}</b></p>
            <UsernameForm user={user} onUserChange={onUserChange} />
            <PasswordForm />
            {SHOW_EMAIL && <EmailSection />}
          </div>
          <div className="sheet-foot">
            <button type="button" className="btn danger" onClick={onLogout}>Log out</button>
          </div>
        </>
      )}
    </Modal>
  );
}

function UsernameForm({ user, onUserChange }: Pick<AccountProps, 'user' | 'onUserChange'>) {
  const [username, setUsername] = useState(user.username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const unchanged = username.trim().toLowerCase() === user.username;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setDone('');
    setBusy(true);
    try {
      const res = await api<{ user: User }>('/auth/username', {
        method: 'PUT',
        body: { username: username.trim(), currentPassword },
      });
      onUserChange(res.user);
      setUsername(res.user.username);
      setCurrentPassword('');
      setDone(`Username changed to ${res.user.username}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="account-section" onSubmit={submit}>
      <h3>Change username</h3>
      <label className="field"><span>New username</span>
        <input value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={30}
          pattern="[A-Za-z0-9._\-]+" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </label>
      <label className="field"><span>Current password</span>
        <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required
          autoComplete="current-password" />
      </label>
      {error && <p className="error">{error}</p>}
      {done && <p className="success">{done}</p>}
      <button className="btn primary" disabled={busy || unchanged}>{busy ? 'Saving…' : 'Save username'}</button>
    </form>
  );
}

function PasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setDone('');
    if (form.newPassword !== form.confirm) return setError('New passwords do not match');
    setBusy(true);
    try {
      await api('/auth/password', {
        method: 'PUT',
        body: { currentPassword: form.currentPassword, newPassword: form.newPassword },
      });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setDone('Password changed');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="account-section" onSubmit={submit}>
      <h3>Change password</h3>
      <label className="field"><span>Current password</span>
        <input type="password" value={form.currentPassword} onChange={set('currentPassword')} required autoComplete="current-password" />
      </label>
      <label className="field"><span>New password</span>
        <input type="password" value={form.newPassword} onChange={set('newPassword')} required minLength={6} autoComplete="new-password" />
      </label>
      <label className="field"><span>Confirm new password</span>
        <input type="password" value={form.confirm} onChange={set('confirm')} required minLength={6} autoComplete="new-password" />
      </label>
      {error && <p className="error">{error}</p>}
      {done && <p className="success">{done}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
    </form>
  );
}

// Placeholder for the future email + verification feature (hidden while SHOW_EMAIL is false)
function EmailSection() {
  return (
    <div className="account-section">
      <h3>Email</h3>
      <p className="muted small">Add an email to recover your account if you forget your password. Coming soon.</p>
      <label className="field"><span>Email</span>
        <input type="email" disabled placeholder="you@example.com" />
      </label>
      <button className="btn" disabled>Send verification link</button>
    </div>
  );
}
