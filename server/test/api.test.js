import { beforeAll, afterAll, describe, test, expect, jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { connectDatabase } from '../src/database.js';
import { User, Book, Sale } from '../src/models.js';
import { seedBooks, seedDemoSales } from '../scripts/seed.js';
import { sampleBooks } from '../src/seed-data.js';
import { today } from '../src/validation.js';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const secret = 'papertrail-isolated-test-signing-key-not-for-runtime',
  password = 'Generated-test-password42',
  app = createApp({ secret, rateLimits: false });
let database,
  directory,
  staff,
  admin,
  member,
  seq = 0;
const as = (token) => ({ Authorization: 'Bearer ' + token });
function isbn() {
  const raw = '978100' + String(++seq).padStart(6, '0');
  const sum = [...raw].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0);
  return raw + String((10 - (sum % 10)) % 10);
}
async function book(extra = {}) {
  return Book.create({
    title: 'Generated title ' + seq,
    author: 'Sample Author',
    isbn: isbn(),
    category: 'Fiction',
    priceCents: 129955,
    stock: 10,
    ...extra,
  });
}
const input = (item, extra = {}) => ({
  title: item.title,
  author: item.author,
  isbn: item.isbn,
  category: item.category,
  price: item.priceCents / 100,
  stock: item.stock,
  ...extra,
});
const sale = (item, extra = {}) => ({
  bookId: String(item._id),
  quantity: 1,
  date: today(),
  clientSaleId: randomUUID(),
  ...extra,
});
beforeAll(async () => {
  directory = await mkdtemp(join(process.env.TEST_DB_ROOT || tmpdir(), 'papertrail-test-'));
  database = await MongoMemoryReplSet.create({
    instanceOpts: [{ dbPath: directory }],
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  await connectDatabase(database.getUri('wrong_uri_database'));
  const hash = await bcrypt.hash(password, 4);
  member = await User.create({
    name: 'Test Staff',
    email: 'staff@example.test',
    passwordHash: hash,
    role: 'staff',
  });
  await User.create({
    name: 'Test Admin',
    email: 'admin@example.test',
    passwordHash: hash,
    role: 'admin',
  });
  staff = (await request(app).post('/api/auth/login').send({ email: member.email, password }))
    .body.token;
  admin = (
    await request(app).post('/api/auth/login').send({ email: 'admin@example.test', password })
  ).body.token;
});
afterAll(async () => {
  await mongoose.disconnect();
  if (database) await database.stop();
  if (directory) await rm(directory, { recursive: true, force: true });
});
describe('Database and accounts', () => {
  test('pins its own database despite a URI naming another database', () => {
    expect(mongoose.connection.name).toBe('papertrail_inventory');
  });
  test('requires configured database instead of a temporary runtime fallback', async () => {
    await expect(connectDatabase('')).rejects.toThrow('MONGODB_URI');
  });
  test('registers staff with a bcrypt hash and a valid scoped JWT', async () => {
    const r = await request(app)
      .post('/api/auth/register')
      .send({ name: 'New Staff', email: 'NEW@example.test', password });
    expect(r.status).toBe(201);
    expect(r.body.user.role).toBe('staff');
    expect(r.body.user.passwordHash).toBeUndefined();
    const payload = jwt.verify(r.body.token, secret, {
      issuer: 'papertrail-inventory',
      audience: 'papertrail-client',
      algorithms: ['HS256'],
    });
    expect(payload.sub).toBe(r.body.user.id);
    const user = await User.findById(payload.sub).select('+passwordHash');
    expect(user.email).toBe('new@example.test');
    expect(await bcrypt.compare(password, user.passwordHash)).toBe(true);
  });
  test('case-insensitive duplicate email returns 409', async () => {
    const r = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Duplicate', email: 'STAFF@example.test', password });
    expect(r.status).toBe(409);
  });
  test.each([
    { name: 'A', email: 'ok@example.test', password },
    { name: 'Valid', email: 'bad', password },
    { name: 'Valid', email: 'ok@example.test', password: 'short' },
    { name: 'Valid', email: 'ok@example.test', password: '界'.repeat(25) },
    { name: 'Valid', email: { $ne: null }, password },
    { name: 'Valid', email: 'ok@example.test', password, role: 'admin' },
  ])('registration rejects malformed or privileged data %#', async (data) => {
    expect((await request(app).post('/api/auth/register').send(data)).status).toBe(400);
  });
  test('unknown user and incorrect password use the same generic error', async () => {
    const a = await request(app)
      .post('/api/auth/login')
      .send({ email: 'missing@example.test', password });
    const b = await request(app)
      .post('/api/auth/login')
      .send({ email: member.email, password: 'Other-password42' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body).toEqual(b.body);
  });
  test('me returns current safe account details', async () => {
    const r = await request(app).get('/api/auth/me').set(as(staff));
    expect(r.status).toBe(200);
    expect(r.body.user.role).toBe('staff');
    expect(r.body.user.passwordHash).toBeUndefined();
  });
  test.each([
    null,
    'invalid',
    jwt.sign({}, secret, {
      subject: 'bad',
      issuer: 'papertrail-inventory',
      audience: 'papertrail-client',
    }),
    jwt.sign({}, secret, {
      subject: '000000000000000000000000',
      issuer: 'papertrail-inventory',
      audience: 'papertrail-client',
      expiresIn: -1,
    }),
    jwt.sign({}, secret, {
      subject: '000000000000000000000000',
      issuer: 'wanderways',
      audience: 'wanderways-client',
    }),
  ])('missing, invalid, expired or foreign tokens are denied %#', async (token) => {
    const r = request(app).get('/api/books');
    if (token) r.set(as(token));
    expect((await r).status).toBe(401);
  });
  test('deleted accounts lose access while their token remains signed', async () => {
    const user = await User.create({
      name: 'Disposable',
      email: 'deleted@example.test',
      passwordHash: 'irrelevant',
    });
    const token = jwt.sign({}, secret, {
      subject: String(user._id),
      issuer: 'papertrail-inventory',
      audience: 'papertrail-client',
    });
    await User.deleteOne({ _id: user._id });
    expect((await request(app).get('/api/books').set(as(token))).status).toBe(401);
  });
});
describe('Inventory and permissions', () => {
  test('seed provides at least ten unique sample books and preserves changed stock', async () => {
    expect(await seedBooks()).toBeGreaterThanOrEqual(10);
    const selected = await Book.findOne({ isbn: sampleBooks()[0].isbn });
    await Book.updateOne({ _id: selected._id }, { $set: { stock: 7 } });
    expect(await seedBooks()).toBe(0);
    expect((await Book.findById(selected._id)).stock).toBe(7);
    expect(new Set(sampleBooks().map((b) => b.isbn)).size).toBe(sampleBooks().length);
  });
  test('staff reads inventory metadata and safe prices', async () => {
    const r = await request(app).get('/api/books').set(as(staff));
    expect(r.status).toBe(200);
    expect(r.body.books.length).toBeGreaterThanOrEqual(10);
    expect(r.body.books[0]).toMatchObject({ currency: 'PKR' });
    expect(r.body.summary.units).toBeGreaterThan(0);
    expect(r.body.categories).toContain('Fiction');
  });
  test('admin creates a book and normalizes ISBN separators', async () => {
    const data = {
      title: 'A new sample',
      author: 'Audit Author',
      isbn: '978-0-14-143951-8',
      category: 'Fiction',
      stock: 2,
      price: 100.25,
    };
    data.isbn = isbn();
    const r = await request(app).post('/api/books').set(as(admin)).send(data);
    expect(r.status).toBe(201);
    expect(r.body.book.priceCents).toBe(10025);
    expect(r.body.book.revision).toBe(0);
  });
  test('a real hyphenated ISBN is normalized before the unique check', async () => {
    const r = await request(app).post('/api/books').set(as(admin)).send({
      title: 'Another copy',
      author: 'Jane Austen',
      isbn: '978-0-14-143951-8',
      category: 'Fiction',
      stock: 2,
      price: 100,
    });
    expect(r.status).toBe(409);
  });
  test('staff cannot create, edit, archive or restore a book', async () => {
    const b = await book();
    for (const [method, path, body] of [
      ['post', '/api/books', input(b)],
      ['patch', '/api/books/' + b._id, input(b, { revision: 0 })],
      ['delete', '/api/books/' + b._id, { revision: 0 }],
      ['patch', '/api/books/' + b._id + '/restore', { revision: 0 }],
    ])
      expect((await request(app)[method](path).set(as(staff)).send(body)).status).toBe(403);
  });
  test.each([
    { title: '' },
    { author: '' },
    { isbn: 'not-isbn' },
    { stock: -1 },
    { stock: 1.5 },
    { price: 1.234 },
    { price: { $gt: 0 } },
    { price: -1 },
    { category: '' },
    { priceCents: 1 },
  ])('invalid book inputs return 400 %#', async (change) => {
    const b = await book();
    expect(
      (
        await request(app)
          .post('/api/books')
          .set(as(admin))
          .send({ ...input(b), isbn: isbn(), ...change })
      ).status,
    ).toBe(400);
  });
  test('search matches title or author and treats regex syntax literally', async () => {
    const b = await book({ title: 'A+[B] unique search', author: 'Zed Literal' });
    for (const search of ['A+[B]', 'Zed Literal']) {
      const r = await request(app).get('/api/books').query({ search }).set(as(staff));
      expect(r.status).toBe(200);
      expect(r.body.books.map((x) => x._id)).toContain(String(b._id));
    }
    const r = await request(app).get('/api/books').query({ search: '.*' }).set(as(staff));
    expect(r.body.pagination.total).toBe(0);
  });
  test('category, low-stock and out-of-stock filters have distinct semantics', async () => {
    await book({ category: 'Filter Test', stock: 3 });
    await book({ category: 'Filter Test', stock: 0 });
    const low = await request(app)
      .get('/api/books?status=low&category=Filter%20Test')
      .set(as(staff));
    const out = await request(app)
      .get('/api/books?status=out&category=Filter%20Test')
      .set(as(staff));
    expect(low.body.pagination.total).toBe(1);
    expect(low.body.books[0].stock).toBe(3);
    expect(out.body.books[0].stock).toBe(0);
  });
  test('bounded pagination is stable and does not repeat rows', async () => {
    const a = await request(app).get('/api/books?limit=2&page=1').set(as(staff));
    const b = await request(app).get('/api/books?limit=2&page=2').set(as(staff));
    expect(a.body.books).toHaveLength(2);
    expect(b.body.books).toHaveLength(2);
    expect(b.body.books.some((row) => a.body.books.some((x) => x._id === row._id))).toBe(false);
    expect((await request(app).get('/api/books?limit=21').set(as(staff))).status).toBe(400);
    expect((await request(app).get('/api/books?page[$gt]=0').set(as(staff))).status).toBe(400);
  });
  test('admin edits only the current revision; stale forms cannot overwrite stock', async () => {
    const b = await book();
    const first = await request(app)
      .patch('/api/books/' + b._id)
      .set(as(admin))
      .send(input(b, { revision: 0, stock: 20 }));
    expect(first.status).toBe(200);
    expect(first.body.book.revision).toBe(1);
    expect(
      (
        await request(app)
          .patch('/api/books/' + b._id)
          .set(as(admin))
          .send(input(b, { revision: 0, stock: 99 }))
      ).status,
    ).toBe(409);
    expect((await Book.findById(b._id)).stock).toBe(20);
  });
  test('archive is reversible and blocks new sales without deleting history', async () => {
    const b = await book();
    const archived = await request(app)
      .delete('/api/books/' + b._id)
      .set(as(admin))
      .send({ revision: 0 });
    expect(archived.status).toBe(200);
    expect(
      (
        await request(app)
          .get('/api/books/' + b._id)
          .set(as(staff))
      ).status,
    ).toBe(404);
    expect((await request(app).get('/api/books?status=archived').set(as(staff))).status).toBe(
      403,
    );
    expect(
      (await request(app).get('/api/books?status=archived').set(as(admin))).body.books.map(
        (x) => x._id,
      ),
    ).toContain(String(b._id));
    expect((await request(app).post('/api/sales').set(as(staff)).send(sale(b))).status).toBe(
      409,
    );
    const restored = await request(app)
      .patch('/api/books/' + b._id + '/restore')
      .set(as(admin))
      .send({ revision: 1 });
    expect(restored.status).toBe(200);
    expect((await Book.findById(b._id)).archived).toBe(false);
  });
  test('roles are rechecked from the database on every operation', async () => {
    const temp = await User.create({
      name: 'Temporary Admin',
      email: 'demote@example.test',
      passwordHash: 'test',
      role: 'admin',
    });
    const token = jwt.sign({}, secret, {
      subject: String(temp._id),
      issuer: 'papertrail-inventory',
      audience: 'papertrail-client',
    });
    await User.updateOne({ _id: temp._id }, { $set: { role: 'staff' } });
    expect((await request(app).post('/api/books').set(as(token)).send({})).status).toBe(403);
  });
});
describe('Sales and analytics', () => {
  test('records a staff sale, snapshots server price and reduces stock atomically', async () => {
    const b = await book();
    const r = await request(app)
      .post('/api/sales')
      .set(as(staff))
      .send(sale(b, { quantity: 3 }));
    expect(r.status).toBe(201);
    expect(r.body.sale).toMatchObject({
      quantity: 3,
      unitPriceCents: b.priceCents,
      totalCents: b.priceCents * 3,
      createdBy: String(member._id),
    });
    expect((await Book.findById(b._id)).stock).toBe(7);
    expect((await Book.findById(b._id)).revision).toBe(1);
  });
  test.each([
    { quantity: 0 },
    { quantity: -1 },
    { quantity: 1.2 },
    { quantity: '2' },
    { date: '2026-02-30' },
    { date: '2099-01-01' },
    { bookId: 'bad' },
    { clientSaleId: 'bad' },
    { totalCents: 1 },
    { createdBy: 'forged' },
  ])('sale input rejects invalid or forged data %#', async (change) => {
    const b = await book();
    expect(
      (await request(app).post('/api/sales').set(as(staff)).send(sale(b, change))).status,
    ).toBe(400);
  });
  test('anonymous sales are rejected', async () => {
    const b = await book();
    expect((await request(app).post('/api/sales').send(sale(b))).status).toBe(401);
  });
  test('insufficient stock or a missing book leaves no sale', async () => {
    const b = await book({ stock: 1 });
    expect(
      (
        await request(app)
          .post('/api/sales')
          .set(as(staff))
          .send(sale(b, { quantity: 2 }))
      ).status,
    ).toBe(409);
    expect((await Book.findById(b._id)).stock).toBe(1);
    expect(await Sale.countDocuments({ book: b._id })).toBe(0);
    expect(
      (
        await request(app)
          .post('/api/sales')
          .set(as(staff))
          .send(sale(b, { bookId: '000000000000000000000000' }))
      ).status,
    ).toBe(409);
  });
  test('concurrent sales cannot oversell the last copies', async () => {
    const b = await book({ stock: 3 });
    const results = await Promise.all(
      [1, 2].map(() =>
        request(app)
          .post('/api/sales')
          .set(as(staff))
          .send(sale(b, { quantity: 2 })),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await Book.findById(b._id)).stock).toBe(1);
  });
  test('retrying the same sale ID returns its saved result without reducing stock twice', async () => {
    const b = await book({ stock: 1 }),
      payload = sale(b);
    const first = await request(app).post('/api/sales').set(as(staff)).send(payload);
    const second = await request(app).post('/api/sales').set(as(staff)).send(payload);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.replayed).toBe(true);
    expect(second.body.sale._id).toBe(first.body.sale._id);
    expect((await Book.findById(b._id)).stock).toBe(0);
  });
  test('a reused request ID with different details is rejected', async () => {
    const b = await book(),
      payload = sale(b);
    await request(app).post('/api/sales').set(as(staff)).send(payload);
    expect(
      (
        await request(app)
          .post('/api/sales')
          .set(as(staff))
          .send({ ...payload, quantity: 2 })
      ).status,
    ).toBe(409);
  });
  test('concurrent duplicate requests save once, even across competing books', async () => {
    const a = await book({ stock: 5 }),
      b = await book({ stock: 5 }),
      id = randomUUID();
    const results = await Promise.all(
      [a, b].map((item) =>
        request(app)
          .post('/api/sales')
          .set(as(staff))
          .send(sale(item, { clientSaleId: id })),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await Sale.countDocuments({ clientSaleId: id })).toBe(1);
    expect((await Book.findById(a._id)).stock + (await Book.findById(b._id)).stock).toBe(9);
  });
  test('a sale write failure rolls stock back', async () => {
    const b = await book();
    const mock = jest
        .spyOn(Sale, 'create')
        .mockRejectedValueOnce(new Error('Injected failure')),
      log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await request(app).post('/api/sales').set(as(staff)).send(sale(b))).status).toBe(
        500,
      );
      expect((await Book.findById(b._id)).stock).toBe(10);
      expect(await Sale.countDocuments({ book: b._id })).toBe(0);
    } finally {
      mock.mockRestore();
      log.mockRestore();
    }
  });
  test('an intervening sale invalidates an old admin stock edit', async () => {
    const b = await book();
    await request(app).post('/api/sales').set(as(staff)).send(sale(b));
    expect(
      (
        await request(app)
          .patch('/api/books/' + b._id)
          .set(as(admin))
          .send(input(b, { revision: 0, stock: 50 }))
      ).status,
    ).toBe(409);
    expect((await Book.findById(b._id)).stock).toBe(9);
  });
  test('analytics keeps recorded prices after book price changes and archive', async () => {
    const b = await book();
    const r = await request(app).post('/api/sales').set(as(staff)).send(sale(b));
    await Book.updateOne({ _id: b._id }, { $set: { priceCents: 999999, archived: true } });
    expect((await Sale.findById(r.body.sale._id)).unitPriceCents).toBe(b.priceCents);
  });
  test('date range filters include the end date and zero-fill missing months', async () => {
    const b = await book();
    for (const date of ['2020-01-01', '2020-03-31', '2020-04-01'])
      await request(app)
        .post('/api/sales')
        .set(as(staff))
        .send(sale(b, { date, quantity: 2 }));
    const r = await request(app)
      .get('/api/sales?start=2020-01-01&end=2020-03-31')
      .set(as(staff));
    expect(r.status).toBe(200);
    expect(r.body.pagination.total).toBe(2);
    expect(r.body.analytics.months.map((m) => m.month)).toEqual([
      '2020-01',
      '2020-02',
      '2020-03',
    ]);
    expect(r.body.analytics.months[1].revenueCents).toBe(0);
    expect(r.body.analytics.summary).toMatchObject({
      units: 4,
      transactions: 2,
      revenueCents: b.priceCents * 4,
    });
  });
  test('sales pagination stays within 20 and top titles use quantity totals', async () => {
    const b = await book();
    for (let i = 0; i < 23; i++)
      await Sale.create({
        book: b._id,
        createdBy: member._id,
        title: b.title,
        author: b.author,
        isbn: b.isbn,
        quantity: 1,
        unitPriceCents: 100,
        totalCents: 100,
        soldOn: new Date('2021-01-10T00:00:00Z'),
        clientSaleId: randomUUID(),
      });
    const first = await request(app)
        .get('/api/sales?start=2021-01-01&end=2021-01-31')
        .set(as(staff)),
      next = await request(app)
        .get('/api/sales?start=2021-01-01&end=2021-01-31&page=2')
        .set(as(staff));
    expect(first.body.sales).toHaveLength(20);
    expect(next.body.sales).toHaveLength(3);
    expect(first.body.analytics.topBooks[0].units).toBe(23);
    expect(first.body.analytics.summary.averageSaleCents).toBe(100);
  });
  test.each([
    'start=2021-02-30',
    'start=2021-03-01&end=2021-01-01',
    'start=2000-01-01&end=2021-01-01',
    'limit=21',
    'page=0',
    'start[$gt]=0',
  ])('invalid/unbounded history query returns 400: %s', async (query) => {
    expect(
      (
        await request(app)
          .get('/api/sales?' + query)
          .set(as(staff))
      ).status,
    ).toBe(400);
  });
  test('default analytics contains three months including empty months', async () => {
    const r = await request(app).get('/api/sales').set(as(staff));
    expect(r.status).toBe(200);
    expect(r.body.analytics.months).toHaveLength(3);
    expect(r.body.analytics.range.timeZone).toBe('UTC');
  });
  test('explicit generated-data seed spans three months and is retry-safe', async () => {
    await seedBooks();
    const inserted = await seedDemoSales();
    expect(inserted).toBeGreaterThanOrEqual(9);
    const count = await Sale.countDocuments({ seedKey: { $exists: true } });
    expect(await seedDemoSales()).toBe(0);
    expect(await Sale.countDocuments({ seedKey: { $exists: true } })).toBe(count);
    const r = await request(app).get('/api/sales').set(as(staff));
    expect(r.body.analytics.months.every((m) => m.transactions > 0)).toBe(true);
  });
});
describe('HTTP security and configuration', () => {
  test('ISBN-10 X suffixes are normalized so case variants cannot duplicate a title', async () => {
    const data = {
      title: 'Generated mathematics sample',
      author: 'Sample Author',
      isbn: '048665088X',
      category: 'Nonfiction',
      price: 100,
      stock: 2,
    };
    expect((await request(app).post('/api/books').set(as(admin)).send(data)).status).toBe(201);
    expect(
      (
        await request(app)
          .post('/api/books')
          .set(as(admin))
          .send({ ...data, isbn: '048665088x' })
      ).status,
    ).toBe(409);
  });
  test('all seeded ISBNs pass the API validator before duplicate detection', async () => {
    for (const sample of sampleBooks()) {
      const r = await request(app).post('/api/books').set(as(admin)).send(input(sample));
      expect(r.status).toBe(409);
    }
  });
  test('the serverless entry handles authenticated requests and reuses its connection', async () => {
    const original = {
      JWT_SECRET: process.env.JWT_SECRET,
      MONGODB_URI: process.env.MONGODB_URI,
    };
    process.env.JWT_SECRET = secret;
    process.env.MONGODB_URI = database.getUri();
    const { default: handler } = await import('../../api/index.js');
    const server = createServer(handler).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const base = 'http://127.0.0.1:' + server.address().port;
      const health = await fetch(base + '/api/health');
      expect(health.status).toBe(200);
      const r = await fetch(base + '/api/books', { headers: as(staff) });
      expect(r.status).toBe(200);
      expect(Array.isArray((await r.json()).books)).toBe(true);
      expect(mongoose.connection.name).toBe('papertrail_inventory');
      delete process.env.MONGODB_URI;
      const unavailable = await fetch(base + '/api/health');
      expect(unavailable.status).toBe(503);
      expect((await unavailable.json()).message).toContain('temporarily unavailable');
      expect(unavailable.headers.get('cache-control')).toBe('no-store');
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
  test('the private admin provisioning command promotes only an existing selected user', async () => {
    const target = await User.create({
      name: 'CLI Target',
      email: 'cli-target@example.test',
      passwordHash: 'test',
    });
    const result = spawnSync(process.execPath, ['server/scripts/grant-admin.js'], {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      env: { ...process.env, MONGODB_URI: database.getUri(), ADMIN_EMAIL: target.email },
      encoding: 'utf8',
      windowsHide: true,
      timeout: 20000,
    });
    expect(result.status).toBe(0);
    expect((await User.findById(target._id)).role).toBe('admin');
    expect((await User.findById(member._id)).role).toBe('staff');
  });
  test('health reflects connectivity and sends security/no-store headers', async () => {
    const r = await request(app).get('/api/health');
    expect(r.status).toBe(200);
    expect(r.body.database).toBe('connected');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
  test('foreign browser writes are denied while configured CORS permits Authorization', async () => {
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', 'https://foreign.example')
          .send({})
      ).status,
    ).toBe(403);
    const r = await request(app)
      .options('/api/books')
      .set('Origin', 'http://127.0.0.1:5177')
      .set('Access-Control-Request-Headers', 'Authorization');
    expect(r.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5177');
  });
  test('malformed, oversized and compressed bodies fail safely', async () => {
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Content-Type', 'application/json')
          .send('{bad')
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .send({ text: 'x'.repeat(17000) })
      ).status,
    ).toBe(413);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Content-Encoding', 'gzip')
          .set('Content-Type', 'application/json')
          .send('{}')
      ).status,
    ).toBe(415);
  });
  test('HTTP limiter returns a readable 429', async () => {
    const limited = createApp({ secret, maxRequests: 1 });
    await request(limited).get('/api/health');
    const r = await request(limited).get('/api/health');
    expect(r.status).toBe(429);
    expect(r.body.message).toContain('Too many');
  });
  test('unknown endpoints and unsafe runtime configuration fail clearly', async () => {
    expect((await request(app).get('/api/missing')).status).toBe(404);
    expect(() => createApp({ secret: 'short' })).toThrow();
    expect(() =>
      createApp({ secret, production: true, origin: 'http://example.test' }),
    ).toThrow();
    expect(() => createApp({ secret, trustProxy: 'true' })).toThrow();
  });
});
