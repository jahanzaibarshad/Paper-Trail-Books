import mongoose from 'mongoose';
import { connectDatabase } from './database.js';
import { createApp } from './app.js';
let server;
try {
  const port = Number(process.env.PORT || 5003);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
  const app = createApp();
  await connectDatabase();
  server = app.listen(port, '0.0.0.0', () =>
    console.log('Paper Trail API listening on http://127.0.0.1:' + port),
  );
  server.on('error', async () => {
    console.error('Paper Trail API could not listen. Check port availability.');
    await mongoose.disconnect();
    process.exitCode = 1;
  });
} catch {
  console.error(
    'Paper Trail startup failed. Configure private Atlas credentials, network access and JWT_SECRET in server/.env.',
  );
  await mongoose.disconnect();
  process.exitCode = 1;
}
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    const timer = setTimeout(() => process.exit(1), 10000).unref();
    const close = async () => {
      await mongoose.disconnect();
      clearTimeout(timer);
      process.exit(0);
    };
    if (server) server.close(close);
    else void close();
  });
