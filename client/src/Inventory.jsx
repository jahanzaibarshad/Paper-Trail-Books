import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';
import {
  Cover,
  Icon,
  Metrics,
  Modal,
  Notice,
  Pagination,
  money,
  useDebounce,
  useResource,
} from './ui.jsx';
function BookEditor({ book, token, onExpired, onClose, onSaved }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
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
  async function save(event) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget),
      body = {
        title: form.get('title'),
        author: form.get('author'),
        isbn: form.get('isbn'),
        category: form.get('category'),
        price: Number(form.get('price')),
        stock: Number(form.get('stock')),
        ...(book ? { revision: book.revision } : {}),
      };
    const controller = new AbortController();
    request.current = controller;
    try {
      await api('/books' + (book ? '/' + book._id : ''), {
        token,
        method: book ? 'PATCH' : 'POST',
        body,
        signal: controller.signal,
      });
      if (active.current) onSaved(book ? 'Book updated.' : 'A new title is on your shelves.');
    } catch (failure) {
      if (active.current && failure.name !== 'AbortError') {
        if (failure.status === 401) onExpired();
        else setError(failure.message);
      }
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }
  return (
    <Modal title={book ? 'Edit book' : 'Add a new title'} onClose={onClose} disabled={busy}>
      <p className="modal-description">
        {book
          ? 'Update this title’s details. A sale or another edit may require a refresh.'
          : 'A few details now, a well-organized shelf later.'}
      </p>
      <Notice error={error} />
      <form className="book-form" onSubmit={save}>
        <label>
          Title
          <input name="title" defaultValue={book?.title} autoFocus required maxLength={180} />
        </label>
        <label>
          Author
          <input name="author" defaultValue={book?.author} required maxLength={120} />
        </label>
        <label>
          ISBN
          <input
            name="isbn"
            defaultValue={book?.isbn}
            required
            maxLength={20}
            placeholder="ISBN-10 or ISBN-13"
          />
        </label>
        <label>
          Category
          <input
            name="category"
            defaultValue={book?.category || 'Fiction'}
            required
            maxLength={60}
            list="book-categories"
          />
          <datalist id="book-categories">
            {['Fiction', 'Classics', 'Fantasy', 'Personal growth', 'Nonfiction'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </datalist>
        </label>
        <div className="field-row">
          <label>
            Price (PKR)
            <input
              name="price"
              type="number"
              min={0}
              max={1000000}
              step="0.01"
              defaultValue={book?.price ?? ''}
              required
            />
          </label>
          <label>
            Copies in stock
            <input
              name="stock"
              type="number"
              min={0}
              max={1000000}
              step="1"
              defaultValue={book?.stock ?? 0}
              required
            />
          </label>
        </div>
        <div className="modal-actions">
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button disabled={busy}>
            {busy ? 'Saving…' : book ? 'Save changes' : 'Add book'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export default function Inventory({ token, user, onExpired, revision, onChanged }) {
  const [search, setSearch] = useState(''),
    [category, setCategory] = useState(''),
    [status, setStatus] = useState('active'),
    [page, setPage] = useState(1),
    [editing, setEditing] = useState(null),
    [confirm, setConfirm] = useState(null),
    [busy, setBusy] = useState(false),
    [actionError, setActionError] = useState(''),
    [notice, setNotice] = useState('');
  const q = useDebounce(search);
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
  useEffect(() => setPage(1), [q, category, status]);
  const params = new URLSearchParams({
    page: String(page),
    limit: '20',
    status,
    ...(q ? { search: q } : {}),
    ...(category ? { category } : {}),
  });
  const resource = useResource('/books?' + params, token, onExpired, revision);
  const { data, loading, error } = resource;
  useEffect(() => {
    if (data && !loading && page > data.pagination.pages) setPage(data.pagination.pages);
  }, [data, loading, page]);
  async function changeArchive() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setActionError('');
    const controller = new AbortController();
    request.current = controller;
    try {
      await api('/books/' + confirm._id + (confirm.archived ? '/restore' : ''), {
        token,
        method: confirm.archived ? 'PATCH' : 'DELETE',
        body: { revision: confirm.revision },
        signal: controller.signal,
      });
      if (active.current) {
        setNotice(
          confirm.archived
            ? 'Book restored to inventory.'
            : 'Book archived. Its sales history is preserved.',
        );
        setConfirm(null);
        onChanged();
      }
    } catch (failure) {
      if (active.current && failure.name !== 'AbortError') {
        if (failure.status === 401) onExpired();
        else setActionError(failure.message);
      }
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }
  const stats = data?.summary;
  return (
    <section className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">A PLACE FOR EVERY TITLE</span>
          <h1>Your shelves, in focus.</h1>
          <p>Keep the books you love and the details that matter, together.</p>
        </div>
        {user.role === 'admin' && (
          <button onClick={() => setEditing({})}>
            <Icon name="plus" />
            Add book
          </button>
        )}
      </div>
      <Metrics
        items={[
          { label: 'Titles on your shelves', value: stats?.titles, note: 'Active catalogue' },
          {
            label: 'Copies in stock',
            value: stats?.units?.toLocaleString(),
            note: 'Ready for their next reader',
          },
          {
            label: 'Inventory value',
            value: stats ? money(stats.valueCents) : null,
            note: 'At current selling prices',
          },
          {
            label: 'Needs attention',
            value: stats ? stats.low + stats.out : null,
            note: 'Low stock or out of stock',
          },
        ]}
      />
      {notice && (
        <p className="success" role="status">
          <Icon name="check" />
          {notice}
        </p>
      )}
      <section className="panel inventory-panel">
        <div className="panel-title">
          <div>
            <h2>The collection</h2>
            <p>Browse, find and care for every book.</p>
          </div>
          <button
            className="icon-button"
            aria-label="Refresh inventory"
            disabled={loading}
            onClick={resource.retry}
          >
            <Icon name="refresh" />
          </button>
        </div>
        <div className="inventory-tools">
          <div className="search-box">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Search books"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              maxLength={100}
              placeholder="Search title, author or ISBN…"
            />
          </div>
          <select
            aria-label="Filter category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {data?.categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="inventory-tabs" role="group" aria-label="Inventory filters">
          {[
            ['active', 'All titles'],
            ['low', 'Low stock'],
            ['out', 'Out of stock'],
            ...(user.role === 'admin' ? [['archived', 'Archived']] : []),
          ].map(([value, label]) => (
            <button
              className={status === value ? 'selected' : ''}
              aria-pressed={status === value}
              key={value}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <Notice error={error} retry={resource.retry} />
        <div className="table-scroll" tabIndex={0} aria-label="Book inventory table">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Author</th>
                <th>ISBN</th>
                <th>Stock</th>
                <th>Price</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6}>
                    <div className="table-loading" role="status">
                      Finding your books…
                    </div>
                  </td>
                </tr>
              ) : (
                !error &&
                data?.books.map((book) => (
                  <tr key={book._id}>
                    <td>
                      <div className="title-cell">
                        <Cover book={book} />
                        <div>
                          <strong>{book.title}</strong>
                          <small>{book.category}</small>
                        </div>
                      </div>
                    </td>
                    <td>{book.author}</td>
                    <td className="isbn">{book.isbn}</td>
                    <td>
                      <span
                        className={
                          'stock-badge ' +
                          (book.archived
                            ? 'archived'
                            : book.stock === 0
                              ? 'out'
                              : book.stock <= 5
                                ? 'low'
                                : 'good')
                        }
                      >
                        {book.archived
                          ? 'Archived'
                          : book.stock === 0
                            ? 'Out of stock'
                            : book.stock + ' copies'}
                      </span>
                    </td>
                    <td className="price-cell">{money(book.priceCents)}</td>
                    <td>
                      <div className="row-actions">
                        {user.role === 'admin' ? (
                          <>
                            {!book.archived && (
                              <button
                                className="icon-button"
                                aria-label={'Edit ' + book.title}
                                onClick={() => setEditing(book)}
                              >
                                <Icon name="edit" />
                              </button>
                            )}
                            <button
                              className="icon-button"
                              aria-label={
                                (book.archived ? 'Restore ' : 'Archive ') + book.title
                              }
                              onClick={() => {
                                setActionError('');
                                setConfirm(book);
                              }}
                            >
                              <Icon name={book.archived ? 'refresh' : 'archive'} />
                            </button>
                          </>
                        ) : (
                          book.stock > 0 && (
                            <Link className="text-button" to={'/sales?book=' + book._id}>
                              Record sale
                            </Link>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!loading && !error && !data?.books.length && (
          <div className="empty">
            <Icon name="books" size={36} />
            <h3>{status === 'archived' ? 'No archived titles.' : 'No books found.'}</h3>
            <p>
              {search || category
                ? 'Try a different search or category.'
                : 'Add your first books or run the documented sample seed after connecting MongoDB.'}
            </p>
            <button
              className="text-button"
              onClick={() => {
                setSearch('');
                setCategory('');
                setStatus('active');
              }}
            >
              Reset filters
            </button>
          </div>
        )}
        <Pagination pagination={data?.pagination} onPage={setPage} disabled={loading} />
      </section>
      <p className="page-note">
        Low stock is 1–5 copies. Inventory totals describe all active titles, regardless of the
        current filters.
      </p>
      {editing && (
        <BookEditor
          book={editing._id ? editing : null}
          token={token}
          onExpired={onExpired}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            setNotice(text);
            onChanged();
          }}
        />
      )}
      {confirm && (
        <Modal
          title={confirm.archived ? 'Bring this title back?' : 'Archive this title?'}
          onClose={() => setConfirm(null)}
          disabled={busy}
        >
          <p>
            <strong>{confirm.title}</strong>
          </p>
          <p>
            {confirm.archived
              ? 'This book will appear in inventory and become available for new sales.'
              : 'This hides the book from active inventory and new sales. Existing sales remain in your ledger, and you can restore the title later.'}
          </p>
          <Notice error={actionError} />
          <div className="modal-actions">
            <button className="secondary" disabled={busy} onClick={() => setConfirm(null)}>
              Keep as is
            </button>
            <button disabled={busy} onClick={changeArchive}>
              {busy ? 'Saving…' : confirm.archived ? 'Restore book' : 'Archive book'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
