import { useEffect, useState } from 'react';
import { api, clearShots, getToken, setToken, setUnauthorizedHandler } from './api';
import { useSlow } from './utils';
import type { AuthResponse, User } from './types';
import AuthPage from './AuthPage';
import Dashboard from './Dashboard';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(() => !!getToken());
  const [error, setError] = useState('');
  const slow = useSlow(checking);

  const logout = () => {
    setToken(null);
    clearShots();
    setUser(null);
  };

  const checkSession = () => {
    setError('');
    setChecking(true);
    api<{ user: User }>('/auth/me')
      .then((d) => setUser(d.user))
      .catch((e: Error) => {
        if (getToken()) setError(e.message);
      })
      .finally(() => setChecking(false));
  };

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (getToken()) checkSession();
  }, []);

  if (checking || error) {
    return (
      <div className="center-screen">
        {error ? (
          <>
            <p>{error}</p>
            <button className="btn primary" onClick={checkSession}>Try again</button>
          </>
        ) : (
          <>
            <div className="spinner" />
            <p className="muted">{slow ? 'Waking up the server… this can take up to a minute.' : 'Loading…'}</p>
          </>
        )}
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        onAuth={({ token, user }: AuthResponse) => {
          setToken(token);
          setUser(user);
        }}
      />
    );
  }

  return <Dashboard user={user} onLogout={logout} />;
}
