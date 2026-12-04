import mongoose from 'mongoose';
import { User, Book, Sale } from './models.js';
let connecting;
export async function connectDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) throw new Error('Configure the private Paper Trail MONGODB_URI.');
  if (
    mongoose.connection.readyState === 1 &&
    mongoose.connection.name === 'papertrail_inventory'
  )
    return mongoose.connection;
  if (!connecting)
    connecting = (async () => {
      try {
        await mongoose.connect(uri, {
          dbName: 'papertrail_inventory',
          serverSelectionTimeoutMS: 10000,
          maxPoolSize: 10,
        });
        const topology = await mongoose.connection.db.admin().command({ hello: 1 });
        if (!topology.setName && topology.msg !== 'isdbgrid')
          throw new Error('Sales require a MongoDB replica set.');
        await Promise.all([User, Book, Sale].map((model) => model.init()));
        return mongoose.connection;
      } catch (error) {
        await mongoose.disconnect();
        throw error;
      } finally {
        connecting = null;
      }
    })();
  return connecting;
}
