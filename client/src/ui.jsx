import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
export const today = () => new Date().toISOString().slice(0, 10);
export const initialRange = () => {
  const now = new Date();
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1))
      .toISOString()
      .slice(0, 10),
    end: today(),
  };
};
export const money = (cents) =>
  new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 2,
  }).format((cents || 0) / 100);
export const dateLabel = (value) =>
  new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
export const monthLabel = (value) =>
  new Date(value + '-01T00:00:00Z').toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
export function Icon({ name, size = 20 }) {
  const paths = {
    books: 'M4 4h5v16H4zM10 4h5v16h-5zM16 5l4-1 3 15-4 1z',
    inventory: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    sales: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
    chart: 'M4 20V11h4v9M10 20V4h4v16M16 20v-7h4v7',
    search: 'M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
    plus: 'M12 5v14M5 12h14',
    edit: 'M15 4l5 5M4 20l5-1L21 7l-5-5L4 14z',
    archive: 'M3 5h18v4H3zM5 9v12h14V9M9 13h6',
    logout: 'M9 4H4v16h5M13 8l4 4-4 4M8 12h13',
    close: 'M6 6l12 12M18 6L6 18',
    menu: 'M4 6h16M4 12h16M4 18h16',
    refresh: 'M20 8a8 8 0 1 0 0 8M20 3v5h-5',
    check: 'M5 12l4 4L20 5',
    help: 'M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 18h.01',
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.books} />
    </svg>
  );
}
export function useResource(path, token, onExpired, revision = 0) {
  const [data, setData] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [round, setRound] = useState(0);
  const expire = useRef(onExpired);
  useEffect(() => {
    expire.current = onExpired;
  }, [onExpired]);
  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api(path, { token, signal: controller.signal })
      .then((value) => {
        if (current) setData(value);
      })
      .catch((failure) => {
        if (current && failure.name !== 'AbortError') {
          if (failure.status === 401) expire.current();
          else setError(failure.message);
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [path, token, revision, round]);
  return { data, loading, error, retry: () => setRound((v) => v + 1) };
}
export function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
export function Notice({ error, retry }) {
  return error ? (
    <div className="error" role="alert">
      <p>{error}</p>
      {retry && (
        <button className="text-button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  ) : null;
}
export function Metrics({ items }) {
  return (
    <div className="metrics">
      {items.map((item) => (
        <div className="metric" key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value ?? '—'}</strong>
          <small>{item.note}</small>
        </div>
      ))}
    </div>
  );
}
export function Pagination({ pagination, onPage, disabled }) {
  if (!pagination) return null;
  return (
    <nav className="pagination" aria-label="Result pages">
      <span>
        {pagination.total} result{pagination.total === 1 ? '' : 's'} · Page {pagination.page} of{' '}
        {pagination.pages}
      </span>
      <div>
        <button
          className="secondary"
          disabled={disabled || pagination.page <= 1}
          onClick={() => onPage(pagination.page - 1)}
        >
          Previous
        </button>
        <button
          className="secondary"
          disabled={disabled || pagination.page >= pagination.pages}
          onClick={() => onPage(pagination.page + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
export function Cover({ book, large = false }) {
  const colors = ['#e7c0a7', '#c6d6c8', '#c5d5e7', '#e2cfaa', '#d6c7df', '#d3d59d'];
  let n = 0;
  for (const ch of book.title) n += ch.charCodeAt(0);
  return (
    <div
      className={'book-cover' + (large ? ' large' : '')}
      style={{ '--cover': colors[n % colors.length] }}
      aria-hidden="true"
    >
      <span>{book.title.split(' ').slice(0, 3).join(' ')}</span>
      <i>{book.author.split(' ').at(-1)}</i>
    </div>
  );
}
export function Modal({ title, children, onClose, disabled = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.showModal();
    return () => {
      ref.current?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      className="modal"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!disabled) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !disabled) onClose();
      }}
    >
      <div className="modal-heading">
        <h2>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          disabled={disabled}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
