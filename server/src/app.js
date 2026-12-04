import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { User, Book } from './models.js';
import { createAuth, publicUser } from './auth.js';
import {
  HttpError,
  registerRules,
  loginRules,
  bookRules,
  revisionRules,
  saleRules,
  validId,
  inventoryRules,
  salesQueryRules,
} from './validation.js';
import { recordSale, listSales } from './sales.js';
const dummyHash = bcrypt.hashSync(randomBytes(24).toString('hex'), 12);
const publicBook = (book) => {
  const value = book.toObject?.() || book;
  return { ...value, price: value.priceCents / 100, currency: 'PKR' };
};
export function createApp({
  secret = process.env.JWT_SECRET,
  origin = process.env.CLIENT_URL || 'http://127.0.0.1:5177',
  production = process.env.NODE_ENV === 'production',
  rateLimits = true,
  maxRequests = 300,
  trustProxy = process.env.TRUST_PROXY || '0',
} = {}) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    !['http:', 'https:'].includes(url.protocol) ||
    (production && url.protocol !== 'https:')
  )
    throw new Error(
      'Configure CLIENT_URL as an exact origin; HTTPS is required in production.',
    );
  if (!/^\d+$/.test(String(trustProxy)) || Number(trustProxy) > 10)
    throw new Error('TRUST_PROXY must be an explicit hop count from 0 to 10.');
  const auth = createAuth(secret),
    app = express();
  app.set('trust proxy', Number(trustProxy));
  app.disable('x-powered-by');
  app.use(helmet());
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(cors({ origin, allowedHeaders: ['Content-Type', 'Authorization'] }));
  app.use((req, res, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      req.get('origin') &&
      req.get('origin') !== origin
    )
      throw new HttpError(403, 'This browser origin is not allowed.');
    next();
  });
  app.use(express.json({ limit: '16kb', inflate: false }));
  const limiter = (limit) =>
    rateLimits
      ? rateLimit({
          windowMs: 15 * 60 * 1000,
          limit,
          standardHeaders: 'draft-8',
          legacyHeaders: false,
          message: { message: 'Too many requests. Please wait before trying again.' },
        })
      : (req, res, next) => next();
  app.use('/api', limiter(maxRequests));
  const authLimit = limiter(15);
  app.get('/api/health', (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
      service: 'papertrail-inventory',
      database: connected ? 'connected' : 'disconnected',
    });
  });
  app.post('/api/auth/register', authLimit, ...registerRules, async (req, res) => {
    const { name, email, password } = req.input;
    const user = await User.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'staff',
    });
    res.status(201).json(auth.issue(user));
  });
  app.post('/api/auth/login', authLimit, ...loginRules, async (req, res) => {
    const user = await User.findOne({ email: req.input.email }).select('+passwordHash');
    const valid = await bcrypt.compare(req.input.password, user?.passwordHash || dummyHash);
    if (!user || !valid) throw new HttpError(401, 'Email or password is incorrect.');
    res.json(auth.issue(user));
  });
  app.get('/api/auth/me', auth.required, (req, res) =>
    res.json({ user: publicUser(req.user) }),
  );
  app.get('/api/books', auth.required, ...inventoryRules, async (req, res) => {
    const { search = '', category = '', status = 'active', page = 1, limit = 20 } = req.input;
    if (status === 'archived' && req.user.role !== 'admin')
      throw new HttpError(403, 'Only administrators can view archived books.');
    const filter = { archived: status === 'archived' };
    if (status === 'low') filter.stock = { $gt: 0, $lte: 5 };
    if (status === 'out') filter.stock = 0;
    if (category) filter.category = category;
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: regex }, { author: regex }, { isbn: regex }];
    }
    const [books, total, summary, categories] = await Promise.all([
      Book.find(filter)
        .sort({ title: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .maxTimeMS(3000)
        .lean(),
      Book.countDocuments(filter).maxTimeMS(3000),
      Book.aggregate([
        { $match: { archived: false } },
        {
          $group: {
            _id: null,
            titles: { $sum: 1 },
            units: { $sum: '$stock' },
            valueCents: { $sum: { $multiply: ['$stock', '$priceCents'] } },
            low: {
              $sum: {
                $cond: [{ $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', 5] }] }, 1, 0],
              },
            },
            out: { $sum: { $cond: [{ $eq: ['$stock', 0] }, 1, 0] } },
          },
        },
      ]).option({ maxTimeMS: 3000 }),
      Book.distinct('category', { archived: false }),
    ]);
    const { _id, ...stats } = summary[0] || {
      titles: 0,
      units: 0,
      valueCents: 0,
      low: 0,
      out: 0,
    };
    res.json({
      books: books.map(publicBook),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      summary: stats,
      categories: categories.sort(),
      currency: 'PKR',
    });
  });
  app.get('/api/books/:id', auth.required, ...validId, async (req, res) => {
    const book = await Book.findOne({
      _id: req.params.id,
      ...(req.user.role === 'admin' ? {} : { archived: false }),
    });
    if (!book) throw new HttpError(404, 'Book not found.');
    res.json({ book: publicBook(book) });
  });
  app.post('/api/books', auth.required, auth.admin, ...bookRules(), async (req, res) => {
    const { price, ...input } = req.input;
    const book = await Book.create({ ...input, priceCents: Math.round(price * 100) });
    res.status(201).json({ book: publicBook(book) });
  });
  app.patch(
    '/api/books/:id',
    auth.required,
    auth.admin,
    ...validId,
    ...bookRules(true),
    async (req, res) => {
      const { revision, price, ...input } = req.input;
      const book = await Book.findOneAndUpdate(
        { _id: req.params.id, revision, archived: false },
        { $set: { ...input, priceCents: Math.round(price * 100) }, $inc: { revision: 1 } },
        { new: true, runValidators: true },
      );
      if (!book)
        throw new HttpError(
          409,
          'This book changed or was archived. Refresh inventory before editing again.',
        );
      res.json({ book: publicBook(book) });
    },
  );
  const archive = (value) => async (req, res) => {
    const book = await Book.findOneAndUpdate(
      { _id: req.params.id, revision: req.input.revision, archived: !value },
      { $set: { archived: value }, $inc: { revision: 1 } },
      { new: true, runValidators: true },
    );
    if (!book) throw new HttpError(409, 'This book changed. Refresh inventory and try again.');
    res.json({ book: publicBook(book) });
  };
  app.delete(
    '/api/books/:id',
    auth.required,
    auth.admin,
    ...validId,
    ...revisionRules,
    archive(true),
  );
  app.patch(
    '/api/books/:id/restore',
    auth.required,
    auth.admin,
    ...validId,
    ...revisionRules,
    archive(false),
  );
  app.post('/api/sales', auth.required, ...saleRules, async (req, res) => {
    const result = await recordSale(req.user, req.input);
    res
      .status(result.created ? 201 : 200)
      .json({ sale: result.sale, replayed: !result.created });
  });
  app.get('/api/sales', auth.required, ...salesQueryRules, async (req, res) =>
    res.json(await listSales(req.input)),
  );
  app.use((req, res) => res.status(404).json({ message: 'API endpoint not found.' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError)
      return res.status(error.status).json({ message: error.message });
    if (error.code === 11000)
      return res.status(409).json({
        message: error.keyPattern?.isbn
          ? 'That ISBN already exists, including archived titles.'
          : 'This account or request already exists.',
      });
    if (error.name === 'ValidationError')
      return res.status(400).json({ message: 'The supplied record is invalid.' });
    if (error.type === 'entity.too.large')
      return res.status(413).json({ message: 'Request body is too large.' });
    if (error.type === 'encoding.unsupported')
      return res.status(415).json({ message: 'Compressed request bodies are not supported.' });
    if (error.type === 'entity.parse.failed')
      return res.status(400).json({ message: 'Send valid JSON.' });
    if (error.code === 50)
      return res
        .status(503)
        .json({ message: 'This query took too long. Narrow the filters and retry.' });
    console.error('Paper Trail request failed:', error.name);
    res
      .status(500)
      .json({ message: 'Something went wrong. Check the saved records before retrying.' });
  });
  return app;
}
