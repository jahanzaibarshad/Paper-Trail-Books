import mongoose from 'mongoose';
import { connectDatabase } from '../src/database.js';
import { User } from '../src/models.js';
try {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Invalid email');
  await connectDatabase();
  const result = await User.updateOne({ email }, { $set: { role: 'admin' } });
  if (!result.matchedCount) throw new Error('Account missing');
  console.log('Existing Paper Trail account granted admin access. Sign in again.');
} catch {
  console.error(
    'Admin provisioning failed. Verify ADMIN_EMAIL, the registered account and private database configuration.',
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
