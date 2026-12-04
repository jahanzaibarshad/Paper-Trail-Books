# Vercel handover — preparation only

The brief specifies Vercel frontend and backend functions. `client/` builds a static Vite app; `api/index.js` invokes the independent Express app after obtaining a cached MongoDB connection. Local development uses `server/src/server.js` instead, on port 5003.

This is configuration preparation, not a deployed URL. A dedicated GitHub repo, real Atlas connection, provider setup and hosted acceptance remain pending.

1. Configure a dedicated Atlas database user with `readWrite` on `papertrail_inventory`. This name is pinned in the connector, even if a copied URI names another database. Use a transaction-capable replica set and allow the actual connecting host through the correct project's IP Access List.
2. Run local account, book, sale, insufficient-stock and date-filter checks against that real connection. Provision the chosen administrator privately. Seed only the intended sample environment.
3. Push this project's source to its own public repository. Keep `.env`, credentials, dependencies and `.local-qa` out of Git. CI runs tests/audit without Atlas secrets.
4. Import the repository root into Vercel. `vercel.json` sets Vite build `npm run build`, output `client/dist`, API rewrites to `api/index.js` and named SPA routes. The serverless function reuses warm connections (pool maximum 10); it does not start a listening HTTP server.
5. Set server-only `MONGODB_URI`, `JWT_SECRET`, `NODE_ENV=production` and `CLIENT_URL` equal to the final exact HTTPS origin, without a trailing slash. `VITE_API_URL` defaults to `/api` for this same-origin deployment; never put secrets in frontend variables.
6. Set `TRUST_PROXY` only after verifying the hosting proxy chain. Do not enable arbitrary forwarded-header trust. Rate-limit buckets are process-local and do not provide global limits across serverless instances.
7. Deploy, then verify `/api/health`, signup/login, admin deny/allow, SPA direct reloads, actual stock transactions, duplicate retry handling, analytics ranges and mobile layouts. Check browser console/network errors and logs without exposing credentials.
8. Add only verified live URLs and actual remote CI links to README. A function entry tested locally does not verify Vercel routing, outbound Atlas networking, cold starts or production origin/proxy behaviour.

Reference architecture: [Vite with Vercel Functions](https://vercel.com/docs/frameworks/frontend/vite), [Node functions](https://vercel.com/docs/functions/runtimes/node-js), [rewrites](https://vercel.com/docs/routing/rewrites). Provider behaviour should be rechecked when deploying.
