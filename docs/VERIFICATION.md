# Local verification — 4 December 2026

This verifies the local implementation, not a connected real Atlas account or hosted Vercel deployment. The UTC timestamps in JSON evidence may show 3 December for checks performed after midnight in Asia/Karachi.

## Automated checks

Final local result: **99 tests passed** (78 Jest/Supertest backend + 21 React), production build and formatting passed, and `npm audit` reported **0 vulnerabilities**. Backend coverage: **94.20% statements, 89.17% branches, 100% functions and 95.72% lines**. Test-tooling overrides are included in the tested lockfile.

The Jest/Supertest suite uses an isolated disposable MongoDB replica set. It covers account validation, hashed passwords, JWT scoping, admin denial, role changes, seeded book data, ISBN normalization, search/category/stock filters, bounded pagination, stale revisions, archive/restore, transaction rollback, concurrent stock depletion and per-user retry IDs. Analytics tests verify inclusive UTC date ranges, empty month filling, recorded prices, ledger paging and three-month sample data.

Additional checks exercise the actual private admin provisioning command and the serverless handler in a local HTTP server. These do not prove provider-specific rewrites or networking.

React tests cover accounts/storage/session errors, inventory columns/search/paging/admin dialogs, preserved edits, archive confirmation, abort cleanup, sales success/retry/stock conflicts, chart data and date/empty states. They mock the API/chart rendering boundaries; the browser checks below use actual implementations.

## Actual browser acceptance

Microsoft Edge headless, real React/Vite/Express/Chart.js and a disposable replica set with generated data. No API responses are stubbed. The fixture deliberately includes enough titles to paginate, low/out-of-stock books and three months of saved sales.

| Workflow                                                                                 | Result |
| ---------------------------------------------------------------------------------------- | ------ |
| Admin login, stored JWT, required inventory columns and actual 20-row pages              | Pass   |
| Title/author search, no-result state, stock filters and 320/390/768/1440 inventory       | Pass   |
| Admin creates a book with valid ISBN and exact minor-unit price                          | Pass   |
| Admin edits, cancels archival, archives and restores without deleting records            | Pass   |
| Sale records server price, changes actual stock, shows receipt and refreshes inventory   | Pass   |
| Actual Chart.js bar chart, three monthly periods, date ranges and truthful zero states   | Pass   |
| Separate staff session reads inventory; admin UI and API writes are denied               | Pass   |
| Intervening stock change returns 409, refreshes availability and creates no phantom sale | Pass   |
| Mobile navigation, Escape handling and the workspace guide                               | Pass   |
| Reload restores session; logout removes token; new signup creates staff only             | Pass   |

Machine-readable evidence: [browser-results.json](browser-results.json). Representative screenshots:

- [Inventory desktop](screenshots/inventory-1440.png) and [mobile](screenshots/inventory-390.png).
- [Saved sale and ledger](screenshots/sales-desktop.png).
- [Analytics desktop](screenshots/analytics-1440.png) and [mobile](screenshots/analytics-390.png).
- [Sign-in screen](screenshots/login-desktop.png).

The browser run recorded no uncaught runtime exceptions. An initial mobile table overflow was fixed by containing the visually hidden action heading within the scrollable table. Audit-runner page-readiness/modal button selectors were also corrected before the final run; those were test-control issues, not additional application failures.

## Boundaries and remaining checks

- Real Paper Trail Atlas authentication, network access, database-user scope and real connection acceptance are pending private configuration. Runtime never substitutes an in-memory database.
- Public GitHub/remote CI, Vercel deployment, rewrites, production proxy/origin setup and hosted networking/cold starts have not been verified.
- Responsive viewport checks do not certify every physical device, browser or screen reader. Chart figures and native form/dialog semantics are provided, but no formal WCAG certification is claimed.
- Dependency audits are dated checks and must be repeated before handover. Inventory sample prices and analytics fixture sales are generated demonstration data.
- Only this project's files/configuration are used. Other projects' environment files, records and repositories were not modified or reused.
