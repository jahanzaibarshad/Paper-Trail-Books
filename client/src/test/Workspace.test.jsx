import React from 'react';
import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import App from '../App.jsx';
import Inventory from '../Inventory.jsx';
import Sales from '../Sales.jsx';
import Analytics from '../Analytics.jsx';
import { api } from '../api.js';
import { SESSION_KEY } from '../session.js';
vi.mock('../api.js', () => ({ api: vi.fn() }));
vi.mock('react-chartjs-2', () => ({
  Bar: ({ data, ...props }) => (
    <div
      role="img"
      aria-label={props['aria-label']}
      data-values={JSON.stringify(data.datasets[0].data)}
    />
  ),
}));
const user = { id: 'staff', name: 'Test Staff', email: 'staff@example.test', role: 'staff' },
  admin = { ...user, role: 'admin' };
const book = {
  _id: 'book1',
  title: 'The Hobbit',
  author: 'J. R. R. Tolkien',
  isbn: '9780547928227',
  category: 'Fantasy',
  price: 1299.5,
  priceCents: 129950,
  stock: 8,
  revision: 0,
  archived: false,
};
const page = (rows = [book], extra = {}) => ({
  books: rows,
  pagination: { page: 1, pages: 1, total: rows.length, limit: 20 },
  categories: ['Fantasy'],
  summary: { titles: 1, units: 8, valueCents: 1039600, low: 0, out: 0 },
  ...extra,
});
const ledger = () => ({
  sales: [],
  pagination: { page: 1, pages: 1, total: 0, limit: 20 },
  analytics: {
    months: [
      { month: '2026-10', revenueCents: 10000, units: 1, transactions: 1 },
      { month: '2026-11', revenueCents: 0, units: 0, transactions: 0 },
      { month: '2026-12', revenueCents: 20000, units: 2, transactions: 1 },
    ],
    summary: { revenueCents: 30000, units: 3, transactions: 2, averageSaleCents: 15000 },
    topBooks: [{ _id: 'book1', title: 'The Hobbit', units: 3, revenueCents: 30000 }],
    range: { start: '2026-10-01', end: '2026-12-03', timeZone: 'UTC' },
  },
});
const mount = (node) => render(<MemoryRouter>{node}</MemoryRouter>);
const inventory = (props) =>
  mount(
    <Inventory
      token="token"
      user={user}
      onExpired={vi.fn()}
      onChanged={vi.fn()}
      revision={0}
      {...props}
    />,
  );
