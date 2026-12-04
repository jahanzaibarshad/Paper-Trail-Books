import mongoose from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { connectDatabase } from '../src/database.js';
import { Book, User, Sale } from '../src/models.js';
import { sampleBooks } from '../src/seed-data.js';
import { recordSale } from '../src/sales.js';
export async function seedBooks() {
  let inserted = 0;
  for (const book of sampleBooks()) {
    const result = await Book.updateOne(
      { isbn: book.isbn },
      { $setOnInsert: book },
      { upsert: true, runValidators: true },
    );
    inserted += result.upsertedCount;
  }
  return inserted;
}
export async function seedDemoSales() {
  let user = await User.findOne({ email: 'seed-ledger@papertrail.example' });
  if (!user)
    user = await User.create({
      name: 'Generated sample ledger',
      email: 'seed-ledger@papertrail.example',
      passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 12),
      role: 'staff',
    });
  const books = await Book.find({
    isbn: { $in: sampleBooks().map((book) => book.isbn) },
    archived: false,
    stock: { $gte: 3 },
  })
    .sort({ isbn: 1 })
    .limit(5);
  if (books.length < 3) throw new Error('At least three stocked books are required.');
  let inserted = 0;
  const now = new Date();
  for (let offset = 2; offset >= 0; offset--)
    for (let i = 0; i < 3; i++) {
      const date = new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth() - offset,
          Math.min(i + 1, now.getUTCDate()),
        ),
      )
        .toISOString()
        .slice(0, 10);
      const book = books[i],
        key = 'papertrail-demo-' + date.slice(0, 7) + '-' + i;
      if (await Sale.exists({ seedKey: key })) continue;
      const hex = createHash('sha256').update(key).digest('hex');
      const clientSaleId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
      const result = await recordSale(
        user,
        { bookId: String(book._id), quantity: i + 1, date, clientSaleId },
        { seedKey: key },
      );
      if (result.created) inserted++;
    }
  return inserted;
}
if (
  process.argv[1] &&
  new URL(import.meta.url).pathname
    .toLowerCase()
    .endsWith(
      process.argv[1].replaceAll('\\', '/').split('/').slice(-3).join('/').toLowerCase(),
    )
) {
  try {
    if (process.argv.slice(2).some((a) => a !== '--with-sales'))
      throw new Error('Unsupported argument');
    await connectDatabase();
    console.log(
      'Inserted ' + (await seedBooks()) + ' missing sample books; existing stock preserved.',
    );
    if (process.argv.includes('--with-sales'))
      console.log(
        'Recorded ' + (await seedDemoSales()) + ' generated sample sales across three months.',
      );
  } catch {
    console.error(
      'Seed failed. Verify private configuration and stocked sample books. Existing records were not reset.',
    );
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
