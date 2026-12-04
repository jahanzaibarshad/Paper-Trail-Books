import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from './api.js';
import {
  Cover,
  Icon,
  Metrics,
  Notice,
  Pagination,
  dateLabel,
  initialRange,
  money,
  today,
  useDebounce,
  useResource,
} from './ui.jsx';
export default function Sales({ token, onExpired, revision, onChanged }) {
  const [params] = useSearchParams(),
    [search, setSearch] = useState(''),
    [selected, setSelected] = useState(null),
    [bookId, setBookId] = useState(params.get('book') || ''),
    [quantity, setQuantity] = useState(1),
    [date, setDate] = useState(today),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [receipt, setReceipt] = useState(null),
    [page, setPage] = useState(1),
    [range, setRange] = useState(initialRange),
    [draftRange, setDraftRange] = useState(initialRange),
    [rangeError, setRangeError] = useState(''),
    [selectionRound, setSelectionRound] = useState(0);
  const active = useRef(false),
    request = useRef(null),
    attempt = useRef(null),
    lock = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      request.current?.abort();
    };
  }, []);
  const q = useDebounce(search),
    books = useResource(
      '/books?limit=20' + (q ? '&search=' + encodeURIComponent(q) : ''),
      token,
      onExpired,
      revision,
    ),
    ledger = useResource(
      '/sales?' + new URLSearchParams({ ...range, page: String(page), limit: '20' }),
      token,
      onExpired,
      revision,
    );
  useEffect(() => {
    if (!bookId) {
      setSelected(null);
      return;
    }
    let current = true;
    const controller = new AbortController();
    api('/books/' + bookId, { token, signal: controller.signal })
      .then((data) => {
        if (current) setSelected(data.book);
      })
      .catch((failure) => {
        if (current && failure.name !== 'AbortError') {
          if (failure.status === 401) onExpired();
          else {
            setError(failure.message);
            setSelected(null);
          }
        }
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [bookId, token, revision, onExpired, selectionRound]);
  useEffect(() => {
    if (ledger.data && !ledger.loading && page > ledger.data.pagination.pages)
      setPage(ledger.data.pagination.pages);
  }, [ledger.data, ledger.loading, page]);
  async function record(event) {
    event.preventDefault();
    if (lock.current || !selected) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setReceipt(null);
    const detail = { bookId, quantity: Number(quantity), date };
    const fingerprint = JSON.stringify(detail);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, body: { ...detail, clientSaleId: crypto.randomUUID() } };
    const controller = new AbortController();
    request.current = controller;
    try {
      const data = await api('/sales', {
        token,
        method: 'POST',
        body: attempt.current.body,
        signal: controller.signal,
      });
      if (active.current) {
        setReceipt(data.sale);
        attempt.current = null;
        setQuantity(1);
        onChanged();
      }
    } catch (failure) {
      if (active.current && failure.name !== 'AbortError') {
        if (failure.status === 401) onExpired();
        else {
          setError(failure.message);
          if (failure.status === 409) setSelectionRound((value) => value + 1);
        }
      }
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }
  function filter(event) {
    event.preventDefault();
    if (draftRange.start > draftRange.end) {
      setRangeError('Start date must be on or before end date.');
      return;
    }
    setRangeError('');
    setRange(draftRange);
    setPage(1);
  }
  const summary = ledger.data?.analytics.summary,
    availableBooks = books.data?.books || [],
    options =
      selected && !availableBooks.some((b) => b._id === selected._id)
        ? [selected, ...availableBooks]
        : availableBooks;
  return (
    <section className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">EVERY SALE TELLS A STORY</span>
          <h1>From your shelves, to theirs.</h1>
          <p>Record a sale. Keep stock accurate. Make room for the next great read.</p>
        </div>
      </div>
      <Metrics
        items={[
          {
            label: 'Sales revenue',
            value: summary ? money(summary.revenueCents) : null,
            note: 'Selected ledger date range',
          },
          { label: 'Books sold', value: summary?.units, note: 'Copies, not distinct titles' },
          { label: 'Transactions', value: summary?.transactions, note: 'Saved sales entries' },
          {
            label: 'Average sale',
            value: summary ? money(summary.averageSaleCents) : null,
            note: 'Revenue per transaction',
          },
        ]}
      />
      <div className="sales-layout">
        <section className="panel sale-entry">
          <div className="panel-title">
            <div>
              <h2>Record a sale</h2>
              <p>A new chapter for a book on your shelf.</p>
            </div>
            <span className="section-icon">
              <Icon name="sales" />
            </span>
          </div>
          <Notice error={error} />
          <Notice error={books.error} retry={books.retry} />
          {receipt && (
            <div className="receipt success" role="status">
              <strong>Sale recorded</strong>
              <p>
                {receipt.quantity} × {receipt.title}
              </p>
              <p>
                {money(receipt.totalCents)} · {dateLabel(receipt.soldOn)}
              </p>
              <small>Saved to the ledger; inventory stock updated.</small>
            </div>
          )}
          <form onSubmit={record}>
            <fieldset disabled={busy}>
              <label>
                Find a book
                <input
                  type="search"
                  value={search}
                  maxLength={100}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by title, author or ISBN"
                />
              </label>
              <label>
                Book
                <select
                  required
                  value={bookId}
                  onChange={(e) => {
                    setBookId(e.target.value);
                    setSelected(null);
                    setQuantity(1);
                    setError('');
                    setReceipt(null);
                  }}
                  aria-busy={books.loading}
                >
                  <option value="">
                    {books.loading ? 'Finding books…' : 'Choose a title'}
                  </option>
                  {options.map((book) => (
                    <option
                      key={book._id}
                      value={book._id}
                      disabled={book.archived || book.stock === 0}
                    >
                      {book.title} · {book.stock} in stock
                    </option>
                  ))}
                </select>
              </label>
              {selected && (
                <div className="selected-book">
                  <Cover book={selected} />
                  <div>
                    <strong>{selected.title}</strong>
                    <small>{selected.author}</small>
                    <span>
                      {money(selected.priceCents)} per copy · {selected.stock} available
                    </span>
                  </div>
                </div>
              )}
              <div className="field-row">
                <label>
                  Quantity
                  <input
                    type="number"
                    min={1}
                    max={Math.min(selected?.stock || 1, 10000)}
                    step={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Sale date (UTC)
                  <input
                    type="date"
                    value={date}
                    min="2000-01-01"
                    max={today()}
                    required
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              <div className="sale-total">
                <span>Sale total</span>
                <strong>{money((selected?.priceCents || 0) * Number(quantity || 0))}</strong>
              </div>
              <p className="field-help">
                Stock is checked again when saving. Prices are calculated by the server; no
                online payment is collected.
              </p>
              <button
                className="full-width"
                disabled={
                  busy ||
                  !selected ||
                  selected.archived ||
                  selected.stock < Number(quantity) ||
                  Number(quantity) < 1 ||
                  !Number.isInteger(Number(quantity))
                }
              >
                {busy ? 'Recording sale…' : 'Record sale'}
              </button>
            </fieldset>
          </form>
        </section>
        <section className="panel ledger">
          <div className="panel-title">
            <div>
              <h2>The sales ledger</h2>
              <p>Every entry, neatly accounted for.</p>
            </div>
            <button
              className="icon-button"
              aria-label="Refresh sales"
              disabled={ledger.loading}
              onClick={ledger.retry}
            >
              <Icon name="refresh" />
            </button>
          </div>
          <form className="date-filters compact" onSubmit={filter}>
            <label>
              From
              <input
                type="date"
                min="2000-01-01"
                max={today()}
                required
                value={draftRange.start}
                onChange={(e) => setDraftRange({ ...draftRange, start: e.target.value })}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                min="2000-01-01"
                max={today()}
                required
                value={draftRange.end}
                onChange={(e) => setDraftRange({ ...draftRange, end: e.target.value })}
              />
            </label>
            <button className="secondary" disabled={ledger.loading}>
              Apply dates
            </button>
          </form>
          <Notice error={rangeError} />
          <Notice error={ledger.error} retry={ledger.retry} />
          <div className="table-scroll" tabIndex={0} aria-label="Sales ledger table">
            <table>
              <thead>
                <tr>
                  <th>Title / date</th>
                  <th>Qty</th>
                  <th>Unit price</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {ledger.loading ? (
                  <tr>
                    <td colSpan={4}>
                      <div className="table-loading" role="status">
                        Opening the ledger…
                      </div>
                    </td>
                  </tr>
                ) : (
                  !ledger.error &&
                  ledger.data?.sales.map((sale) => (
                    <tr key={sale._id}>
                      <td>
                        <strong>{sale.title}</strong>
                        <small>{dateLabel(sale.soldOn)}</small>
                      </td>
                      <td>{sale.quantity}</td>
                      <td>{money(sale.unitPriceCents)}</td>
                      <td className="price-cell">{money(sale.totalCents)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {!ledger.loading && !ledger.error && !ledger.data?.sales.length && (
            <div className="empty">
              <Icon name="sales" size={34} />
              <h3>A fresh page in your ledger.</h3>
              <p>No sales in this date range. Record a sale or choose different dates.</p>
            </div>
          )}
          <Pagination
            pagination={ledger.data?.pagination}
            onPage={setPage}
            disabled={ledger.loading}
          />
        </section>
      </div>
    </section>
  );
}
