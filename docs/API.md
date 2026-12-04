# Paper Trail API

Prefix `/api`. JSON bodies, `Authorization: Bearer <token>` on all inventory/sales routes. Authentication tokens expire after one hour and have a Paper Trail-specific issuer/audience. No other project's tokens are accepted.

## Accounts and readiness

| Method | Path           | Request / result                                                   |
| ------ | -------------- | ------------------------------------------------------------------ |
| GET    | /health        | 200 connected; 503 disconnected; no login                          |
| POST   | /auth/register | `{name,email,password}` → 201 `{token,expiresIn,user}`; staff only |
| POST   | /auth/login    | `{email,password}` → 200 same session shape                        |
| GET    | /auth/me       | 200 `{user:{id,name,email,role}}`                                  |

Name 2–80 characters; normalized unique email; password at least 10 characters and maximum 72 UTF-8 bytes. Unknown fields, supplied roles and operator objects are rejected. Passwords use bcrypt cost 12. Hashes never appear in account responses.

## Books

| Method | Path               | Role / result                                                 |
| ------ | ------------------ | ------------------------------------------------------------- |
| GET    | /books             | Staff/admin; `{books,pagination,summary,categories,currency}` |
| GET    | /books/:id         | Staff active books; admin may read archived books; `{book}`   |
| POST   | /books             | Admin; 201 `{book}`                                           |
| PATCH  | /books/:id         | Admin, full details plus revision; 200 `{book}`               |
| DELETE | /books/:id         | Admin, `{revision}`; soft archive; 200 `{book}`               |
| PATCH  | /books/:id/restore | Admin, `{revision}`; 200 `{book}`                             |

Book create/edit example:

```json
{
  "title": "Pride and Prejudice",
  "author": "Jane Austen",
  "isbn": "9780141439518",
  "category": "Fiction",
  "price": 1299.5,
  "stock": 20
}
```

Title 1–180, author 1–120 and category 1–60 trimmed characters. ISBN-10/13 checksum required; hyphens/spaces normalized before uniqueness. Price 0–1,000,000 PKR with at most two decimal places; stock integer 0–1,000,000. Edits require the `revision` returned by GET. Stale/missing/archived edit targets return 409, so refresh instead of overwriting newer state.

List query: `search` literal title/author/ISBN substring (maximum 100), `category` exact text, `status=active|low|out|archived`, `page=1`, `limit=20`. Maximum 20 rows and page 10000; title/ID ascending ordering. Low = 1–5; out = 0; archived list requires admin. Summary/categories describe active inventory globally. Page beyond the end returns no rows; UI returns to an available page. Empty results are valid JSON.

## Sales and analytics

POST `/sales` accepts:

```json
{
  "bookId": "<24-hex-book-id>",
  "quantity": 2,
  "date": "2026-12-03",
  "clientSaleId": "<uuid-v4-generated-once-per-sale-attempt>"
}
```

Quantity integer 1–10000 and no more than stock. Date must be a real YYYY-MM-DD UTC date from 2000 through today. Server derives user, price and total. Optional `clientSaleId` is strongly recommended; the website always supplies it. Without it, separate calls are separate sale attempts. New save: 201 `{sale,replayed:false}`; same per-user ID and details: 200 `{sale,replayed:true}`; mismatched reused ID: 409. Insufficient/archived/missing stock: 409 with no partial write. A saved price snapshot is immutable through book edits; archived book sales remain readable.

GET `/sales?start=2026-10-01&end=2026-12-03&page=1&limit=20` returns:

```text
sales: newest sale date/ID first, historical book/price snapshots
pagination: page, limit, total, pages
analytics.months: month, revenueCents, units, transactions
analytics.summary: revenueCents, units, transactions, averageSaleCents
analytics.topBooks: up to five titles ranked by copies sold
analytics.range: start, end, timeZone=UTC
analytics.currency: PKR
```

End date includes the full UTC day; at most 36 calendar months. Default range: current and previous two calendar months through today. An end-only query defaults to three calendar months ending there. Empty months have zero totals. Revenue is the recorded sum of `totalCents`; it is not inventory valuation or an estimate from current prices.

## Errors and controls

All errors use `{message}`: 400 validation/malformed JSON, 401 missing/expired/invalid session, 403 role/origin denial, 404 missing accessible book/endpoint, 409 ISBN/request/revision/stock conflict, 413 body too large, 415 compressed body unsupported, 429 throttled, 503 timed-out query and sanitized 500 unexpected failure.

Unknown body/query fields are rejected. JSON limit 16 KB. Queries/pages/ranges are bounded and searches escape regex operators; aggregation/search has a 3-second processing budget. Helmet and no-store headers are enabled. Exact browser Origin is checked for writes. Shared signup/login limit is 15 per 15 minutes/IP; general API limit is 300. These are process-local guards, not a distributed global limiter.

JWT storage follows the brief's localStorage requirement and therefore needs careful XSS handling; React renders user text normally. Logout removes the browser token rather than revoking copied tokens server-side. Admin/staff access is rechecked from MongoDB on every request. The sample app does not implement refresh tokens, MFA or password recovery.
