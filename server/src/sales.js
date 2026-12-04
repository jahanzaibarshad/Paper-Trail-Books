import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Book, Sale } from './models.js';
import { HttpError, dateRange } from './validation.js';
const sameRequest = (sale, input) =>
  String(sale.book) === input.bookId &&
  sale.quantity === input.quantity &&
  sale.soldOn.toISOString().slice(0, 10) === input.date;
export async function recordSale(user, input, { seedKey } = {}) {
  const clientSaleId = input.clientSaleId || randomUUID(),
    key = { createdBy: user._id, clientSaleId };
  const reused = (sale) => {
    if (!sameRequest(sale, input))
      throw new HttpError(409, 'This sale request ID was already used for different details.');
    return { sale, created: false };
  };
  try {
    return await mongoose.connection.transaction(async (session) => {
      const existing = await Sale.findOne(key).session(session);
      if (existing) return reused(existing);
      const book = await Book.findOneAndUpdate(
        { _id: input.bookId, archived: false, stock: { $gte: input.quantity } },
        { $inc: { stock: -input.quantity, revision: 1 } },
        { session, new: false },
      );
      if (!book)
        throw new HttpError(
          409,
          'This book is unavailable or has insufficient stock. Refresh the selection and try again.',
        );
      const [sale] = await Sale.create(
        [
          {
            ...key,
            book: book._id,
            title: book.title,
            author: book.author,
            isbn: book.isbn,
            quantity: input.quantity,
            unitPriceCents: book.priceCents,
            totalCents: book.priceCents * input.quantity,
            soldOn: new Date(input.date + 'T00:00:00.000Z'),
            ...(seedKey ? { seedKey } : {}),
          },
        ],
        { session },
      );
      return { sale, created: true };
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const existing = await Sale.findOne(key);
    if (existing) return reused(existing);
    throw error;
  }
}
export async function listSales(input) {
  const range = dateRange(input),
    page = input.page || 1,
    limit = input.limit || 20,
    filter = { soldOn: { $gte: range.from, $lt: range.until } };
  const [sales, total, grouped, top] = await Promise.all([
    Sale.find(filter)
      .sort({ soldOn: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Sale.countDocuments(filter),
    Sale.aggregate([
      { $match: filter },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$soldOn', timezone: 'UTC' } },
          revenueCents: { $sum: '$totalCents' },
          units: { $sum: '$quantity' },
          transactions: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]).option({ maxTimeMS: 3000 }),
    Sale.aggregate([
      { $match: filter },
      {
        $group: {
          _id: '$book',
          title: { $last: '$title' },
          units: { $sum: '$quantity' },
          revenueCents: { $sum: '$totalCents' },
        },
      },
      { $sort: { units: -1, _id: 1 } },
      { $limit: 5 },
    ]).option({ maxTimeMS: 3000 }),
  ]);
  const values = new Map(grouped.map((row) => [row._id, row])),
    months = [];
  const cursor = new Date(range.from);
  cursor.setUTCDate(1);
  while (cursor < range.until) {
    const month = cursor.toISOString().slice(0, 7),
      row = values.get(month);
    months.push({
      month,
      revenueCents: row?.revenueCents || 0,
      units: row?.units || 0,
      transactions: row?.transactions || 0,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const summary = months.reduce(
    (a, m) => ({
      revenueCents: a.revenueCents + m.revenueCents,
      units: a.units + m.units,
      transactions: a.transactions + m.transactions,
    }),
    { revenueCents: 0, units: 0, transactions: 0 },
  );
  return {
    sales,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    analytics: {
      months,
      summary: {
        ...summary,
        averageSaleCents: summary.transactions
          ? Math.round(summary.revenueCents / summary.transactions)
          : 0,
      },
      topBooks: top,
      range: { start: range.start, end: range.end, timeZone: 'UTC' },
      currency: 'PKR',
    },
  };
}
