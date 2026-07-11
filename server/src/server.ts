import { Server } from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { connectToDatabase, disconnectFromDatabase } from './config/db';
 
let server: Server | undefined;
let isShuttingDown = false;
 
async function bootstrap(): Promise<void> {
  await connectToDatabase();
 
  const app = createApp();
 
  server = app.listen(env.PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`[server] LearningOS API running on port ${env.PORT} [${env.NODE_ENV}]`);
  });
 
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      // eslint-disable-next-line no-console
      console.error(`[server] Port ${env.PORT} is already in use`);
      process.exit(1);
    }
    throw error;
  });
 
  registerProcessHandlers();
}
 
function registerProcessHandlers(): void {
  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
 
  process.on('unhandledRejection', (reason) => {
    // eslint-disable-next-line no-console
    console.error('[process] Unhandled promise rejection:', reason);
    void gracefulShutdown('unhandledRejection');
  });
 
  process.on('uncaughtException', (error) => {
    // eslint-disable-next-line no-console
    console.error('[process] Uncaught exception:', error);
    void gracefulShutdown('uncaughtException');
  });
}
 
async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
 
  // eslint-disable-next-line no-console
  console.log(`[server] Received ${signal}. Starting graceful shutdown...`);
 
  const forceExitTimer = setTimeout(() => {
    // eslint-disable-next-line no-console
    console.error('[server] Forced shutdown after timeout');
    process.exit(1);
  }, env.SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();
 
  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server?.close((err) => (err ? reject(err) : resolve()));
      });
      // eslint-disable-next-line no-console
      console.log('[server] HTTP server closed');
    }
 
    await disconnectFromDatabase();
 
    clearTimeout(forceExitTimer);
    // eslint-disable-next-line no-console
    console.log('[server] Graceful shutdown complete');
    process.exit(0);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[server] Error during graceful shutdown:', error);
    process.exit(1);
  }
}
 
bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[server] Fatal error during bootstrap:', error);
  process.exit(1);
});