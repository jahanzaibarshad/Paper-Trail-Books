# Paper Trail Books

Repository: https://github.com/jahanzaibarshad/Paper-Trail-Books

Inventory, sales and analytics workspace for an independent bookstore. The React frontend lives in `client/`; Express, MongoDB models, business rules and API tests live in `server/`. `api/index.js` is a separate serverless entry for later Vercel deployment. This project does not import any earlier internship project or reuse its private configuration.

## Current status

The local implementation covers backend access control, searchable/paginated inventory, administrator book management, transactional sales, stock updates and monthly Chart.js analytics. Paper Trail Atlas is connected to its dedicated `papertrail_inventory` database. The owner completed manual feature testing. Live deployment remains pending. Browser/test evidence is recorded in `docs/`; a successful isolated test is not a claim of a live deployment.

Local acceptance on **4 December 2026**: **99 automated tests pass** (78 backend + 21 React), backend line coverage is **95.72%**, build/formatting pass and the dependency audit reports **0 vulnerabilities**. Real Edge browser checks passed **10 workflow groups**, including live search, pagination, admin book changes, actual sale/stock persistence, three-month Chart.js/date filters, staff permission denial and 320/390/768/1440 layouts. See [verification details](docs/VERIFICATION.md) and [browser evidence](docs/browser-results.json).

## Features and roles

| Feature                                                                    | Staff | Admin |
| -------------------------------------------------------------------------- | ----- | ----- |
| Read/search inventory; title, author, ISBN, stock and price                | Yes   | Yes   |
| Title/author/ISBN search, category, low/out-of-stock filters, 20-row pages | Yes   | Yes   |
| Add/edit book details, prices and stock                                    | No    | Yes   |
| Archive/restore books, with confirmation                                   | No    | Yes   |
| Record a sale with quantity and UTC date                                   | Yes   | Yes   |
| View sales history and date-filtered monthly analytics                     | Yes   | Yes   |

Public signup always creates staff. Administrator access is provisioned privately, never selected in signup. Roles are read from MongoDB on every authenticated request. This is a demo staff-account registration flow; invite-only onboarding is outside the brief.

## First-time local setup

Requirements: Node 20.19+ in the 20.x line, or Node 22.12+, npm, and MongoDB Atlas or a local MongoDB **replica set**. Sales use transactions; standalone MongoDB is unsupported.

1. From `E:\Internship-project-4` (or your clone), run `npm ci`.
2. Copy `server/.env.example` to `server/.env` only if the private file does not already exist. Never overwrite private settings with the example.
3. Set these values privately:

```dotenv
NODE_ENV=development
PORT=5003
CLIENT_URL=http://127.0.0.1:5177
MONGODB_URI=mongodb+srv://<papertrail_user>:<url_encoded_password>@<your_cluster>/papertrail_inventory?retryWrites=true&w=majority
JWT_SECRET=<unique_random_secret_at_least_32_characters>
TRUST_PROXY=0
```

The URI must use Paper Trail's own database user with `readWrite` on `papertrail_inventory`. Allow the connecting machine's current public IP in the correct Atlas project. Special characters in the password must be URL encoded. Do not put passwords or signing secrets in examples, Git or frontend `VITE_` variables.

Generate a secret privately with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. The owner workspace has an ignored, configured environment file. Each clone must supply its own private credentials.

4. Start the API with `npm start` and the website in another terminal with `npm run dev:client`. Or use `npm run dev` for both with backend watch/restart.
5. Open http://127.0.0.1:5177. Readiness: http://127.0.0.1:5003/api/health must return 200 and `database: connected`.

Use `127.0.0.1` consistently. The API deliberately fails startup without a real configured database; the frontend has no fake-data fallback. Tests use their own disposable replica set and do not read `server/.env`.

## Administrator setup

Register your intended account through the website. Then run privately from the root:

```powershell
$env:ADMIN_EMAIL = 'your-registered-address@example.com'
npm run grant-admin
Remove-Item Env:ADMIN_EMAIL
```

Sign out/in to refresh the displayed role. The command only promotes the specified existing account. There are no default administrator credentials or public passwords in this repository.

## Sample data and three-month chart

```sh
npm run seed
# Optional generated sales for the full demo:
npm run seed:demo
```

