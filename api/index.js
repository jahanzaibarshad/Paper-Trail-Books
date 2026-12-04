import { createApp } from '../server/src/app.js';
import { connectDatabase } from '../server/src/database.js';
let app;
export default async function handler(req, res) {
  try {
    app ??= createApp();
    await connectDatabase();
    return app(req, res);
  } catch {
    if (res.headersSent) return;
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(
      JSON.stringify({
        message: 'Paper Trail is temporarily unavailable. Verify private server configuration.',
      }),
    );
  }
}
