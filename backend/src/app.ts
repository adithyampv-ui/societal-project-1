import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { env } from './config/env.ts';
import { corsMiddleware, globalLimiter, securityHeaders } from './middleware/auth.ts';
import { authRouter } from './routes/authRoutes.ts';
import { apiRouter } from './routes/apiRoutes.ts';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use('/api/plots', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));
  app.use(cookieParser());
  app.use('/api', globalLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'land-acquisition-portal' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', apiRouter);

  // Unknown API route -> 404 JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Global error handler (no stack traces leaked to client)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err.message?.startsWith('CORS origin blocked')) {
      return res.status(403).json({ error: 'Origin not permitted' });
    }
    if (!env.isTest) {
      console.error('Unhandled API error:', err.message);
    }
    return res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

export const app = createApp();
