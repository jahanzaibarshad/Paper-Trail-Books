import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api.js';
import { readToken, saveToken, removeToken, SESSION_KEY } from './session.js';
import { Icon, Modal, Notice } from './ui.jsx';
import Inventory from './Inventory.jsx';
import Sales from './Sales.jsx';
const Analytics = lazy(() => import('./Analytics.jsx'));
function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Icon name="books" size={27} />
      </span>
      <div>
        Paper Trail<span>BOOKS & BEYOND</span>
      </div>
    </div>
  );
}
function AuthScreen({ onDone, message }) {
  const [mode, setMode] = useState('login'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [show, setShow] = useState(false);
  const active = useRef(false),
    request = useRef(null),
    lock = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      request.current?.abort();
    };
  }, []);
  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget),
      password = form.get('password');
    if (password.length < 10 || new TextEncoder().encode(password).length > 72) {
      setError('Use at least 10 characters and at most 72 UTF-8 bytes.');
      setBusy(false);
      lock.current = false;
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    try {
      const data = await api('/auth/' + mode, {
        method: 'POST',
        signal: controller.signal,
        body: {
          email: form.get('email'),
          password,
          ...(mode === 'register' ? { name: form.get('name') } : {}),
        },
      });
      if (active.current) {
        saveToken(data.token);
        onDone(data);
      }
    } catch (failure) {
      if (active.current && failure.name !== 'AbortError') setError(failure.message);
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <section className="auth-story">
        <Brand />
        <div>
          <span className="eyebrow light">A LITTLE ORDER. MORE POSSIBILITY.</span>
          <h1>
            Good books.
            <br />
            Better business.
          </h1>
          <p>
            A considered space for every title, every sale, and the stories your numbers tell.
          </p>
          <div className="book-art" aria-hidden="true">
            <div className="art-book a">
              The art
              <br />
              of
              <br />
              <em>noticing.</em>
            </div>
            <div className="art-book b">
              A world
              <br />
              between
              <br />
              <em>pages</em>
            </div>
            <div className="art-book c">
              Small
              <br />
              things.
              <br />
              <em>Big ideas.</em>
            </div>
          </div>
        </div>
        <small>Paper Trail Books · Your bookstore, thoughtfully organized.</small>
      </section>
      <section className="auth-panel">
        <span className="eyebrow">YOUR BOOKSTORE WORKSPACE</span>
        <h2>{mode === 'register' ? 'Start your next chapter.' : 'Welcome back.'}</h2>
        <p>
          {mode === 'register'
            ? 'Create a staff account to work with your bookstore.'
            : 'Sign in to keep your shelves and sales in sync.'}
        </p>
        <Notice error={error || message} />
        <form onSubmit={submit} key={mode}>
          {mode === 'register' && (
            <label>
              Full name
              <input name="name" autoComplete="name" required minLength={2} maxLength={80} />
            </label>
          )}
          <label>
            Email address
            <input name="email" type="email" autoComplete="email" required maxLength={254} />
          </label>
          <div className="password-group">
            <label htmlFor="password">Password</label>
            <div className="password-field">
              <input
                id="password"
                name="password"
                type={show ? 'text' : 'password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
                minLength={10}
                maxLength={72}
              />
              <button
                type="button"
                className="text-button"
                aria-pressed={show}
                onClick={() => setShow((v) => !v)}
              >
                {show ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <small>At least 10 characters; maximum 72 UTF-8 bytes.</small>
          <button disabled={busy} className="primary auth-submit">
            {busy ? 'Please wait…' : mode === 'register' ? 'Create staff account' : 'Sign in'}
          </button>
        </form>
        <p className="auth-switch">
          {mode === 'register' ? 'Already part of the team?' : 'New to this workspace?'}{' '}
          <button
            className="text-button"
            disabled={busy}
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError('');
            }}
          >
            {mode === 'register' ? 'Sign in' : 'Create an account'}
          </button>
        </p>
        <div className="auth-note">
          <Icon name="books" />
          <p>
            Sample-data workspace. Admin access is provisioned privately; public signup always
            creates staff.
          </p>
        </div>
      </section>
    </div>
  );
}
export default function App() {
  const [token, setToken] = useState(readToken),
    [user, setUser] = useState(null),
    [checking, setChecking] = useState(Boolean(token)),
    [sessionError, setSessionError] = useState(''),
    [message, setMessage] = useState(''),
    [retry, setRetry] = useState(0),
    [revision, setRevision] = useState(0),
    [menu, setMenu] = useState(false),
    [guide, setGuide] = useState(false);
  const location = useLocation();
  const signOut = useCallback(() => {
    removeToken();
    setToken('');
    setUser(null);
    setSessionError('');
    setMenu(false);
  }, []);
  const expired = useCallback(() => {
    signOut();
    setMessage('Your session ended. Please sign in again.');
  }, [signOut]);
  useEffect(() => {
    if (!token) {
      setChecking(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setChecking(true);
    setSessionError('');
    api('/auth/me', { token, signal: controller.signal })
      .then((data) => {
        if (active) setUser(data.user);
      })
      .catch((error) => {
        if (!active || error.name === 'AbortError') return;
        if (error.status === 401) expired();
        else setSessionError(error.message);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [token, retry, expired]);
  useEffect(() => {
    const storage = (event) => {
      if (event.key === SESSION_KEY) {
        setToken(event.newValue || '');
        setUser(null);
        setChecking(Boolean(event.newValue));
        setSessionError('');
      }
    };
    window.addEventListener('storage', storage);
    return () => window.removeEventListener('storage', storage);
  }, []);
  useEffect(() => {
    setMenu(false);
    document.title =
      (location.pathname.includes('analytics')
        ? 'Analytics'
        : location.pathname.includes('sales')
          ? 'Sales'
          : 'Inventory') + ' | Paper Trail Books';
  }, [location.pathname]);
  useEffect(() => {
    if (!menu) return;
    const key = (event) => {
      if (event.key === 'Escape') {
        setMenu(false);
        document.querySelector('.menu-toggle')?.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [menu]);
  if (checking)
    return (
      <div className="session-screen">
        <Brand />
        <p role="status">Opening your workspace…</p>
      </div>
    );
  if (sessionError)
    return (
      <div className="session-screen">
        <Brand />
        <h1>Your workspace is waiting.</h1>
        <Notice error={sessionError} />
        <button onClick={() => setRetry((v) => v + 1)}>Retry connection</button>
        <button className="text-button" onClick={signOut}>
          Return to sign in
        </button>
      </div>
    );
  if (!user)
    return (
      <AuthScreen
        message={message}
        onDone={(data) => {
          setMessage('');
          setUser(data.user);
          setToken(data.token);
        }}
      />
    );
  const page = location.pathname.includes('analytics')
    ? 'Analytics'
    : location.pathname.includes('sales')
      ? 'Sales'
      : 'Inventory';
  const props = {
    token,
    user,
    onExpired: expired,
    revision,
    onChanged: () => setRevision((v) => v + 1),
  };
  return (
    <div className="workspace">
      <a className="skip-link" href="#main">
        Skip to workspace
      </a>
      {menu && (
        <button
          className="nav-scrim"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={'sidebar' + (menu ? ' open' : '')}>
        <Brand />
        <p className="nav-label">YOUR WORKSPACE</p>
        <nav aria-label="Main navigation">
          <NavLink to="/inventory">
            <Icon name="inventory" />
            Inventory
          </NavLink>
          <NavLink to="/sales">
            <Icon name="sales" />
            Sales
          </NavLink>
          <NavLink to="/analytics">
            <Icon name="chart" />
            Analytics
          </NavLink>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <Icon name="help" />
            <strong>A little guidance?</strong>
            <p>Your daily workflow, made simple.</p>
            <button onClick={() => setGuide(true)}>Workspace guide</button>
          </div>
          <div className="sidebar-user">
            <span className="avatar">{user.name[0]?.toUpperCase()}</span>
            <div>
              <strong>{user.name}</strong>
              <small>{user.role === 'admin' ? 'Administrator' : 'Staff member'}</small>
            </div>
            <button
              className="icon-button"
              aria-label="Sign out"
              title="Sign out"
              onClick={signOut}
            >
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button menu-toggle"
              aria-label="Open navigation"
              aria-expanded={menu}
              onClick={() => setMenu((v) => !v)}
            >
              <Icon name="menu" />
            </button>
            <span>
              Workspace <span className="slash">/</span> <strong>{page}</strong>
            </span>
          </div>
          <div className="topbar-meta">
            <span className="workspace-badge">Paper Trail Books</span>
            <span className="role-badge">{user.role === 'admin' ? 'Admin' : 'Staff'}</span>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          <Routes>
            <Route path="/inventory" element={<Inventory {...props} />} />
            <Route path="/sales" element={<Sales {...props} />} />
            <Route
              path="/analytics"
              element={
                <Suspense
                  fallback={
                    <p className="page" role="status">
                      Opening analytics…
                    </p>
                  }
                >
                  <Analytics {...props} />
                </Suspense>
              }
            />
            <Route path="/" element={<Navigate to="/inventory" replace />} />
            <Route path="/login" element={<Navigate to="/inventory" replace />} />
            <Route
              path="*"
              element={
                <section className="page">
                  <h1>This page is off the shelf.</h1>
                  <p>Choose Inventory, Sales or Analytics from the navigation.</p>
                  <NavLink to="/inventory">Return to inventory</NavLink>
                </section>
              }
            />
          </Routes>
        </main>
        <footer className="workspace-footer">
          <span>Paper Trail Books</span>
          <span>Made for the small details that keep your bookstore moving.</span>
        </footer>
      </div>
      {guide && (
        <Modal title="A smoother day at the bookstore" onClose={() => setGuide(false)}>
          <div className="guide">
            <h3>Keep your shelves up to date</h3>
            <p>
              Search by title, author or ISBN. Administrators add and edit books; low stock
              means 1–5 copies. Archiving hides a title from new sales, preserving its history.
            </p>
            <h3>Record a sale</h3>
            <p>
              Select a book, quantity and the UTC sale date. Stock and the sale are saved
              together. Retry an uncertain submission without changing its details; the same
              request will not be recorded twice.
            </p>
            <h3>Read the story in your numbers</h3>
            <p>
              Analytics shows monthly revenue, units and top titles. Filters use inclusive UTC
              dates, with up to 36 calendar months. Currency is PKR.
            </p>
            <h3>Protect your workspace</h3>
            <p>
              Use generated sample data. Sign out on shared devices. Staff cannot change book
              prices or stock directly; administrator access is provisioned privately.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
