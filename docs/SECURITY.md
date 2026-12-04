# Local security and integrity review

Checked 4 December 2026. This is a local engineering review and regression result, not a certificate for a future hosted environment.

- **Accounts:** strict register/login inputs, case-normalized unique emails, bcrypt cost 12, no returned password hashes, no public administrator signup. Private provisioning promotes only the selected existing account.
- **Sessions:** signed one-hour HS256 tokens with Paper Trail-specific issuer/audience and a unique private environment secret. Every protected action checks the current MongoDB user/role. The required localStorage flow retains XSS exposure; user content is rendered as ordinary React text. Logout removes the browser token rather than revoking independently copied tokens.
- **Inventory:** admin-only mutations, checksum-validated/canonical ISBNs, bounded whole stock and exact minor-unit prices. Optimistic revisions stop old admin forms from overwriting stock after a sale. Archive/restore preserves historical sales.
- **Sales:** one transaction checks/decrements available stock and saves a price snapshot. Per-user client request UUIDs deduplicate retries; conflicting reused IDs are rejected. Concurrency, rollback and stale-edit tests pass.
- **Inputs and HTTP:** express-validator allowlists, 16 KB JSON limit, rejected compressed input, bounded pages/date ranges, escaped literal searches, processing timeouts, Helmet/no-store and exact browser-origin checks. Error bodies do not expose stacks or URI credentials.
- **Traffic:** general and shared auth rate limits are process-local. Verify proxy hop counts and distributed/global protections when hosting; current local tests do not establish a serverless-wide limit.
- **Isolation:** fixed `papertrail_inventory` namespace, ports 5003/5177 and `papertrail_session_token`; no older project environment or application imports. Configure its own Atlas user limited to this database.
- **Dependencies:** final installed and locked tree reports zero npm advisories at the check date. Patched compatible glob/minimatch overrides are exercised by the coverage suite; rerun audit before handover.
- **Secret handling:** private env/logs/dependencies/coverage/local QA are ignored. The shipped environment examples contain no credentials. No permanent runtime demo password is supplied.

Real Atlas access, public CI, production Vercel routing/proxy/networking and hosted acceptance remain pending. No payment/refund, MFA, password reset, invite-only staff onboarding or complete security penetration test is claimed.