`seed` inserts 12 missing sample books by normalized ISBN, including low/out-of-stock examples. It does not reset existing stock, overwrite edited books or run at startup. `seed:demo` also records nine generated sales across the current and previous two UTC months, reducing stock using the real transaction service. Sample prices are arbitrary PKR demo values, not market quotes.

Demo sales have stable monthly seed keys: rerunning in the same month does not duplicate them. New months can add new explicitly requested sample sales. A generated ledger-only staff record uses an unknown random password; it is not a demo login. Run demo seeding only in your sample environment. If the required sample titles are archived or insufficiently stocked, restore/restock deliberately; the seed does not reset them automatically. Transactions already committed before a later seed error remain saved and retry-safe.

## Using the workspace

1. **Inventory:** search as you type; filter categories or low/out-of-stock titles; move between pages. Summary cards describe all active inventory, not only the filtered rows. Low stock means 1–5 copies; out of stock means zero.
2. **Admin tools:** add a valid ISBN-10/13 title; edit its details or stock; archive only after confirmation. Archived books are excluded from new sales, retain their history and can be restored from the Archived tab. An ISBN remains unique across active and archived books.
3. **Sales:** search/select a book, enter a positive whole quantity and a date no later than today in UTC. The server computes the actual total and saves a historical price/title/ISBN snapshot. A success receipt and refreshed inventory confirm the result; this form records a sale, not an online card payment.
4. **Analytics:** view monthly revenue, copies sold, transactions, average sale and top five titles. The default range is the current and previous two calendar months. Filters are inclusive UTC dates, bounded to 36 months. Missing months display zero; the chart has an accessible figures table.
5. **Guide and sessions:** Workspace guide explains the controls. Mobile navigation supports Escape. Sign out removes this app's stored JWT; cross-tab storage events synchronize account changes.

## Integrity guarantees

- Each sale and stock decrement commit in one MongoDB transaction. The conditional stock update prevents overselling under concurrent requests.
- `clientSaleId` UUIDs deduplicate retries per user. The same saved request returns 200; different details with a reused ID return 409. The UI preserves the request ID and fields after uncertain delivery; avoid changing those details before retrying.
- Book edits/archive/restore require the current `revision`. An intervening sale or admin change makes an old edit fail with 409 rather than overwrite current stock.
- Money is stored as integer minor units; API book input `price` is PKR with at most two decimal places. Sales keep historical prices even after price changes or archiving.
- No sales delete/refund, payment gateway, supplier purchase ordering, barcode scanner, email or password recovery is implemented. These are outside the requested inventory/sales/chart scope.

## Commands and verification

```sh
npm test
npm run test:coverage
npm run build
npm run format:check
npm audit
```

Jest/Supertest exercise real temporary MongoDB replica-set transactions, permissions, retries, concurrency, rollback, filters and validation. React tests use Testing Library and mocked API/chart boundaries; separate Edge checks use the real React/API/database and Chart.js. Optional `TEST_DB_ROOT` sets a scratch directory. First test execution may download a MongoDB binary.

Pinned compatible `glob`/`minimatch` overrides address development-tooling advisories; the coverage suite verifies compatibility. Recheck `npm audit` before handover. No actual application database is dropped by the test suite.

## API and later deployment

See [API contracts](docs/API.md), [task roadmap](TASKS.md) and [Vercel handover](docs/DEPLOYMENT.md). GitHub Actions runs formatting, backend coverage, React tests, build and dependency audit once this source is connected to its own repository. No hosted CI result is claimed before a repository push.

The Vercel configuration is preparation for Task 6. Hosted acceptance is required before claiming deployment completion. Environment secrets belong on the server only.

## Short case study / submission note

I built Paper Trail Books as a separate MERN inventory workspace with admin/staff access, live inventory search/pagination, sales entry and a date-filtered monthly bar chart. The main challenge was keeping saved sales and stock consistent during concurrent sales, retries and administrator edits. Database transactions, per-user request IDs, historical monetary snapshots and optimistic book revisions handle those cases. Automated API/React tests and isolated real-browser acceptance support the local handover. The dedicated Atlas connection and owner manual testing are complete. Remote CI and live Vercel acceptance must be verified separately.
