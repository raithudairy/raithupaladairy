import mongoose from 'mongoose';
import { env } from './env.js';

export type DatabaseStatus = 'connected' | 'connecting' | 'disconnected' | 'unconfigured';

export function getDatabaseStatus(): DatabaseStatus {
  if (!env.MONGODB_URI) {
    return 'unconfigured';
  }

  switch (mongoose.connection.readyState) {
    case 1:
      return 'connected';
    case 2:
      return 'connecting';
    default:
      return 'disconnected';
  }
}

export async function connectDatabase(): Promise<void> {
  if (!env.MONGODB_URI) {
    console.info('[db] MONGODB_URI is not set — starting API without a database connection.');
    return;
  }

  try {
    await mongoose.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    console.info('[db] Connected to MongoDB.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown connection error';
    console.error(`[db] Failed to connect to MongoDB: ${message}`);
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.info('[db] Disconnected from MongoDB.');
  }
}
