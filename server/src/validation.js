import { body, query, param, validationResult, matchedData } from 'express-validator';
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const today = () => new Date().toISOString().slice(0, 10);
export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value >= '2000-01-01' &&
    value <= today()
  );
}
const text = (field, min, max) =>
  body(field)
    .isString()
    .withMessage(field + ' must be text.')
    .bail()
    .trim()
    .isLength({ min, max })
    .withMessage(field + ' must contain ' + min + '–' + max + ' characters.');
const number = (field, min, max) =>
  body(field)
    .custom((v) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max)
    .withMessage(field + ' must be a whole number from ' + min + ' to ' + max + '.');
export function validated(location, allowed) {
  return (req, res, next) => {
    if (
      location === 'body' &&
      (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))
    )
      throw new HttpError(400, 'A JSON object is required.');
    const keys = Object.keys(req[location] || {});
    if (keys.some((key) => !allowed.includes(key)))
      throw new HttpError(400, 'Unknown ' + location + ' field.');
    const errors = validationResult(req);
    if (!errors.isEmpty()) throw new HttpError(400, errors.array()[0].msg);
    req.input = matchedData(req, { locations: [location] });
    next();
  };
}
const email = () =>
  body('email')
    .isString()
    .bail()
    .trim()
    .isLength({ max: 254 })
    .isEmail()
    .withMessage('Enter a valid email address.')
    .toLowerCase();
const password = () =>
  body('password')
    .isString()
    .bail()
    .custom((v) => v.length >= 10 && Buffer.byteLength(v, 'utf8') <= 72)
    .withMessage('Password must be at least 10 characters and at most 72 UTF-8 bytes.');
export const registerRules = [
  text('name', 2, 80),
  email(),
  password(),
  validated('body', ['name', 'email', 'password']),
];
export const loginRules = [email(), password(), validated('body', ['email', 'password'])];
export function bookRules(edit = false) {
  return [
    text('title', 1, 180),
    text('author', 1, 120),
    body('isbn')
      .isString()
      .bail()
      .customSanitizer((v) => v.replace(/[-\s]/g, '').toUpperCase())
      .isISBN()
      .withMessage('Enter a valid ISBN-10 or ISBN-13.'),
    text('category', 1, 60),
    number('stock', 0, 1000000),
    body('price')
      .custom(
        (v) =>
          typeof v === 'number' &&
          Number.isFinite(v) &&
          v >= 0 &&
          v <= 1000000 &&
          Math.abs(v * 100 - Math.round(v * 100)) < 0.00001,
      )
      .withMessage('Price must be between 0 and 1,000,000 with at most two decimals.'),
    ...(edit ? [number('revision', 0, Number.MAX_SAFE_INTEGER)] : []),
    validated('body', [
      'title',
      'author',
      'isbn',
      'category',
      'stock',
      'price',
      ...(edit ? ['revision'] : []),
    ]),
  ];
}
export const revisionRules = [
  number('revision', 0, Number.MAX_SAFE_INTEGER),
  validated('body', ['revision']),
];
export const saleRules = [
  body('bookId')
    .isString()
    .bail()
    .matches(/^[a-f\d]{24}$/i)
    .withMessage('Choose a valid book.'),
  number('quantity', 1, 10000),
  body('date')
    .custom(validDate)
    .withMessage('Choose a real date from 2000 through today (UTC).'),
  body('clientSaleId').optional().isUUID(4).withMessage('clientSaleId must be a UUID v4.'),
  validated('body', ['bookId', 'quantity', 'date', 'clientSaleId']),
];
export const validId = [
  param('id')
    .matches(/^[a-f\d]{24}$/i)
    .withMessage('Invalid book ID.'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) throw new HttpError(400, errors.array()[0].msg);
    next();
  },
];
const pages = () => [
  query('page').optional().isString().bail().isInt({ min: 1, max: 10000 }).toInt(),
  query('limit').optional().isString().bail().isInt({ min: 1, max: 20 }).toInt(),
];
export const inventoryRules = [
  ...pages(),
  query('search').optional().isString().bail().trim().isLength({ max: 100 }),
  query('category').optional().isString().bail().trim().isLength({ max: 60 }),
  query('status').optional().isIn(['active', 'low', 'out', 'archived']),
  validated('query', ['page', 'limit', 'search', 'category', 'status']),
];
export const salesQueryRules = [
  ...pages(),
  query('start')
    .optional()
    .custom(validDate)
    .withMessage('Start must be a real date from 2000 through today (UTC).'),
  query('end')
    .optional()
    .custom(validDate)
    .withMessage('End must be a real date from 2000 through today (UTC).'),
  validated('query', ['page', 'limit', 'start', 'end']),
];
export function dateRange(input) {
  const end = input.end || today();
  const start =
    input.start ||
    new Date(Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 3, 1))
      .toISOString()
      .slice(0, 10);
  if (start > end) throw new HttpError(400, 'Start date must be on or before end date.');
  const monthSpan =
    (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12 +
    Number(end.slice(5, 7)) -
    Number(start.slice(5, 7));
  if (monthSpan > 35)
    throw new HttpError(400, 'Choose a date range of at most 36 calendar months.');
  return {
    start,
    end,
    from: new Date(start + 'T00:00:00.000Z'),
    until: new Date(new Date(end + 'T00:00:00.000Z').getTime() + 86400000),
    timeZone: 'UTC',
  };
}
