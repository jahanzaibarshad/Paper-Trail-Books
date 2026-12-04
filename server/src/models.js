import mongoose from 'mongoose';
const { Schema } = mongoose;
const options = { timestamps: true };
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['staff', 'admin'], default: 'staff', required: true },
  },
  options,
);
const bookSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    author: { type: String, required: true, trim: true, maxlength: 120 },
    isbn: { type: String, required: true, unique: true, uppercase: true },
    category: { type: String, required: true, trim: true, maxlength: 60 },
    priceCents: {
      type: Number,
      required: true,
      min: 0,
      max: 100000000,
      validate: Number.isInteger,
    },
    stock: { type: Number, required: true, min: 0, max: 1000000, validate: Number.isInteger },
    archived: { type: Boolean, default: false, required: true },
    revision: { type: Number, default: 0, required: true, min: 0 },
  },
  options,
);
bookSchema.index({ archived: 1, title: 1, _id: 1 });
bookSchema.index({ archived: 1, stock: 1 });
const saleSchema = new Schema(
  {
    book: { type: Schema.Types.ObjectId, ref: 'Book', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true },
    author: { type: String, required: true },
    isbn: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, max: 10000, validate: Number.isInteger },
    unitPriceCents: { type: Number, required: true, min: 0, validate: Number.isInteger },
    totalCents: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    soldOn: { type: Date, required: true },
    clientSaleId: { type: String, required: true },
    seedKey: { type: String },
  },
  options,
);
saleSchema.index({ createdBy: 1, clientSaleId: 1 }, { unique: true });
saleSchema.index({ soldOn: -1, _id: -1 });
saleSchema.index(
  { seedKey: 1 },
  { unique: true, partialFilterExpression: { seedKey: { $type: 'string' } } },
);
export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const Book = mongoose.models.Book || mongoose.model('Book', bookSchema);
export const Sale = mongoose.models.Sale || mongoose.model('Sale', saleSchema);
