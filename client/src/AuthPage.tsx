import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from './api';
import { useSlow } from './utils';
import type { AuthResponse } from './types';

type Mode = 'login' | 'signup';
interface AuthForm {
  username: string;
  password: string;
}

export default function AuthPage({ onAuth }: { onAuth: (res: AuthResponse) => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [form, setForm] = useState<AuthForm>({ username: '', password: '' });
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
      const body = { username: form.username.trim(), password: form.password };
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
          <label className="field"><span>Username</span>
            <input value={form.username} onChange={set('username')} required minLength={3} maxLength={30}
              pattern="[A-Za-z0-9._\-]+" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
          {isSignup && <p className="muted small hint">3–30 characters: letters, numbers, . _ or -</p>}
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