const credentials = async () => {
  await userEvent.type(screen.getByLabelText('Email address'), 'staff@example.test');
  await userEvent.type(screen.getByLabelText('Password'), 'Generated-password42');
};
beforeEach(() => {
  api.mockReset();
});
describe('Accounts', () => {
  it('logs in, stores only the JWT and opens the staff inventory', async () => {
    api.mockImplementation((path) =>
      Promise.resolve(
        path === '/auth/login'
          ? { token: 'saved-token', user }
          : path === '/auth/me'
            ? { user }
            : page(),
      ),
    );
    mount(<App />);
    await credentials();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in', exact: true }));
    await screen.findByText('The Hobbit', { selector: 'strong' });
    expect(localStorage.getItem(SESSION_KEY)).toBe('saved-token');
    expect(localStorage.length).toBe(1);
    expect(screen.queryByRole('button', { name: 'Add book' })).not.toBeInTheDocument();
  });
  it('registers without accepting a public admin role', async () => {
    api.mockImplementation((path) =>
      Promise.resolve(
        path === '/auth/register'
          ? { token: 'new-token', user }
          : path === '/auth/me'
            ? { user }
            : page(),
      ),
    );
    mount(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    await userEvent.type(screen.getByLabelText('Full name'), 'Test Staff');
    await credentials();
    await userEvent.click(screen.getByRole('button', { name: 'Create staff account' }));
    await screen.findByText('The Hobbit', { selector: 'strong' });
    expect(
      api.mock.calls.find(([path]) => path === '/auth/register')[1].body,
    ).not.toHaveProperty('role');
  });
  it('displays a login error and preserves entered credentials', async () => {
    api.mockRejectedValue(new Error('Email or password is incorrect.'));
    mount(<App />);
    await credentials();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in', exact: true }));
    await screen.findByText('Email or password is incorrect.');
    expect(screen.getByLabelText('Email address')).toHaveValue('staff@example.test');
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
  it('clears expired restored sessions', async () => {
    localStorage.setItem(SESSION_KEY, 'expired');
    api.mockRejectedValue(Object.assign(new Error('Expired'), { status: 401 }));
    mount(<App />);
    await screen.findByLabelText('Email address');
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
  it('keeps the token on network failure and retries session verification', async () => {
    localStorage.setItem(SESSION_KEY, 'saved');
    api
      .mockRejectedValueOnce(new Error('Cannot reach API'))
      .mockResolvedValueOnce({ user })
      .mockResolvedValue(page());
    mount(<App />);
    await screen.findByText('Cannot reach API');
    expect(localStorage.getItem(SESSION_KEY)).toBe('saved');
    await userEvent.click(screen.getByRole('button', { name: 'Retry connection' }));
    await screen.findByText('The Hobbit', { selector: 'strong' });
  });
  it('responds to cross-tab logout', async () => {
    localStorage.setItem(SESSION_KEY, 'saved');
    api.mockImplementation((path) => Promise.resolve(path === '/auth/me' ? { user } : page()));
    mount(<App />);
    await screen.findByText('The Hobbit', { selector: 'strong' });
    fireEvent(window, new StorageEvent('storage', { key: SESSION_KEY, newValue: null }));
    await screen.findByLabelText('Email address');
    expect(screen.queryByText('The Hobbit', { selector: 'strong' })).not.toBeInTheDocument();
  });
  it('reports blocked storage instead of entering a false session', async () => {
    api.mockResolvedValue({ token: 'saved', user });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Blocked');
    });
    mount(<App />);
    await credentials();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in', exact: true }));
    await screen.findByText(/Browser storage is unavailable/);
  });
});
describe('Inventory', () => {
  it('renders the required columns and staff sale link', async () => {
    api.mockResolvedValue(page());
    inventory();
    await screen.findByText('The Hobbit', { selector: 'strong' });
    for (const name of ['Title', 'Author', 'ISBN', 'Stock', 'Price'])
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    expect(screen.getByText('9780547928227')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Record sale' })).toHaveAttribute(
      'href',
      '/sales?book=book1',
    );
  });
  it('debounces title/author search and resets to page one', async () => {
    api.mockResolvedValue(page());
    inventory();
    await screen.findByText('The Hobbit', { selector: 'strong' });
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search books' }), 'Tolkien');
    await waitFor(() => expect(api.mock.calls.at(-1)[0]).toContain('search=Tolkien'));
    expect(api.mock.calls.at(-1)[0]).toContain('page=1');
  });
  it('sends stock filters and navigates to the next page', async () => {
    api.mockImplementation((path) =>
      Promise.resolve(
        page([book], {
          pagination: { page: path.includes('page=2') ? 2 : 1, pages: 2, total: 21, limit: 20 },
        }),
      ),
    );
    inventory();
    await screen.findByText('The Hobbit', { selector: 'strong' });
    await userEvent.click(screen.getByRole('button', { name: 'Low stock', exact: true }));
    await waitFor(() => expect(api.mock.calls.at(-1)[0]).toContain('status=low'));
    await userEvent.click(screen.getByRole('button', { name: 'Next', exact: true }));
    await waitFor(() => expect(api.mock.calls.at(-1)[0]).toContain('page=2'));
  });
  it('creates a book through the administrator modal', async () => {
    const changed = vi.fn();
    api.mockImplementation((path, o) =>
      Promise.resolve(o?.method === 'POST' ? { book } : page()),
    );
    inventory({ user: admin, onChanged: changed });
    await screen.findByText('The Hobbit', { selector: 'strong' });
    await userEvent.click(screen.getByRole('button', { name: 'Add book' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Title'), 'New Book');
    await userEvent.type(within(dialog).getByLabelText('Author'), 'New Author');
    await userEvent.type(within(dialog).getByLabelText('ISBN'), '9780141439518');
    await userEvent.type(within(dialog).getByLabelText('Price (PKR)'), '99.50');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add book' }));
    await screen.findByText('A new title is on your shelves.');
    expect(changed).toHaveBeenCalled();
    expect(api.mock.calls.find(([, o]) => o.method === 'POST')[1].body.price).toBe(99.5);
  });
  it('retains edits and reports revision conflicts', async () => {
    api.mockImplementation((path, o) =>
      o.method === 'PATCH'
        ? Promise.reject(Object.assign(new Error('This book changed.'), { status: 409 }))
        : Promise.resolve(page()),
    );
    inventory({ user: admin });
    await screen.findByText('The Hobbit', { selector: 'strong' });
    await userEvent.click(screen.getByRole('button', { name: 'Edit The Hobbit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('This book changed.');
    expect(screen.getByLabelText('Title')).toHaveValue('The Hobbit');
    expect(api.mock.calls.find(([, o]) => o.method === 'PATCH')[1].body.revision).toBe(0);
  });
  it('requires confirmation to archive and supports cancelling', async () => {
    api.mockResolvedValue(page());
    inventory({ user: admin });
    await screen.findByText('The Hobbit', { selector: 'strong' });
    await userEvent.click(screen.getByRole('button', { name: 'Archive The Hobbit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep as is' }));
    expect(api.mock.calls.some(([, o]) => o.method === 'DELETE')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Archive The Hobbit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Archive book', exact: true }));
    await screen.findByText(/Book archived/);
    expect(api.mock.calls.find(([, o]) => o.method === 'DELETE')[1].body).toEqual({
      revision: 0,
    });
  });
  it('recovers from a failed request and shows an empty catalogue', async () => {
    api.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue(page([]));
    inventory();
    await screen.findByText('Unavailable');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('No books found.');
  });
  it('aborts a pending request at unmount', async () => {
    let finish;
    api.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const view = inventory();
    const signal = api.mock.calls[0][1].signal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => finish(page()));
  });
});
describe('Sales and analytics', () => {
  const selectBook = async () => {
    await screen.findByRole('option', { name: /The Hobbit/ });
    await userEvent.selectOptions(screen.getByLabelText('Book'), 'book1');
    await screen.findByText(/per copy/);
  };
  const mockSales = (send) =>
    api.mockImplementation((path, o) =>
      path === '/sales' && o.method === 'POST'
        ? send(o)
        : Promise.resolve(
            path === '/books/book1' ? { book } : path.startsWith('/books') ? page() : ledger(),
          ),
    );
  const sales = (props) =>
    mount(
      <Sales token="token" onExpired={vi.fn()} onChanged={vi.fn()} revision={0} {...props} />,
    );
  it('records a sale with a UUID and refreshes the inventory revision', async () => {
    const changed = vi.fn();
    mockSales(() =>
      Promise.resolve({
        sale: { ...book, quantity: 2, totalCents: 259900, soldOn: '2026-12-03' },
      }),
    );
    sales({ onChanged: changed });
    await selectBook();
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } });
    await userEvent.click(screen.getByRole('button', { name: 'Record sale', exact: true }));
    await screen.findByText('Sale recorded');
    expect(changed).toHaveBeenCalled();
    const call = api.mock.calls.find(([path, o]) => path === '/sales' && o.method === 'POST');
    expect(call[1].body.quantity).toBe(2);
    expect(call[1].body.clientSaleId).toMatch(/^[a-f\d-]{36}$/);
  });
  it('retains the same request ID after interrupted delivery', async () => {
    let count = 0;
    mockSales(() =>
      ++count === 1
        ? Promise.reject(new Error('Delivery interrupted'))
        : Promise.resolve({
            sale: { ...book, quantity: 1, totalCents: book.priceCents, soldOn: '2026-12-03' },
          }),
    );
    sales();
    await selectBook();
    await userEvent.click(screen.getByRole('button', { name: 'Record sale', exact: true }));
    await screen.findByText('Delivery interrupted');
    await userEvent.click(screen.getByRole('button', { name: 'Record sale', exact: true }));
    await screen.findByText('Sale recorded');
    const calls = api.mock.calls.filter(
      ([path, o]) => path === '/sales' && o.method === 'POST',
    );
    expect(calls[0][1].body.clientSaleId).toBe(calls[1][1].body.clientSaleId);
  });
  it('keeps book selection after an insufficient-stock response', async () => {
    mockSales(() =>
      Promise.reject(Object.assign(new Error('Insufficient stock.'), { status: 409 })),
    );
    sales();
    await selectBook();
    await userEvent.click(screen.getByRole('button', { name: 'Record sale', exact: true }));
    await screen.findByText('Insufficient stock.');
    expect(screen.getByLabelText('Book')).toHaveValue('book1');
  });
  it('draws API monthly values and exposes accessible figures', async () => {
    api.mockResolvedValue(ledger());
    mount(<Analytics token="token" onExpired={vi.fn()} revision={0} />);
    await screen.findByRole('img', { name: 'Monthly sales revenue bar chart' });
    expect(screen.getByRole('img')).toHaveAttribute('data-values', '[100,0,200]');
    await userEvent.click(screen.getByText('View monthly figures'));
    expect(screen.getByRole('cell', { name: 'Nov 2026' })).toBeInTheDocument();
  });
  it('applies a date range and rejects reversed dates', async () => {
    api.mockResolvedValue(ledger());
    mount(<Analytics token="token" onExpired={vi.fn()} revision={0} />);
    await screen.findByRole('img');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020-01-01' } });
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '2020-03-31' } });
    await userEvent.click(screen.getByRole('button', { name: 'Apply range' }));
    await waitFor(() => expect(api.mock.calls.at(-1)[0]).toContain('start=2020-01-01'));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2021-01-01' } });
    await userEvent.click(screen.getByRole('button', { name: 'Apply range' }));
    await screen.findByText('Start date must be on or before end date.');
  });
  it('shows empty analytics rather than invented revenue', async () => {
    const data = ledger();
    data.analytics.summary = {
      revenueCents: 0,
      units: 0,
      transactions: 0,
      averageSaleCents: 0,
    };
    data.analytics.topBooks = [];
    data.analytics.months.forEach((m) => {
      m.revenueCents = 0;
    });
    api.mockResolvedValue(data);
    mount(<Analytics token="token" onExpired={vi.fn()} revision={0} />);
    await screen.findByText(/No sales in this range yet/);
    expect(screen.getByRole('img')).toHaveAttribute('data-values', '[0,0,0]');
  });
});
