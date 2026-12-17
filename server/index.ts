import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import { createDatabase } from './db';
import { createApiRouter } from './routes/api';
import { ApiError, expireStaleRequests } from './services/requestService';

const PORT = Number(process.env.PORT ?? 3001);
const LOCAL_DEV_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

export function parseCorsOrigins(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0 && origin !== '*');
}

export function isOriginAllowed(
  origin: string | undefined,
  options: { corsOrigin?: string; nodeEnv?: string } = {}
): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  const allowlist = parseCorsOrigins(options.corsOrigin ?? process.env.CORS_ORIGIN);

  if (allowlist.length > 0) {
    return allowlist.includes(normalized);
  }

  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  if (nodeEnv === 'production') {
    return false;
  }

  return LOCAL_DEV_ORIGIN_RE.test(normalized);
}

export function createApp(
  dbPath?: string,
  options: { corsOrigin?: string; nodeEnv?: string } = {}
) {
  const db = createDatabase(dbPath);
  const app = express();

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin, options)) {
          callback(null, true);
        } else {
          callback(new ApiError(403, 'Origin not allowed by CORS.'));
        }
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'x-user-id'],
      maxAge: 86400,
      optionsSuccessStatus: 204,
    })
  );
  app.use(express.json());
  app.use('/api', createApiRouter(db));

  // Ensure unexpected middleware or CORS errors always return JSON rather than HTML
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof (err as { statusCode?: unknown })?.statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (status >= 500) {
      console.error(`[Express Error] ${req.method} ${req.originalUrl}:`, err);
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(status).json({ error: message });
  });

  return { app, db };
}

const entryFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isMain = invokedFile !== '' && entryFile === invokedFile;

if (isMain) {
  const { app, db } = createApp();

  // Lightweight periodic expiry sweep every 10 seconds
  const sweepTimer = setInterval(() => {
    try {
      expireStaleRequests(db);
    } catch (err) {
      console.error('Expiry sweep error:', err);
    }
  }, 10_000);

  const server = app.listen(PORT, () => {
    console.log(`Nearby Shared Delivery API listening on port ${PORT}`);
  });

  const shutdown = () => {
    clearInterval(sweepTimer);
    server.close(() => {
      try {
        db.close();
      } catch {
        // Ignore if already closed
      }
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
