import { useEffect, useState } from 'react';
import { api, clearShots, getToken, setToken, setUnauthorizedHandler } from './api.js';
import { useSlow } from './utils.js';
import AuthPage from './AuthPage.jsx';
import Dashboard from './Dashboard.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(!!getToken());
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
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch((e) => getToken() && setError(e.message))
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
        onAuth={({ token, user }) => {
          setToken(token);
          setUser(user);
        }}
      />
    );
  }

  return <Dashboard user={user} onLogout={logout} />;
}
