import { useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import {
  Cover,
  Icon,
  Metrics,
  Notice,
  initialRange,
  monthLabel,
  money,
  today,
  useResource,
} from './ui.jsx';
ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);
export default function Analytics({ token, onExpired, revision }) {
  const [range, setRange] = useState(initialRange),
    [draft, setDraft] = useState(initialRange),
    [error, setError] = useState('');
  const {
      data,
      loading,
      error: failure,
      retry,
    } = useResource(
      '/sales?' + new URLSearchParams({ ...range, limit: '5' }),
      token,
      onExpired,
      revision,
    ),
    analytics = data?.analytics,
    summary = analytics?.summary;
  function apply(event) {
    event.preventDefault();
    if (draft.start > draft.end) {
      setError('Start date must be on or before end date.');
      return;
    }
    setError('');
    setRange(draft);
  }
  function reset() {
    const value = initialRange();
    setDraft(value);
    setRange(value);
    setError('');
  }
  return (
    <section className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">THE BIGGER PICTURE</span>
          <h1>The story behind your sales.</h1>
          <p>A clear view of what’s moving, and where your bookstore is growing.</p>
        </div>
        <button
          className="secondary"
          aria-label="Refresh analytics"
          disabled={loading}
          onClick={retry}
        >
          <Icon name="refresh" />
          Refresh
        </button>
      </div>
      <form className="analytics-filters panel" onSubmit={apply}>
        <div>
          <strong>Choose a chapter</strong>
          <small>Inclusive dates · UTC · up to 36 calendar months</small>
        </div>
        <label>
          From
          <input
            type="date"
            value={draft.start}
            min="2000-01-01"
            max={today()}
            required
            onChange={(e) => setDraft({ ...draft, start: e.target.value })}
          />
        </label>
        <label>
          Through
          <input
            type="date"
            value={draft.end}
            min="2000-01-01"
            max={today()}
            required
            onChange={(e) => setDraft({ ...draft, end: e.target.value })}
          />
        </label>
        <button disabled={loading}>Apply range</button>
        <button type="button" className="text-button" disabled={loading} onClick={reset}>
          Last 3 months
        </button>
      </form>
      <Notice error={error || failure} retry={failure ? retry : null} />
      <Metrics
        items={[
          {
            label: 'Total revenue',
            value: !loading && summary ? money(summary.revenueCents) : null,
            note: 'Sales in the selected range',
          },
          {
            label: 'Books sold',
            value: !loading ? summary?.units : null,
            note: 'A new reader for every copy',
          },
          {
            label: 'Transactions',
            value: !loading ? summary?.transactions : null,
            note: 'Successful ledger entries',
          },
          {
            label: 'Average transaction',
            value: !loading && summary ? money(summary.averageSaleCents) : null,
            note: 'Revenue divided by transactions',
          },
        ]}
      />
      <div className="analytics-layout">
        <section className="panel chart-panel">
          <div className="panel-title">
            <div>
              <h2>Monthly sales</h2>
              <p>Revenue (PKR), grouped by sale date.</p>
            </div>
            <span className="chart-key">
              <i />
              Revenue
            </span>
          </div>
          {loading ? (
            <div className="chart-loading" role="status">
              Gathering your sales story…
            </div>
          ) : (
            !failure &&
            analytics && (
              <>
                <div className="chart-wrap">
                  <Bar
                    data={{
                      labels: analytics.months.map((m) => monthLabel(m.month)),
                      datasets: [
                        {
                          label: 'Revenue (PKR)',
                          data: analytics.months.map((m) => m.revenueCents / 100),
                          backgroundColor: '#287c69',
                          hoverBackgroundColor: '#185d50',
                          borderRadius: 6,
                          maxBarThickness: 56,
                        },
                      ],
                    }}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: {
                        legend: { display: false },
                        tooltip: {
                          callbacks: { label: (item) => money(Math.round(item.raw * 100)) },
                        },
                      },
                      scales: {
                        x: {
                          grid: { display: false },
                          border: { display: false },
                          ticks: { color: '#6b7b78', font: { size: 12 } },
                        },
                        y: {
                          beginAtZero: true,
                          border: { display: false },
                          grid: { color: '#edf1ef' },
                          ticks: {
                            color: '#6b7b78',
                            callback: (value) => Number(value).toLocaleString('en-PK'),
                          },
                        },
                      },
                    }}
                    role="img"
                    aria-label="Monthly sales revenue bar chart"
                  />
                </div>
                {summary.transactions === 0 && (
                  <p className="chart-empty">
                    No sales in this range yet. Empty months are shown as zero, not generated
                    sales.
                  </p>
                )}
                <details className="chart-data">
                  <summary>View monthly figures</summary>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Month</th>
                          <th>Revenue</th>
                          <th>Copies</th>
                          <th>Sales</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.months.map((month) => (
                          <tr key={month.month}>
                            <td>{monthLabel(month.month)}</td>
                            <td>{money(month.revenueCents)}</td>
                            <td>{month.units}</td>
                            <td>{month.transactions}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </>
            )
          )}
        </section>
        <section className="panel top-books">
          <div className="panel-title">
            <div>
              <h2>Readers’ favourites</h2>
              <p>Top titles by copies sold.</p>
            </div>
          </div>
          {loading ? (
            <p role="status">Finding the favourites…</p>
          ) : !failure && analytics?.topBooks.length ? (
            <ol>
              {analytics.topBooks.map((book, i) => (
                <li key={book._id}>
                  <span className="rank">{i + 1}</span>
                  <div>
                    <strong>{book.title}</strong>
                    <small>
                      {book.units} {book.units === 1 ? 'copy' : 'copies'} sold
                    </small>
                  </div>
                  <span>{money(book.revenueCents)}</span>
                </li>
              ))}
            </ol>
          ) : (
            !failure && (
              <div className="empty">
                <Icon name="books" size={32} />
                <h3>The next favourite is waiting.</h3>
                <p>Record sales to see your most-read titles here.</p>
              </div>
            )
          )}
          <div className="analytics-note">
            <Icon name="chart" />
            <p>
              Sales keep their recorded prices, even when a book’s current price changes.
              Archived titles stay in your historical results.
            </p>
          </div>
        </section>
      </div>
      <p className="page-note">
        Values come from saved sales, not inventory estimates. Date filters apply to the
        recorded UTC sale date.
      </p>
    </section>
  );
}
