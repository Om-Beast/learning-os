import express, { Application, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import morgan from 'morgan';
import { env, isProduction } from './config/env';
import { isDatabaseConnected } from './config/db';
 
export function createApp(): Application {
  const app: Application = express();
 
  // Security & core middlewares
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
 
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
 
  app.use(morgan(isProduction ? 'combined' : 'dev'));
 
  // Health check endpoint
  app.get('/health', (_req: Request, res: Response) => {
    const dbConnected = isDatabaseConnected();
 
    res.status(dbConnected ? 200 : 503).json({
      status: dbConnected ? 'ok' : 'degraded',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      environment: env.NODE_ENV,
      dependencies: {
        mongodb: dbConnected ? 'connected' : 'disconnected',
      },
    });
  });
 
  // 404 handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      status: 'error',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    });
  });
 
  // Centralized error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    // eslint-disable-next-line no-console
    console.error('[app] Unhandled error:', err);
 
    res.status(500).json({
      status: 'error',
      message: isProduction ? 'Internal server error' : err.message,
    });
  });
 
  return app;
}