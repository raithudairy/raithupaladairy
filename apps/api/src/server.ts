import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { startEmailWorker, stopEmailWorker } from './services/emailQueueService.js';

async function start(): Promise<void> {
  await connectDatabase();
  startEmailWorker();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.info(
      `[api] RaithuPalaDairy API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`,
    );
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.info(`[api] Received ${signal}. Shutting down gracefully...`);
    stopEmailWorker();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

start().catch((error) => {
  console.error('[api] Fatal startup error:', error);
  process.exit(1);
});
