import { useState } from 'react';
import { api } from './api.js';
import { useSlow } from './utils.js';

export default function AuthPage({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const slow = useSlow(busy);
  const isSignup = mode === 'signup';

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = isSignup ? form : { email: form.email, password: form.password };
      onAuth(await api(isSignup ? '/auth/register' : '/auth/login', { method: 'POST', body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand"><i />Ride Expenses</div>
        <p className="muted">Log every auto and cab ride with its payment screenshot.</p>

        <div className="seg auth-tabs">
          <button type="button" aria-pressed={!isSignup} onClick={() => { setMode('login'); setError(''); }}>Log in</button>
          <button type="button" aria-pressed={isSignup} onClick={() => { setMode('signup'); setError(''); }}>Sign up</button>
        </div>

        <form onSubmit={submit}>
          {isSignup && (
            <label className="field"><span>Name</span>
              <input value={form.name} onChange={set('name')} autoComplete="name" />
            </label>
          )}
          <label className="field"><span>Email</span>
            <input type="email" value={form.email} onChange={set('email')} autoComplete="email" required />
          </label>
          <label className="field"><span>Password</span>
            <input type="password" value={form.password} onChange={set('password')} minLength={6} required
              autoComplete={isSignup ? 'new-password' : 'current-password'} />
          </label>
          {error && <p className="error">{error}</p>}
          {slow && <p className="muted small">Waking up the server… this can take up to a minute the first time.</p>}
          <button className="btn primary block" disabled={busy}>
            {busy ? 'Please wait…' : isSignup ? 'Create account' : 'Log in'}
          </button>
        </form>
      </div>
    </div>
  );
}
