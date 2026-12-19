import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from './api';
import { useSlow } from './utils';
import type { AuthResponse } from './types';

type Mode = 'login' | 'signup';
interface AuthForm {
  name: string;
  email: string;
  password: string;
}

export default function AuthPage({ onAuth }: { onAuth: (res: AuthResponse) => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [form, setForm] = useState<AuthForm>({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const slow = useSlow(busy);
  const isSignup = mode === 'signup';

  const set = (k: keyof AuthForm) => (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const switchTo = (m: Mode) => {
    setMode(m);
    setError('');
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = isSignup ? form : { email: form.email, password: form.password };
      onAuth(await api<AuthResponse>(isSignup ? '/auth/register' : '/auth/login', { method: 'POST', body }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand"><i />Ride Expenses</div>
        <p className="muted">Log every auto and cab ride with its payment screenshot.</p>

        <div className="seg auth-tabs">
          <button type="button" aria-pressed={!isSignup} onClick={() => switchTo('login')}>Log in</button>
          <button type="button" aria-pressed={isSignup} onClick={() => switchTo('signup')}>Sign up</button>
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
