# Paper Trail delivery plan

Source: supplied seven-page Paper Trail Books Inventory and Analytics Dashboard brief. Work only in `E:\Internship-project-4`. The original task order is preserved within three phases.

## Phase 1 — Backend foundation

- [x] Task 1: independent Express API, User/Book/Sale schemas and JWT register/login.
- [x] Staff/admin middleware; admin-only book create/edit/archive/restore.
- [x] Protected books/sales JSON endpoints and explicit sample seed with 12 books.
- [x] Transactional stock updates, retry-safe sales and stale-edit revisions.
- [ ] Real Paper Trail Atlas configuration and acceptance — private connection required.

## Phase 2 — Website features

- [x] Task 2: React inventory table with Title, Author, ISBN, Stock and Price.
- [x] Live title/author/ISBN search, category/stock filters and 20-row pagination.
- [x] Axios JWT integration with the required localStorage session handling.
- [x] Task 3: book/quantity/UTC-date sales form, receipt, ledger and stock refresh.
- [x] Insufficient-stock errors and preserved retry request IDs.
- [x] Task 4: Chart.js monthly bar chart and date-range filters from GET /api/sales.
- [x] Three-month explicit generated sales seed and zero-filled empty periods.
- [x] Responsive navigation, keyboard/dialog handling and accessible chart figures.

## Phase 3 — Verification and handover

- [x] Task 5: express-validator rules and authenticated/admin permission checks.
- [x] Jest/Supertest coverage of books, admin book creation, sales and additional endpoints.
- [x] Concurrency, duplicate-request, rollback and stale-edit regression checks.
- [x] React account/inventory/sales/chart tests and production build.
- [x] Actual Edge acceptance: 10 real React/API/database workflow groups and responsive layouts; screenshots and machine-readable evidence in docs.
- [x] Final regression: 99 tests (78 backend + 21 React), 95.72% backend line coverage, production build, formatting and zero-vulnerability audit. See docs/VERIFICATION.md.
- [x] Task 6 preparation: Vercel serverless entry/configuration, CI workflow and README/API/run instructions.
- [ ] Dedicated public GitHub repo, remote CI result and task submission.
- [ ] Actual Vercel deployment, hosted API/website acceptance and verified live URL.

Do not claim public CI, hosted tests or mentor acceptance until those actions have actually been completed. Local isolated testing does not create a runtime database fallback.
