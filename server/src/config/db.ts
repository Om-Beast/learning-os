import mongoose from 'mongoose';
import { env, isProduction } from './env';
 
mongoose.set('strictQuery', true);
 
const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 3000;
 
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
 
export async function connectToDatabase(): Promise<typeof mongoose> {
  let attempt = 0;
 
  while (attempt < MAX_RETRIES) {
    try {
      const connection = await mongoose.connect(env.MONGO_URI, {
        dbName: env.MONGO_DB_NAME,
        autoIndex: !isProduction,
        maxPoolSize: 20,
        serverSelectionTimeoutMS: 10000,
      });
 
      // eslint-disable-next-line no-console
      console.log(`[db] Connected to MongoDB database "${env.MONGO_DB_NAME}"`);
 
      registerConnectionListeners();
 
      return connection;
    } catch (error) {
      attempt += 1;
      // eslint-disable-next-line no-console
      console.error(
        `[db] Connection attempt ${attempt}/${MAX_RETRIES} failed: ${(error as Error).message}`,
      );
 
      if (attempt >= MAX_RETRIES) {
        throw new Error(`[db] Failed to connect to MongoDB after ${MAX_RETRIES} attempts`);
      }
 
      await sleep(RETRY_DELAY_MS);
    }
  }
 
  throw new Error('[db] Unreachable connection state');
}
 
function registerConnectionListeners(): void {
  mongoose.connection.on('error', (error) => {
    // eslint-disable-next-line no-console
    console.error('[db] Connection error:', error);
  });
 
  mongoose.connection.on('disconnected', () => {
    // eslint-disable-next-line no-console
    console.warn('[db] Disconnected from MongoDB');
  });
 
  mongoose.connection.on('reconnected', () => {
    // eslint-disable-next-line no-console
    console.log('[db] Reconnected to MongoDB');
  });
}
 
export async function disconnectFromDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }
  await mongoose.disconnect();
  // eslint-disable-next-line no-console
  console.log('[db] MongoDB connection closed gracefully');
}
 
export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}